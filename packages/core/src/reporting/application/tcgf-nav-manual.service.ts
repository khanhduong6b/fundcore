import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { TCGF_NAV_MANUAL_MODEL, type TcgfNavManualDoc } from '../infra/schemas/tcgf-nav-manual.schema';

export interface TcgfNavManualRecord {
  readonly dateInt: number;
  readonly inputKey: string;
  readonly label: string | null;
  readonly value: string;
  readonly updatedAt: string;
  readonly updatedByEmail: string;
}

const LABELS: Record<string, string> = {
  investorBuyCcqOffset: 'Bù trừ phải trả NĐT mua CCQ',
  investorSellCcqOffset: 'Bù trừ phải trả NĐT bán lại CCQ',
};

/** G4 – nhập tay NAV TCGF trên fundcore (không ghi finsupport). */
@Injectable()
export class TcgfNavManualService {
  constructor(@InjectModel(TCGF_NAV_MANUAL_MODEL) private readonly model: Model<TcgfNavManualDoc>) {}

  async list(dateInt: number): Promise<TcgfNavManualRecord[]> {
    const docs = await this.model.find({ dateInt }).lean();
    return docs.map((d) => this.toRecord(d));
  }

  async upsert(input: {
    dateInt: number;
    inputKey: string;
    value: string;
    label?: string;
    email: string;
  }): Promise<TcgfNavManualRecord> {
    const updatedAt = new Date();
    const label = input.label ?? LABELS[input.inputKey] ?? input.inputKey;
    const d = await this.model
      .findOneAndUpdate(
        { dateInt: input.dateInt, inputKey: input.inputKey },
        {
          dateInt: input.dateInt,
          inputKey: input.inputKey,
          label,
          value: String(input.value),
          updatedAt,
          updatedByEmail: input.email,
        },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      )
      .lean();
    if (!d) throw new Error('Upsert TCGF nav manual failed');
    return this.toRecord(d);
  }

  private toRecord(d: TcgfNavManualDoc): TcgfNavManualRecord {
    return {
      dateInt: d.dateInt,
      inputKey: d.inputKey,
      label: d.label ?? null,
      value: d.value,
      updatedAt: d.updatedAt.toISOString(),
      updatedByEmail: d.updatedByEmail,
    };
  }
}
