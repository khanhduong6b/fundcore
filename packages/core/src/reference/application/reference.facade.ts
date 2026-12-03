import type { AccountDto, BusinessDayDto, FundDto, SecurityDto } from '@fundcore/contracts';
import { BusinessDate } from '@fundcore/kernel';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { DEFAULT_CALENDAR } from '../domain/business-calendar';
import { ACCOUNT_MODEL, BUSINESS_DAY_MODEL, FUND_MODEL, SECURITY_MODEL } from '../infra/schemas/reference.schemas';

/** Public facade của module reference (quỹ, chứng khoán, lịch, hệ thống tài khoản). */
@Injectable()
export class ReferenceFacade {
  constructor(
    @InjectModel(FUND_MODEL) private readonly funds: Model<FundDto>,
    @InjectModel(SECURITY_MODEL) private readonly securities: Model<SecurityDto>,
    @InjectModel(BUSINESS_DAY_MODEL) private readonly days: Model<BusinessDayDto>,
    @InjectModel(ACCOUNT_MODEL) private readonly accounts: Model<AccountDto>,
  ) {}

  listFunds(): Promise<FundDto[]> {
    return this.funds.find({}, { _id: 0, createdAt: 0, updatedAt: 0 }).sort({ code: 1 }).lean();
  }

  getFund(code: string): Promise<FundDto | null> {
    return this.funds.findOne({ code }, { _id: 0 }).lean();
  }

  listSecurities(limit = 500): Promise<SecurityDto[]> {
    return this.securities.find({}, { _id: 0 }).sort({ symbol: 1 }).limit(limit).lean();
  }

  listAccounts(fundCode: string): Promise<AccountDto[]> {
    return this.accounts.find({ fundCode }, { _id: 0 }).sort({ code: 1 }).lean();
  }

  async upsertBusinessDays(days: readonly BusinessDayDto[]): Promise<{ upserted: number; modified: number }> {
    if (days.length === 0) return { upserted: 0, modified: 0 };
    const res = await this.days.bulkWrite(
      days.map((d) => ({
        updateOne: {
          filter: { calendar: d.calendar, date: BusinessDate.parse(d.date).iso },
          update: { $set: { isBusinessDay: d.isBusinessDay, source: d.source, note: d.note } },
          upsert: true,
        },
      })),
      { ordered: false },
    );
    return { upserted: res.upsertedCount, modified: res.modifiedCount };
  }

  listBusinessDays(from: BusinessDate, to: BusinessDate, calendar = DEFAULT_CALENDAR): Promise<BusinessDayDto[]> {
    return this.days
      .find({ calendar, date: { $gte: from.iso, $lte: to.iso } }, { _id: 0, createdAt: 0, updatedAt: 0 })
      .sort({ date: 1 })
      .lean();
  }

  /** undefined = chưa có dữ liệu lịch cho ngày đó (job nên dừng thay vì đoán). */
  async isBusinessDay(date: BusinessDate, calendar = DEFAULT_CALENDAR): Promise<boolean | undefined> {
    const d = await this.days.findOne({ calendar, date: date.iso }).lean();
    return d?.isBusinessDay;
  }

  async previousBusinessDay(date: BusinessDate, calendar = DEFAULT_CALENDAR): Promise<BusinessDate | undefined> {
    const d = await this.days
      .findOne({ calendar, date: { $lt: date.iso }, isBusinessDay: true })
      .sort({ date: -1 })
      .lean();
    return d ? BusinessDate.parse(d.date) : undefined;
  }
}
