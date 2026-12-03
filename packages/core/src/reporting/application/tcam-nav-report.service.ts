import { BusinessDate, Decimal } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { BRAVO_READ_PORT, type BravoReadPort } from '../../integration';
import type { AuthUser, Role } from '../../platform';
import {
  buildNavReport,
  type NavReportLineStored,
  resolveNavManual,
  toStoredNavLines,
} from '../domain/tcam/nav-report';
import {
  TCAM_NAV_REPORT_SETTING_MODEL,
  TCAM_NAV_REPORT_SNAPSHOT_MODEL,
  type TcamNavReportSettingDoc,
  type TcamNavReportSnapshotDoc,
} from '../infra/schemas/tcam-nav-report.schema';
import { TcamProTradeReport } from './tcam/pro-trade.report';

/**
 * Quyền C3 theo role nền tảng (thay danh sách email END_USERS_NAV_REPORT của finsupport):
 * admin/accountant (tài chính) xem số liệu đang tính, nhập tay và xác nhận; role khác chỉ xem bản đã xác nhận.
 */
export const NAV_REPORT_FIN_ROLES: readonly Role[] = ['admin', 'accountant'];
export const isNavReportFinUser = (user: AuthUser | null) =>
  !!user && user.roles.some((r) => NAV_REPORT_FIN_ROLES.includes(r));

export interface NavReportView {
  readonly dateInt: number; // allow-number: ngày
  readonly lines: readonly NavReportLineStored[];
  readonly finVerified: boolean;
  readonly canConfirm: boolean;
  readonly confirmedAt: string | null;
}

@Injectable()
export class TcamNavReportService {
  constructor(
    @Inject(BRAVO_READ_PORT) private readonly bravo: BravoReadPort,
    private readonly proTrade: TcamProTradeReport,
    @InjectModel(TCAM_NAV_REPORT_SETTING_MODEL) private readonly settings: Model<TcamNavReportSettingDoc>,
    @InjectModel(TCAM_NAV_REPORT_SNAPSHOT_MODEL) private readonly snapshots: Model<TcamNavReportSnapshotDoc>,
  ) {}

  /** = buildNAVReportData + loadNavManualSettings */
  async build(dateInt: number): Promise<NavReportLineStored[]> {
    const date = BusinessDate.fromDateInt(dateInt);
    const [balance, pt, list] = await Promise.all([
      // finsupport main: crawlBangCanDoiTaiKhoanTCAM(date, date, 9) dùng AccountLevel 9 (nhánh tcam bỏ tham số → 5)
      this.bravo.runReport('CanDoiTaiKhoanTCAMLevel9', { fromDate: date.iso, toDate: date.iso }),
      this.proTrade.compute(date),
      this.settings.find({ dateInt: { $lte: dateInt } }).lean(),
    ]);
    const manual = resolveNavManual(
      list.map((d) => ({
        dateInt: d.dateInt,
        phaiThuPhaiTraKhac: d.phaiThuPhaiTraKhac,
        phiTuVan: d.phiTuVan,
        reasonR17: d.reasonR17,
        reasonR14: d.reasonR14,
      })),
      dateInt,
    );
    return toStoredNavLines(
      buildNavReport(balance, { closeAmount: pt.totals.closeAmount, unrealized: pt.totals.unrealized }, manual),
    );
  }

  /** = getReportNAV */
  async get(dateInt: number, user: AuthUser | null): Promise<NavReportView> {
    const fin = isNavReportFinUser(user);
    const snap = await this.snapshots.findOne({ dateInt }).lean();
    if (snap?.lines?.length) {
      // main: lý do lấy theo cấu hình hiện hành khi đọc bản đã xác nhận
      const latest = await this.settings
        .findOne({ dateInt: { $lte: dateInt } })
        .sort({ dateInt: -1 })
        .lean();
      const reason = latest?.reasonR17 || latest?.reasonR14 || '';
      const lines = reason
        ? snap.lines.map((l) => (l.key === 'R14' || l.key === 'R17' ? { ...l, editReason: reason } : l))
        : snap.lines;
      return {
        dateInt,
        lines,
        finVerified: true,
        canConfirm: fin,
        confirmedAt: snap.confirmedAt.toISOString(),
      };
    }
    if (!fin) return { dateInt, lines: [], finVerified: false, canConfirm: false, confirmedAt: null };
    return { dateInt, lines: await this.build(dateInt), finVerified: false, canConfirm: true, confirmedAt: null };
  }

  /** = saveSettingReportNAV (finsupport main): một lý do chung cho R14/R17; trống thì giữ lý do đã lưu cùng ngày, không kế thừa ngày trước. */
  async saveSetting(input: {
    dateInt: number;
    phaiThuPhaiTraKhac?: string | number | null;
    phiTuVan?: string | number | null;
    reason?: string;
    rowKey?: string;
    email: string;
  }): Promise<void> {
    const toDec = (v: unknown) => {
      const s = v === null || v === undefined || v === '' ? '0' : String(v).trim();
      return /^-?\d+(\.\d+)?$/.test(s) ? new Decimal(s).toFixed() : '0';
    };
    const reason = (input.reason ?? '').toString().trim();
    const existing = await this.settings.findOne({ dateInt: input.dateInt }).lean();
    const keep = existing?.reasonR17 || existing?.reasonR14 || '';
    await this.settings.updateOne(
      { dateInt: input.dateInt },
      {
        $set: {
          dateInt: input.dateInt,
          phaiThuPhaiTraKhac: toDec(input.phaiThuPhaiTraKhac),
          phiTuVan: toDec(input.phiTuVan),
          reasonR17: reason || keep,
          reasonR14: reason || keep,
          updatedBy: input.email,
          updatedAt: new Date(),
        },
      },
      { upsert: true },
    );
  }

  /** = confirmReportNAV: tính lại và lưu bản xác nhận */
  async confirm(dateInt: number, email: string): Promise<void> {
    const lines = await this.build(dateInt);
    await this.snapshots.updateOne(
      { dateInt },
      { $set: { dateInt, lines, confirmedBy: email, confirmedAt: new Date() } },
      { upsert: true },
    );
  }
}
