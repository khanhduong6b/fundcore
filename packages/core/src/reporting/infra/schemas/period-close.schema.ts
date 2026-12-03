import { Schema } from 'mongoose';

export const PERIOD_CLOSE_MODEL = 'PeriodClose';
export const PERIOD_CLOSE_COLLECTION = 'period_closes';

export interface PeriodCloseDoc {
  tabName: string;
  periodKey: string;
  isCheckedByFin: boolean;
  checkedAt: Date;
  checkedByEmail: string;
  checkedByName: string;
}

export const PeriodCloseSchema = new Schema<PeriodCloseDoc>(
  {
    tabName: { type: String, required: true },
    periodKey: { type: String, required: true },
    isCheckedByFin: { type: Boolean, required: true, default: true },
    checkedAt: { type: Date, required: true },
    checkedByEmail: { type: String, required: true },
    checkedByName: { type: String, required: true, default: '' },
  },
  { collection: PERIOD_CLOSE_COLLECTION, versionKey: false, timestamps: true },
);
PeriodCloseSchema.index({ tabName: 1, periodKey: 1 }, { unique: true, name: 'uq_tab_period' });
