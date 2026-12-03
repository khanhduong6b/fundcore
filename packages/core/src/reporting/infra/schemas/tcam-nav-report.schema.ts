import { Schema } from 'mongoose';

/** C3: số nhập tay NAV report (fundcore, thay TCAM_Settings.navReport của finsupport) */
export const TCAM_NAV_REPORT_SETTING_MODEL = 'TcamNavReportSetting';
export const TCAM_NAV_REPORT_SETTING_COLLECTION = 'tcam_nav_report_settings';
export interface TcamNavReportSettingDoc {
  dateInt: number; // allow-number: ngày
  phaiThuPhaiTraKhac: string | null;
  phiTuVan: string | null;
  reasonR17: string;
  reasonR14: string;
  updatedBy: string;
  updatedAt: Date;
}
export const TcamNavReportSettingSchema = new Schema<TcamNavReportSettingDoc>(
  {
    dateInt: { type: Number, required: true }, // allow-number: ngày
    phaiThuPhaiTraKhac: { type: String, default: null },
    phiTuVan: { type: String, default: null },
    reasonR17: { type: String, default: '' },
    reasonR14: { type: String, default: '' },
    updatedBy: { type: String, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: TCAM_NAV_REPORT_SETTING_COLLECTION, versionKey: false, timestamps: false },
);
TcamNavReportSettingSchema.index({ dateInt: 1 }, { unique: true, name: 'uq_date' });

/** C3: bản NAV report đã xác nhận (thay TCAM_NAV_Report_Snapshot) */
export const TCAM_NAV_REPORT_SNAPSHOT_MODEL = 'TcamNavReportSnapshot';
export const TCAM_NAV_REPORT_SNAPSHOT_COLLECTION = 'tcam_nav_report_snapshots';
export interface TcamNavReportSnapshotDoc {
  dateInt: number; // allow-number: ngày
  lines: {
    key: string;
    name: string;
    value: string;
    pct: string;
    level: number; // allow-number: cấp hiển thị
    editReason?: string;
  }[];
  confirmedBy: string;
  confirmedAt: Date;
}
export const TcamNavReportSnapshotSchema = new Schema<TcamNavReportSnapshotDoc>(
  {
    dateInt: { type: Number, required: true }, // allow-number: ngày
    lines: [
      {
        _id: false,
        key: String,
        name: String,
        value: String,
        pct: String,
        level: Number, // allow-number: cấp hiển thị
        editReason: { type: String, required: false },
      },
    ],
    confirmedBy: { type: String, required: true },
    confirmedAt: { type: Date, required: true },
  },
  { collection: TCAM_NAV_REPORT_SNAPSHOT_COLLECTION, versionKey: false, timestamps: false },
);
TcamNavReportSnapshotSchema.index({ dateInt: 1 }, { unique: true, name: 'uq_date' });
