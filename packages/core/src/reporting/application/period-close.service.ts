import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { PERIOD_CLOSE_MODEL, type PeriodCloseDoc } from '../infra/schemas/period-close.schema';

export interface PeriodCloseRecord {
  readonly tabName: string;
  readonly periodKey: string;
  readonly isCheckedByFin: boolean;
  readonly checkedAt: string;
  readonly checkedByEmail: string;
  readonly checkedByName: string;
}

/** Chốt sổ kỳ báo cáo – ghi Mongo fundcore (period_closes), không đụng finsupport. */
@Injectable()
export class PeriodCloseService {
  constructor(@InjectModel(PERIOD_CLOSE_MODEL) private readonly model: Model<PeriodCloseDoc>) {}

  async status(tabName: string, periodKey: string): Promise<PeriodCloseRecord | null> {
    const d = await this.model.findOne({ tabName, periodKey }).lean();
    return d ? this.toRecord(d) : null;
  }

  async close(input: { tabName: string; periodKey: string; email: string; name?: string }): Promise<PeriodCloseRecord> {
    const checkedAt = new Date();
    const d = await this.model
      .findOneAndUpdate(
        { tabName: input.tabName, periodKey: input.periodKey },
        {
          tabName: input.tabName,
          periodKey: input.periodKey,
          isCheckedByFin: true,
          checkedAt,
          checkedByEmail: input.email,
          checkedByName: input.name?.trim() || input.email,
        },
        { upsert: true, new: true },
      )
      .lean();
    if (!d) throw new Error('Không lưu được bản ghi chốt sổ');
    return this.toRecord(d);
  }

  private toRecord(d: PeriodCloseDoc): PeriodCloseRecord {
    return {
      tabName: d.tabName,
      periodKey: d.periodKey,
      isCheckedByFin: d.isCheckedByFin,
      checkedAt: d.checkedAt.toISOString(),
      checkedByEmail: d.checkedByEmail,
      checkedByName: d.checkedByName,
    };
  }
}
