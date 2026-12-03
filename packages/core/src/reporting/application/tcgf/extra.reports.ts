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
import { P_DATE, P_FROM, P_TO } from '../tcam/common';

/** G5 – NAV CCQ (Mongo UnitNAV series). */
@Injectable()
export class TcgfNavCcqReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcgf.navccq',
    code: 'G5',
    fund: 'TCGF',
    title: 'TCGF – NAV CCQ',
    description: 'Port navccq (đọc): series UnitNAV từ Mongo finsupport.',
    legacyRoutes: ['GET /cfo/tcgf/navccq'],
    params: [P_DATE],
    exports: ['xlsx'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort) {}
  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const navs = await this.fs.listTcgfUnitNavs();
    const filtered = navs.filter((n) => n.dateInt <= date.toDateInt()).slice(0, 500);
    return result(
      this.definition,
      { date: date.iso },
      [
        {
          key: 'navccq',
          title: `NAV CCQ ≤ ${date.iso}`,
          columns: [col('dateInt', 'Ngày', 'decimal', 0), col('unitNav', 'UnitNAV', 'decimal', 4)],
          rows: filtered.map((n) => ({ dateInt: String(n.dateInt), unitNav: n.unitNav })),
        },
      ],
      { notes: ['sync/publish ghi finsupport: ngoài phạm vi'] },
    );
  }
}

/** G3 – KQHĐKD / tài sản ròng series (Bravo cân đối E01). */
@Injectable()
export class TcgfKqhdkdReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcgf.kqhdkd',
    code: 'G3',
    fund: 'TCGF',
    title: 'TCGF – KQHĐKD / tài sản ròng',
    description: 'Port kqhdkd/tai-san-rong-series (rút gọn): CanDoiTaiKhoanTCGF.',
    legacyRoutes: ['GET /cfo/tcgf/report/kqhdkd', 'GET /cfo/tcgf/tai-san-rong-series'],
    params: [{ ...P_FROM, required: true }, P_TO],
    exports: ['xlsx'],
    sources: ['BRAVO'],
  };
  constructor(@Inject(BRAVO_READ_PORT) private readonly bravo: BravoReadPort) {}
  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const to = parseDate(params.toDate, 'Đến ngày', ctx.clock.today);
    const from = parseDate(params.fromDate, 'Từ ngày');
    const rows = await this.bravo.runReport('CanDoiTaiKhoanTCGF', { fromDate: from.iso, toDate: to.iso });
    return result(
      this.definition,
      { fromDate: from.iso, toDate: to.iso },
      [
        {
          key: 'balance',
          title: `Cân đối TCGF ${from.iso}→${to.iso}`,
          columns: [
            col('account', 'TK'),
            col('name', 'Tên'),
            col('debit', 'DebitBal2', 'decimal', 0),
            col('credit', 'CreditBal2', 'decimal', 0),
          ],
          rows: rows.slice(0, 500).map((r) => ({
            account: String(r.Account ?? ''),
            name: String(r.AccountName ?? ''),
            debit: String(r.DebitBal2 ?? r.ClosingDebitAmount ?? '0'),
            credit: String(r.CreditBal2 ?? r.ClosingCreditAmount ?? '0'),
          })),
        },
      ],
      { notes: ['downloadFormula Excel: chưa port template'] },
    );
  }
}

/** G6 – Kết quả giao dịch (XNT E01 kỳ). */
@Injectable()
export class TcgfTradingResultReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcgf.trading-result',
    code: 'G6',
    fund: 'TCGF',
    title: 'TCGF – Kết quả giao dịch',
    description: 'Port trading-result (rút gọn): TongHopNhapXuatTonTCGF. Email cảnh báo ngoài phạm vi.',
    legacyRoutes: [
      'GET /cfo/tcgf/trading-result',
      'GET /cfo/tcgf/vendor-performance',
      'GET /cfo/tcgf/total-transvalue-by-customer',
    ],
    params: [{ ...P_FROM, required: true }, P_TO],
    exports: ['xlsx'],
    sources: ['BRAVO'],
  };
  constructor(@Inject(BRAVO_READ_PORT) private readonly bravo: BravoReadPort) {}
  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const to = parseDate(params.toDate, 'Đến ngày', ctx.clock.today);
    const from = parseDate(params.fromDate, 'Từ ngày');
    const rows = await this.bravo.runReport('TongHopNhapXuatTonTCGF', { fromDate: from.iso, toDate: to.iso });
    return result(
      this.definition,
      { fromDate: from.iso, toDate: to.iso },
      [
        {
          key: 'xnt',
          title: 'XNT kỳ',
          columns: [
            col('itemCode', 'Mã'),
            col('itemName', 'Tên'),
            col('closeInventory', 'Tồn', 'decimal', 0),
            col('closeAmount', 'GT', 'decimal', 0),
          ],
          rows: rows.map((r) => ({
            itemCode: String(r.ItemCode ?? ''),
            itemName: String(r.ItemName ?? ''),
            closeInventory: String(r.CloseInventory ?? '0'),
            closeAmount: String(r.CloseAmount ?? r.OriginalCloseAmount ?? '0'),
          })),
        },
      ],
      { notes: ['vendor-performance / transvalue-by-customer: dùng chung XNT rút gọn'] },
    );
  }
}
