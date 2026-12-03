import { Decimal } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import { MISA_READ_PORT, type MisaReadPort } from '../../../integration';
import { EMPTY_PRO_TRADE_SUMMARY, type TcifProTradeSummary } from '../../domain/tcif/nav-daily';

const n = (v: unknown): Decimal => {
  if (v === null || v === undefined || v === '') return new Decimal(0);
  const s = String(v).trim();
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : new Decimal(0);
};

/**
 * Tóm tắt Pro.trade TCIF từ Misa TongHopKho (F8 / phụ thuộc F1).
 * D17: finsupport cộng thêm cost buy/sell MG/XL từ TCGF_DanhMuc – fundcore để 0 nếu chưa có port Mongo TCGF danh mục.
 */
@Injectable()
export class TcifProTradeService {
  constructor(@Inject(MISA_READ_PORT) private readonly misa: MisaReadPort) {}

  async summary(isoDate: string): Promise<TcifProTradeSummary> {
    try {
      const rows = await this.misa.runReport('TongHopKho', { fromDate: isoDate, toDate: isoDate });
      if (!rows.length) return EMPTY_PRO_TRADE_SUMMARY;
      let totalCashOut = new Decimal(0);
      let totalCashIn = new Decimal(0);
      let totalEndingCost = new Decimal(0);
      let totalUnrealizedPnL = new Decimal(0);
      for (const r of rows) {
        // map gần với cột Misa inventory summary (tên cột có thể lệch – lấy các field phổ biến)
        totalCashOut = totalCashOut.plus(n(r.InwardAmount ?? r.ReceiptAmount ?? r.TotalInAmount));
        totalCashIn = totalCashIn.plus(n(r.OutwardAmount ?? r.DeliveryAmount ?? r.TotalOutAmount));
        totalEndingCost = totalEndingCost.plus(n(r.ClosingAmount ?? r.CloseAmount ?? r.EndingAmount));
        const mkt = n(r.MarketAmount ?? r.MarketValue);
        if (!mkt.isZero() && !totalEndingCost.isZero()) {
          /* unrealized per row if market present */
        }
        totalUnrealizedPnL = totalUnrealizedPnL.plus(mkt.minus(n(r.ClosingAmount ?? r.CloseAmount ?? 0)));
      }
      return {
        ...EMPTY_PRO_TRADE_SUMMARY,
        totalCashOut,
        totalCashIn,
        totalEndingCost,
        totalUnrealizedPnL,
      };
    } catch {
      return EMPTY_PRO_TRADE_SUMMARY;
    }
  }
}
