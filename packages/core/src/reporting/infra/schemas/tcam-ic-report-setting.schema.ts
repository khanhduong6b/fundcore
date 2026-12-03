import { Schema } from 'mongoose';

export const TCAM_IC_SETTING_MODEL = 'TcamIcReportSetting';
export const TCAM_IC_SETTING_COLLECTION = 'tcam_ic_report_settings';

export interface TcamIcReportSettingDoc {
  key: string;
  /** NAV gốc (tỷ đồng, chuỗi thập phân) */
  originNavTCIF: string;
  originNavTCGF: string;
  /** kế hoạch LNTT (tỷ đồng) năm / quý / tháng */
  keHoachLnttNam?: string;
  keHoachLnttQuy?: string;
  keHoachLnttThang?: string;
}

export const TcamIcReportSettingSchema = new Schema<TcamIcReportSettingDoc>(
  {
    key: { type: String, required: true },
    originNavTCIF: { type: String, required: true },
    originNavTCGF: { type: String, required: true },
    keHoachLnttNam: { type: String },
    keHoachLnttQuy: { type: String },
    keHoachLnttThang: { type: String },
  },
  { collection: TCAM_IC_SETTING_COLLECTION, versionKey: false, timestamps: false },
);
TcamIcReportSettingSchema.index({ key: 1 }, { unique: true, name: 'uq_key' });
