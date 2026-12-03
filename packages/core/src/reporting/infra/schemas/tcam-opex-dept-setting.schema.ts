import { Schema } from 'mongoose';

export const TCAM_OPEX_DEPT_MODEL = 'TcamOpexDeptSetting';
export const TCAM_OPEX_DEPT_COLLECTION = 'tcam_opex_dept_settings';

export interface TcamOpexDeptSettingDoc {
  key: string;
  codeMapping: Record<string, string>;
  nameMapping: Record<string, string>;
}

export const TcamOpexDeptSettingSchema = new Schema<TcamOpexDeptSettingDoc>(
  {
    key: { type: String, required: true },
    codeMapping: { type: Schema.Types.Mixed, default: {} },
    nameMapping: { type: Schema.Types.Mixed, default: {} },
  },
  { collection: TCAM_OPEX_DEPT_COLLECTION, versionKey: false, timestamps: false, minimize: false },
);
TcamOpexDeptSettingSchema.index({ key: 1 }, { unique: true, name: 'uq_key' });
