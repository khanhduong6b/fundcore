import { Schema } from 'mongoose';

export const TCGF_CTV_DEFAULT_MODEL = 'TcgfCtvDefaultSetting';
export const TCGF_CTV_DEFAULT_COLLECTION = 'tcgf_ctv_default_settings';

export interface TcgfCtvDefaultSettingDoc {
  key: string;
  interest: string;
  taxRate: string;
  commissionFeeThreshold: string;
  contractRate: string;
  commissionRateRanges: { lowerBound: string | null; upperBound: string | null; rate: string }[];
}

export const TcgfCtvDefaultSettingSchema = new Schema<TcgfCtvDefaultSettingDoc>(
  {
    key: { type: String, required: true },
    interest: { type: String, required: true },
    taxRate: { type: String, required: true },
    commissionFeeThreshold: { type: String, required: true },
    contractRate: { type: String, required: true },
    commissionRateRanges: [
      {
        _id: false,
        lowerBound: { type: String, default: null },
        upperBound: { type: String, default: null },
        rate: String,
      },
    ],
  },
  { collection: TCGF_CTV_DEFAULT_COLLECTION, versionKey: false, timestamps: false },
);
TcgfCtvDefaultSettingSchema.index({ key: 1 }, { unique: true, name: 'uq_key' });
