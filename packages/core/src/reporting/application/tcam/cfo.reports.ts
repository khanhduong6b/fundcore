import { Inject, Injectable } from '@nestjs/common';
import {
  BRAVO_READ_PORT,
  type BravoReadPort,
  FINSUPPORT_READ_PORT,
  type FinsupportReadPort,
} from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseDate, result } from '../report-kit';
import { P_DATE, P_FROM, P_TO } from './common';

/** C1 – eKYC/eSign: blocked (FPlatform DB ngoài Bravo/Misa/Flex allowlist). */
@Injectable()
export class TcamEkycEsignReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.ekyc-esign',
    code: 'C1',
    fund: 'TCAM',
    title: 'TCAM – eKYC/eSign logs',
    description: 'Blocked: nguồn FPlatform (ekyc_logs) chưa có adapter read-only trong fundcore.',
    legacyRoutes: ['GET /cfo/tcam/report-ekyc-esing-logs'],
    params: [{ ...P_FROM, required: true }, P_TO],
    exports: ['xlsx'],
    sources: [],
  };
  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const to = parseDate(params.toDate, 'Đến ngày', ctx.clock.today);
    const from = parseDate(params.fromDate, 'Từ ngày');
    return result(
      this.definition,
      { fromDate: from.iso, toDate: to.iso },
      [
        {
          key: 'blocked',
          title: 'Blocked',
          columns: [col('reason', 'Lý do')],
          rows: [{ reason: 'FPlatform ekyc_logs / esign – chưa port adapter (C1 ⛔)' }],
        },
      ],
      { warnings: ['C1 blocked: cần FPLATFORM_MODE + allowlist SQL riêng'] },
    );
  }
}

/** C2 – OPEX (Bravo CanDoi / BangKe – khung chi phí). */
@Injectable()
export class TcamOpexReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.opex',
    code: 'C2',
    fund: 'TCAM',
    title: 'TCAM – OPEX',
    description: 'Port opex (rút gọn): Bravo CanDoiTaiKhoan khoảng ngày.',
    legacyRoutes: ['GET /cfo/tcam/opex-report'],
    params: [{ ...P_FROM, required: true }, P_TO],
    exports: ['xlsx'],
    sources: ['BRAVO'],
  };
  constructor(@Inject(BRAVO_READ_PORT) private readonly bravo: BravoReadPort) {}
  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const to = parseDate(params.toDate, 'Đến ngày', ctx.clock.today);
    const from = parseDate(params.fromDate, 'Từ ngày');
    const rows = await this.bravo.runReport('CanDoiTaiKhoanTCAM', { fromDate: from.iso, toDate: to.iso });
    return result(
      this.definition,
      { fromDate: from.iso, toDate: to.iso },
      [
        {
          key: 'opex',
          title: `OPEX nguồn cân đối ${from.iso}→${to.iso}`,
          columns: [
            col('account', 'TK'),
            col('name', 'Tên'),
            col('debit', 'Nợ', 'decimal', 0),
            col('credit', 'Có', 'decimal', 0),
          ],
          rows: rows
            .filter((r) => String(r.Account ?? '').startsWith('6') || String(r.Account ?? '').startsWith('8'))
            .slice(0, 500)
            .map((r) => ({
              account: String(r.Account ?? ''),
              name: String(r.AccountName ?? ''),
              debit: String(r.DebitBal2 ?? r.ClosingDebitAmount ?? '0'),
              credit: String(r.CreditBal2 ?? r.ClosingCreditAmount ?? '0'),
            })),
        },
      ],
      { notes: ['Phân bổ theo phòng/tháng finsupport chưa port đủ'] },
    );
  }
}

