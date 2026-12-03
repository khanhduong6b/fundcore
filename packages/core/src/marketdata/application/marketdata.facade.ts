import { BusinessDate, Money } from '@fundcore/kernel';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types } from 'mongoose';
import { type ClosePrice, DEFAULT_PRICE_SOURCE_PRIORITY } from '../domain/price';
import { PRICE_MODEL, type PriceDoc } from '../infra/schemas/price.schema';

@Injectable()
export class MarketDataFacade {
  constructor(@InjectModel(PRICE_MODEL) private readonly prices: Model<PriceDoc>) {}

  async upsertClosePrices(items: readonly ClosePrice[]): Promise<{ upserted: number; modified: number }> {
    if (items.length === 0) return { upserted: 0, modified: 0 };
    const res = await this.prices.bulkWrite(
      items.map((p) => ({
        updateOne: {
          filter: { symbol: p.symbol, date: p.date.iso, source: p.source },
          update: { $set: { close: Types.Decimal128.fromString(p.close.toString()) } },
          upsert: true,
        },
      })),
      { ordered: false },
    );
    return { upserted: res.upsertedCount, modified: res.modifiedCount };
  }

  /** Giá đóng cửa theo thứ tự ưu tiên nguồn. Trả Money (decimal.js), không bao giờ number. */
  async getClose(
    symbol: string,
    date: BusinessDate,
    priority: readonly string[] = DEFAULT_PRICE_SOURCE_PRIORITY,
  ): Promise<ClosePrice | undefined> {
    const docs = await this.prices.find({ symbol, date: date.iso, source: { $in: [...priority] } }).lean();
    const best = [...docs].sort((a, b) => priority.indexOf(a.source) - priority.indexOf(b.source))[0];
    if (!best) return undefined;
    return { symbol, date: BusinessDate.parse(best.date), close: Money.of(best.close), source: best.source };
  }
}
