import { Schema, type Types } from 'mongoose';

export const PRICE_MODEL = 'Price';

export interface PriceDoc {
  symbol: string;
  date: string;
  source: string;
  close: Types.Decimal128;
  open?: Types.Decimal128;
  high?: Types.Decimal128;
  low?: Types.Decimal128;
  volume?: Types.Decimal128;
}

export const PriceSchema = new Schema<PriceDoc>(
  {
    symbol: { type: String, required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    source: { type: String, required: true },
    close: { type: Schema.Types.Decimal128, required: true },
    open: { type: Schema.Types.Decimal128 },
    high: { type: Schema.Types.Decimal128 },
    low: { type: Schema.Types.Decimal128 },
    volume: { type: Schema.Types.Decimal128 },
  },
  { collection: 'prices', versionKey: false, timestamps: true },
);
PriceSchema.index({ symbol: 1, date: 1, source: 1 }, { unique: true, name: 'uq_symbol_date_source' });
PriceSchema.index({ date: 1 });
