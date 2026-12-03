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
  /** AUM (getNavs): client_id loại khỏi NAV khách (finsupport hard-code 1 tài khoản; giá trị đặt khi vận hành) */
  aumExcludeClientIds?: string[];
  /** C8 KSNB: mã KH loại khỏi số HĐ/GTTT (finsupport hard-code 1 khách; giá trị đặt khi vận hành) */
  ksnbExcludeCustomerCodes?: string[];
  /** C6 – họ tên người ký trên Word BCHĐ (nhập ở DB, không commit) */
  bchdSigners?: { nguoiLap?: string; kiemSoatNoiBo?: string; nguoiKy?: string };
}

export const TcamIcReportSettingSchema = new Schema<TcamIcReportSettingDoc>(
  {
    key: { type: String, required: true },
    originNavTCIF: { type: String, required: true },
    originNavTCGF: { type: String, required: true },
    keHoachLnttNam: { type: String },
    keHoachLnttQuy: { type: String },
    keHoachLnttThang: { type: String },
    aumExcludeClientIds: { type: [String], default: undefined },
    ksnbExcludeCustomerCodes: { type: [String], default: undefined },
    bchdSigners: { type: { nguoiLap: String, kiemSoatNoiBo: String, nguoiKy: String, _id: false }, default: undefined },
  },
  { collection: TCAM_IC_SETTING_COLLECTION, versionKey: false, timestamps: false },
);
TcamIcReportSettingSchema.index({ key: 1 }, { unique: true, name: 'uq_key' });