/** C3 – NAV report setting/confirm (đọc nav reports). */
@Injectable()
export class TcamNavReportCfoReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.nav-report-cfo',
    code: 'C3',
    fund: 'TCAM',
    title: 'TCAM – NAV report (CFO)',
    description: 'Port nav-report: đọc tcam_qlts_nav_report theo ngày.',
    legacyRoutes: ['GET /cfo/tcam/nav-report'],
    params: [P_DATE],
    exports: ['xlsx'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort) {}
  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const rows = await this.fs.listNavReportsByDate(date.toDateInt());
    return result(this.definition, { date: date.iso }, [
      {
        key: 'nav',
        title: `NAV report ${date.iso}`,
        columns: [col('customerCode', 'KH'), col('nav', 'NAV', 'decimal', 0), col('dateInt', 'Ngày', 'decimal', 0)],
        rows: rows.map((r) => ({
          customerCode: String(
            (r as { customerCode?: string }).customerCode ?? (r as { clientId?: string }).clientId ?? '',
          ),
          nav: String((r as { nav?: string; newNav?: string }).nav ?? (r as { newNav?: string }).newNav ?? '0'),
          dateInt: String((r as { dateInt?: number }).dateInt ?? date.toDateInt()),
        })),
      },
    ]);
  }
}

/** C4 – BC KQKD gửi IC (không email). */
@Injectable()
export class TcamReportIcReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.report-ic',
    code: 'C4',
    fund: 'TCAM',
    title: 'TCAM – BC KQKD gửi IC',
    description: 'Port report-ic (không email/PDF): CanDoiTaiKhoan kỳ.',
    legacyRoutes: ['GET /cfo/tcam/report-ic'],
    params: [{ ...P_FROM, required: true }, P_TO],
    exports: ['xlsx'],
    sources: ['BRAVO'],
  };
  constructor(@Inject(BRAVO_READ_PORT) private readonly bravo: BravoReadPort) {}
  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const to = parseDate(params.toDate, 'Đến ngày', ctx.clock.today);
    const from = parseDate(params.fromDate, 'Từ ngày');
    const rows = await this.bravo.runReport('CanDoiTaiKhoanTCAM', { fromDate: from.iso, toDate: to.iso });
    return result(
      this.definition,
      { fromDate: from.iso, toDate: to.iso },
      [
        {
          key: 'ic',
          title: 'Nguồn IC',
          columns: [col('account', 'TK'), col('debit', 'Nợ', 'decimal', 0), col('credit', 'Có', 'decimal', 0)],
          rows: rows.slice(0, 400).map((r) => ({
            account: String(r.Account ?? ''),
            debit: String(r.DebitBal2 ?? '0'),
            credit: String(r.CreditBal2 ?? '0'),
          })),
        },
      ],
      { notes: ['PDF + email ngoài phạm vi'] },
    );
  }
}

/** C5 – BC QTRR (khung Word template chưa port). */
@Injectable()
export class TcamQtrrReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.qtrr',
    code: 'C5',
    fund: 'TCAM',
    title: 'TCAM – BC QTRR',
    description: 'Port report-qtrr (khung): tổng hợp NAV + XNT ngày. Word template chưa port.',
    legacyRoutes: ['GET /cfo/tcam/download/report-qtrr'],
    params: [P_DATE],
    exports: ['xlsx'],
    sources: ['BRAVO', 'FINSUPPORT'],
  };
  constructor(
    @Inject(BRAVO_READ_PORT) private readonly bravo: BravoReadPort,
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
  ) {}
  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const [navs, xnt] = await Promise.all([
      this.fs.listNavsByDate(date.toDateInt()),
      this.bravo.runReport('TongHopNhapXuatTon', { fromDate: date.iso, toDate: date.iso }),
    ]);
    return result(
      this.definition,
      { date: date.iso },
      [
        {
          key: 'nav',
          title: 'NAV',
          columns: [col('customerCode', 'KH'), col('nav', 'NAV', 'decimal', 0)],
          rows: navs.slice(0, 200).map((r) => ({
            customerCode: String((r as { customerCode?: string }).customerCode ?? ''),
            nav: String((r as { nav?: string }).nav ?? '0'),
          })),
        },
        {
          key: 'xnt',
          title: 'XNT',
          columns: [col('itemCode', 'Mã'), col('closeInventory', 'Tồn', 'decimal', 0)],
          rows: xnt.slice(0, 200).map((r) => ({
            itemCode: String(r.ItemCode ?? ''),
            closeInventory: String(r.CloseInventory ?? '0'),
          })),
        },
      ],
      { notes: ['Word template_TCAM_Bao_cao_QTRR.docx: chưa port'] },
    );
  }
}

