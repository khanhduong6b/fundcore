import { Schema } from 'mongoose';

export const TCIF_PERF_BASELINE_MODEL = 'TcifPerformanceBaseline';
export const TCIF_PERF_BASELINE_COLLECTION = 'tcif_performance_baselines';

export interface TcifPerformanceBaselineDoc {
  kind: 'navFixed' | 'luykeHistory' | 'vnindexBase';
  year: number;
  month: number;
  nav?: string;
  vnindexValue?: string;
  percentDM?: string;
  percentVNIndex?: string;
}

export const TcifPerformanceBaselineSchema = new Schema<TcifPerformanceBaselineDoc>(
  {
    kind: { type: String, required: true, enum: ['navFixed', 'luykeHistory', 'vnindexBase'] },
    year: { type: Number, required: true }, // allow-number: calendar year
    month: { type: Number, required: true }, // allow-number: calendar month
    nav: { type: String },
    vnindexValue: { type: String },
    percentDM: { type: String },
    percentVNIndex: { type: String },
  },
  { collection: TCIF_PERF_BASELINE_COLLECTION, versionKey: false, timestamps: false },
);
TcifPerformanceBaselineSchema.index({ kind: 1, year: 1, month: 1 }, { unique: true, name: 'uq_kind_ym' });
