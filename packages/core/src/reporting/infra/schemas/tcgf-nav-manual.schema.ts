import { Schema } from 'mongoose';

export const TCGF_NAV_MANUAL_MODEL = 'TcgfNavManualInput';
export const TCGF_NAV_MANUAL_COLLECTION = 'tcgf_nav_manual_inputs';

export interface TcgfNavManualDoc {
  dateInt: number;
  inputKey: string;
  label?: string;
  value: string;
  updatedAt: Date;
  updatedByEmail: string;
}

export const TcgfNavManualSchema = new Schema<TcgfNavManualDoc>(
  {
    dateInt: { type: Number, required: true }, // allow-number: YYYYMMDD
    inputKey: { type: String, required: true },
    label: { type: String },
    value: { type: String, required: true },
    updatedAt: { type: Date, required: true },
    updatedByEmail: { type: String, required: true },
  },
  { collection: TCGF_NAV_MANUAL_COLLECTION, versionKey: false, timestamps: false },
);
TcgfNavManualSchema.index({ dateInt: 1, inputKey: 1 }, { unique: true, name: 'uq_date_input' });