/** C6 – BCHĐ tháng/năm (khung). */
@Injectable()
export class TcamBchdReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.bchd',
    code: 'C6',
    fund: 'TCAM',
    title: 'TCAM – Báo cáo hoạt động',
    description: 'Port report-bchd (khung): NAV theo ngày. Word template chưa port.',
    legacyRoutes: ['GET /cfo/tcam/report-bchd', 'GET /cfo/tcam/report-bchd-year'],
    params: [P_DATE],
    exports: ['xlsx'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort) {}
  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const navs = await this.fs.listNavsByDate(date.toDateInt());
    return result(
      this.definition,
      { date: date.iso },
      [
        {
          key: 'nav',
          title: `BCHĐ ${date.iso}`,
          columns: [col('customerCode', 'KH'), col('nav', 'NAV', 'decimal', 0)],
          rows: navs.slice(0, 300).map((r) => ({
            customerCode: String((r as { customerCode?: string }).customerCode ?? ''),
            nav: String((r as { nav?: string }).nav ?? '0'),
          })),
        },
      ],
      { notes: ['Word template BCHĐ: chưa port'] },
    );
  }
}

/** C7 – KQHĐKD / CĐKT 1125 (Bravo). */
@Injectable()
export class TcamKqhdkdBalanceReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.kqhdkd-balance',
    code: 'C7',
    fund: 'TCAM',
    title: 'TCAM – KQHĐKD / CĐKT 1125',
    description: 'Port kqhdkd + balance-sheet-1125: Bravo CanDoiTaiKhoan.',
    legacyRoutes: ['GET /tcam/report/kqhdkd/kqhdkd', 'GET /tcam/balance-sheet-1125'],
    params: [{ ...P_FROM, required: true }, P_TO],
    exports: ['xlsx'],
    sources: ['BRAVO'],
  };
  constructor(@Inject(BRAVO_READ_PORT) private readonly bravo: BravoReadPort) {}
  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const to = parseDate(params.toDate, 'Đến ngày', ctx.clock.today);
    const from = parseDate(params.fromDate, 'Từ ngày');
    const rows = await this.bravo.runReport('CanDoiTaiKhoanTCAM', { fromDate: from.iso, toDate: to.iso });
    return result(this.definition, { fromDate: from.iso, toDate: to.iso }, [
      {
        key: 'balance',
        title: 'Cân đối / KQHĐKD nguồn',
        columns: [
          col('account', 'TK'),
          col('name', 'Tên'),
          col('debit', 'Nợ', 'decimal', 0),
          col('credit', 'Có', 'decimal', 0),
        ],
        rows: rows.slice(0, 500).map((r) => ({
          account: String(r.Account ?? ''),
          name: String(r.AccountName ?? ''),
          debit: String(r.DebitBal2 ?? '0'),
          credit: String(r.CreditBal2 ?? '0'),
        })),
      },
    ]);
  }
}

/** C8 – Dữ liệu cung cấp KSNB (3 quỹ tóm tắt). */
@Injectable()
export class TcamKsnbReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.ksnb',
    code: 'C8',
    fund: 'TCAM',
    title: 'TCAM/TCIF/TCGF – Dữ liệu KSNB',
    description: 'Port KSNB (rút gọn): NAV TCAM + UnitNAV TCGF ngày.',
    legacyRoutes: ['(tcamController KSNB export)'],
    params: [P_DATE],
    exports: ['xlsx'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort) {}
  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const [navs, unitNav] = await Promise.all([
      this.fs.listNavsByDate(date.toDateInt()),
      this.fs.findTcgfUnitNav(date.toDateInt()),
    ]);
    return result(
      this.definition,
      { date: date.iso },
      [
        {
          key: 'tcam',
          title: 'NAV TCAM',
          columns: [col('customerCode', 'KH'), col('nav', 'NAV', 'decimal', 0)],
          rows: navs.slice(0, 300).map((r) => ({
            customerCode: String((r as { customerCode?: string }).customerCode ?? ''),
            nav: String((r as { nav?: string }).nav ?? '0'),
          })),
        },
        {
          key: 'tcgf',
          title: 'UnitNAV TCGF',
          columns: [col('key', 'Chỉ tiêu'), col('value', 'Giá trị', 'decimal', 4)],
          rows: [{ key: 'unitNav', value: unitNav ?? '0' }],
        },
      ],
      { notes: ['Template Excel KSNB 3 quỹ: chưa port đủ cột phí TCIF'] },
    );
  }
}
