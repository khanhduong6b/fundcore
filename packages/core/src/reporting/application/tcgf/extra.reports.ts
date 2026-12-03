import { Inject, Injectable } from '@nestjs/common';
import {
  BRAVO_READ_PORT,
  type BravoReadPort,
  FINSUPPORT_READ_PORT,
  type FinsupportReadPort,
} from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseDate, parseIntParam, result } from '../report-kit';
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

/** G1 – Báo cáo tháng (UnitNAV + XNT CCQ tóm tắt; không PDF/email). */
@Injectable()
export class TcgfMonthlyReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcgf.monthly',
    code: 'G1',
    fund: 'TCGF',
    title: 'TCGF – Báo cáo tháng',
    description: 'Port getDataMonthReport (rút gọn đọc): UnitNAV + XNT CCQ trong tháng. PDF/email ngoài phạm vi.',
    legacyRoutes: ['GET /cfo/tcgf/getDataMonthReport'],
    params: [
      { key: 'month', label: 'Tháng', type: 'text', required: true },
      { key: 'year', label: 'Năm', type: 'text', required: true },
    ],
    exports: ['xlsx'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort) {}
  async run(params: ReportParams, _ctx: ReportContext): Promise<ReportResult> {
    const month = parseIntParam(params.month, 0, 1, 12);
    const year = parseIntParam(params.year, 0, 2000, 2100);
    if (!month || !year) throw new ReportParamError('Thiếu tháng/năm');
    const fromInt = year * 10000 + month * 100 + 1; // allow-number: dateInt
    const toInt = year * 10000 + month * 100 + 31;
    const [navs, ccq] = await Promise.all([this.fs.listTcgfUnitNavs(), this.fs.listTcgfXuatNhapTonCcq(fromInt, toInt)]);
    return result(
      this.definition,
      { month: String(month), year: String(year) },
      [
        {
          key: 'navccq',
          title: 'UnitNAV trong tháng',
          columns: [col('dateInt', 'Ngày', 'decimal', 0), col('unitNav', 'UnitNAV', 'decimal', 4)],
          rows: navs
            .filter((n) => n.dateInt >= fromInt && n.dateInt <= toInt)
            .map((n) => ({
              dateInt: String(n.dateInt),
              unitNav: n.unitNav,
            })),
        },
        {
          key: 'ccq',
          title: 'XNT CCQ',
          columns: [col('dateInt', 'Ngày', 'decimal', 0), col('itemCode', 'Mã'), col('qty', 'KL', 'decimal', 0)],
          rows: ccq.slice(0, 1000).map((d) => ({
            dateInt: String(d.dateInt ?? ''),
            itemCode: String(d.ItemCode ?? d.itemCode ?? ''),
            qty: String(d.Quantity ?? d.CloseInventory ?? '0'),
          })),
        },
      ],
      { notes: ['PDF/email ngoài phạm vi; payload dthd Mongo đầy đủ chưa map'] },
    );
  }
}

/** G2 – Báo cáo tuần (UnitNAV gần nhất; không PDF/email). */
@Injectable()
export class TcgfWeeklyReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcgf.weekly',
    code: 'G2',
    fund: 'TCGF',
    title: 'TCGF – Báo cáo tuần',
    description: 'Port getDataWeekReport (rút gọn): UnitNAV trong khoảng. PDF/email ngoài phạm vi.',
    legacyRoutes: ['GET /cfo/tcgf/getDataWeekReport'],
    params: [{ ...P_FROM, required: true }, P_TO],
    exports: ['xlsx'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort) {}
  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const to = parseDate(params.toDate, 'Đến ngày', ctx.clock.today);
    const from = parseDate(params.fromDate, 'Từ ngày');
    const navs = await this.fs.listTcgfUnitNavs();
    const rows = navs.filter((n) => n.dateInt >= from.toDateInt() && n.dateInt <= to.toDateInt());
    return result(
      this.definition,
      { fromDate: from.iso, toDate: to.iso },
      [
        {
          key: 'week',
          title: `NAV tuần ${from.iso}→${to.iso}`,
          columns: [col('dateInt', 'Ngày', 'decimal', 0), col('unitNav', 'UnitNAV', 'decimal', 4)],
          rows: rows.map((n) => ({ dateInt: String(n.dateInt), unitNav: n.unitNav })),
        },
      ],
      { notes: ['AUM theo ĐLPP / PDF: chưa port'] },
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

/** G7 – Hoa hồng CTV (placeholder đọc UnitNAV – settings CTV chưa port collection). */
@Injectable()
export class TcgfCommissionReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcgf.commission',
    code: 'G7',
    fund: 'TCGF',
    title: 'TCGF – Hoa hồng CTV',
    description: 'Port dataCommissionFee (khung): cần TcgfCtvSetting + investor trans; hiện trả UnitNAV + ghi chú.',
    legacyRoutes: ['GET /cfo/tcgf/dataCommissionFee'],
    params: [{ ...P_FROM, required: true }, P_TO],
    exports: ['xlsx'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort) {}
  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const to = parseDate(params.toDate, 'Đến ngày', ctx.clock.today);
    const from = parseDate(params.fromDate, 'Từ ngày');
    const navs = await this.fs.listTcgfUnitNavs();
    return result(
      this.definition,
      { fromDate: from.iso, toDate: to.iso },
      [
        {
          key: 'nav',
          title: 'UnitNAV (nguồn tính phí)',
          columns: [col('dateInt', 'Ngày', 'decimal', 0), col('unitNav', 'UnitNAV', 'decimal', 4)],
          rows: navs
            .filter((n) => n.dateInt >= from.toDateInt() && n.dateInt <= to.toDateInt())
            .map((n) => ({ dateInt: String(n.dateInt), unitNav: n.unitNav })),
        },
      ],
      {
        notes: ['TcgfCtvSetting / commission detail: collection chưa expose qua FinsupportReadPort – G7 khung'],
        warnings: ['Tính hoa hồng đầy đủ chưa sẵn sàng'],
      },
    );
  }
}

/** G8 – Chỉ tiêu giới hạn (khung – collection LimitedIndicators chưa expose). */
@Injectable()
export class TcgfLimitedIndicatorsReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcgf.limited-indicators',
    code: 'G8',
    fund: 'TCGF',
    title: 'TCGF – Chỉ tiêu giới hạn',
    description: 'Port limited-indicators (khung): chờ listTcgfLimitedIndicators trên FinsupportReadPort.',
    legacyRoutes: ['GET /cfo/tcgf/limited-indicators'],
    params: [P_DATE],
    exports: ['xlsx'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort) {}
  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const unitNav = await this.fs.findTcgfUnitNav(date.toDateInt());
    return result(
      this.definition,
      { date: date.iso },
      [
        {
          key: 'status',
          title: 'Trạng thái',
          columns: [col('key', 'Chỉ tiêu'), col('value', 'Giá trị')],
          rows: [
            { key: 'unitNav', value: unitNav ?? '0' },
            { key: 'limitedIndicators', value: '(chưa port collection)' },
          ],
        },
      ],
      {
        notes: ['email ngoài phạm vi', 'Cần thêm FinsupportReadPort.listTcgfLimitedIndicators'],
        warnings: ['Dữ liệu chỉ tiêu giới hạn chưa đọc được'],
      },
    );
  }
}
