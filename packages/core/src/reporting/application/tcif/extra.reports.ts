import { BusinessDate, Decimal } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import { MISA_READ_PORT, type MisaReadPort } from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseDate, parseIntParam, result } from '../report-kit';
import { P_DATE, P_FROM, P_TO } from '../tcam/common';

/** F3 – KQHĐKD TCIF từ Misa SoNhatKyChung (tóm tắt theo tài khoản). */
@Injectable()
export class TcifKqhdkdReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcif.kqhdkd',
    code: 'F3',
    fund: 'TCIF',
    title: 'TCIF – Kết quả hoạt động kinh doanh',
    description: 'Port getDataKqHdKd (rút gọn): tổng hợp Misa SoNhatKyChung theo Account.',
    legacyRoutes: ['GET /tcif/report/kqhdkd/kqhdkd'],
    params: [{ ...P_FROM, required: true }, P_TO],
    exports: ['xlsx'],
    sources: ['MISA'],
  };
  constructor(@Inject(MISA_READ_PORT) private readonly misa: MisaReadPort) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const to = parseDate(params.toDate, 'Đến ngày', ctx.clock.today);
    const from = parseDate(params.fromDate, 'Từ ngày');
    if (from.toDateInt() > to.toDateInt()) throw new ReportParamError('Từ ngày phải trước Đến ngày');
    const rows = await this.misa.runReport('SoNhatKyChung', { fromDate: from.iso, toDate: to.iso });
    const byAcc = new Map<string, { account: string; name: string; debit: string; credit: string; n: number }>();
    for (const r of rows) {
      const account = String(r.AccountNumber ?? r.Account ?? r.AccountID ?? '');
      if (!account) continue;
      const cur = byAcc.get(account) ?? {
        account,
        name: String(r.AccountName ?? r.Description ?? ''),
        debit: '0',
        credit: '0',
        n: 0,
      };
      // accumulate as string decimal via Number-free: keep last raw sums using string add via misa already decimal strings
      const d = new Decimal(cur.debit).plus(String(r.DebitAmount ?? r.Debit ?? '0'));
      const c = new Decimal(cur.credit).plus(String(r.CreditAmount ?? r.Credit ?? '0'));
      cur.debit = d.toFixed();
      cur.credit = c.toFixed();
      cur.n += 1; // allow-number: count
      byAcc.set(account, cur);
    }
    return result(
      this.definition,
      { fromDate: from.iso, toDate: to.iso },
      [
        {
          key: 'kqhdkd',
          title: `KQHĐKD TCIF ${from.iso} → ${to.iso}`,
          columns: [
            col('account', 'TK'),
            col('name', 'Tên'),
            col('debit', 'Nợ', 'decimal', 0),
            col('credit', 'Có', 'decimal', 0),
            col('entries', 'Số bút toán', 'decimal', 0),
          ],
          rows: [...byAcc.values()]
            .sort((a, b) => a.account.localeCompare(b.account))
            .map((r) => ({
              account: r.account,
              name: r.name,
              debit: r.debit,
              credit: r.credit,
              entries: String(r.n),
            })),
        },
      ],
      { notes: ['Bản finsupport có công thức dòng P&L đầy đủ; đây là sổ nhật ký chung gộp theo TK'] },
    );
  }
}

/** F2 – Hoạt động đầu tư (XNT kỳ). */
@Injectable()
export class TcifInvestmentActivitiesReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcif.investment-activities',
    code: 'F2',
    fund: 'TCIF',
    title: 'TCIF – Hoạt động đầu tư',
    description: 'Port investment-activities (rút gọn): Misa TongHopKho trong kỳ.',
    legacyRoutes: ['GET /cfo/reports/investment-activities'],
    params: [{ ...P_FROM, required: true }, P_TO],
    exports: ['xlsx'],
    sources: ['MISA'],
  };
  constructor(@Inject(MISA_READ_PORT) private readonly misa: MisaReadPort) {}
  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const to = parseDate(params.toDate, 'Đến ngày', ctx.clock.today);
    const from = parseDate(params.fromDate, 'Từ ngày');
    const rows = await this.misa.runReport('TongHopKho', { fromDate: from.iso, toDate: to.iso });
    return result(this.definition, { fromDate: from.iso, toDate: to.iso }, [
      {
        key: 'inv',
        title: `HĐĐT TCIF ${from.iso}→${to.iso}`,
        columns: [
          col('code', 'Mã'),
          col('name', 'Tên'),
          col('openQty', 'Tồn đầu', 'decimal', 0),
          col('inQty', 'Nhập', 'decimal', 0),
          col('outQty', 'Xuất', 'decimal', 0),
          col('closeQty', 'Tồn cuối', 'decimal', 0),
          col('closeAmt', 'GT cuối', 'decimal', 0),
        ],
        rows: rows.map((r) => ({
          code: String(r.InventoryItemCode ?? ''),
          name: String(r.InventoryItemName ?? ''),
          openQty: String(r.OpeningQuantity ?? r.OpenInventory ?? '0'),
          inQty: String(r.InwardQuantity ?? r.ReceiptQuantity ?? '0'),
          outQty: String(r.OutwardQuantity ?? r.IssueQuantity ?? '0'),
          closeQty: String(r.ClosingQuantity ?? r.CloseInventory ?? '0'),
          closeAmt: String(r.ClosingAmount ?? r.CloseAmount ?? '0'),
        })),
      },
    ]);
  }
}

// Concrete injectable classes (Nest needs named classes)
@Injectable()
export class TcifAssetStructureReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcif.asset-structure',
    code: 'F4',
    fund: 'TCIF',
    title: 'TCIF – Cơ cấu tài sản',
    description: 'Port asset-structure (rút gọn): Misa CanDoiTaiKhoan.',
    legacyRoutes: [
      'GET /tcif/report/asset-structure',
      'GET /tcif/report/cdts/d27-series',
      'GET /tcif/report/asset-scope',
    ],
    params: [P_DATE],
    exports: ['xlsx'],
    sources: ['MISA'],
  };
  constructor(@Inject(MISA_READ_PORT) private readonly misa: MisaReadPort) {}
  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const rows = await this.misa.runReport('CanDoiTaiKhoan', { fromDate: date.iso, toDate: date.iso });
    return result(
      this.definition,
      { date: date.iso },
      [
        {
          key: 'assets',
          title: `Cơ cấu TS ${date.iso}`,
          columns: [
            col('account', 'TK'),
            col('name', 'Tên'),
            col('debit', 'Nợ', 'decimal', 0),
            col('credit', 'Có', 'decimal', 0),
          ],
          rows: rows.slice(0, 500).map((r) => ({
            account: String(r.AccountNumber ?? r.Account ?? ''),
            name: String(r.AccountName ?? ''),
            debit: String(r.DebitAmount ?? r.DebitBal2 ?? '0'),
            credit: String(r.CreditAmount ?? r.CreditBal2 ?? '0'),
          })),
        },
      ],
      { notes: ['D27 series / quy mô TS: dùng chung nguồn cân đối; series đầy đủ chưa port'] },
    );
  }
}

@Injectable()
export class TcifPerformanceReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcif.performance',
    code: 'F5',
    fund: 'TCIF',
    title: 'TCIF – Hiệu quả / ROA-ROAE',
    description: 'Port roa-roae/performence (rút gọn): CanDoiTaiKhoan kỳ + YTD.',
    legacyRoutes: ['GET /tcif/report/roa-roae', 'GET /tcif/report/performence', 'GET /tcif/report/performence-luyke'],
    params: [P_DATE],
    exports: ['xlsx'],
    sources: ['MISA'],
  };
  constructor(@Inject(MISA_READ_PORT) private readonly misa: MisaReadPort) {}
  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const y0 = BusinessDate.parse(`${date.iso.slice(0, 4)}-01-01`);
    const [period, ytd] = await Promise.all([
      this.misa.runReport('SoNhatKyChung', { fromDate: date.iso, toDate: date.iso }),
      this.misa.runReport('SoNhatKyChung', { fromDate: y0.iso, toDate: date.iso }),
    ]);
    return result(
      this.definition,
      { date: date.iso },
      [
        {
          key: 'period',
          title: 'Bút toán kỳ (mẫu)',
          columns: [col('account', 'TK'), col('debit', 'Nợ', 'decimal', 0), col('credit', 'Có', 'decimal', 0)],
          rows: period.slice(0, 200).map((r) => ({
            account: String(r.AccountNumber ?? r.Account ?? ''),
            debit: String(r.DebitAmount ?? r.Debit ?? '0'),
            credit: String(r.CreditAmount ?? r.Credit ?? '0'),
          })),
        },
        {
          key: 'ytd',
          title: 'Bút toán YTD (mẫu)',
          columns: [col('account', 'TK'), col('debit', 'Nợ', 'decimal', 0), col('credit', 'Có', 'decimal', 0)],
          rows: ytd.slice(0, 200).map((r) => ({
            account: String(r.AccountNumber ?? r.Account ?? ''),
            debit: String(r.DebitAmount ?? r.Debit ?? '0'),
            credit: String(r.CreditAmount ?? r.Credit ?? '0'),
          })),
        },
      ],
      { notes: ['ROA/ROAE công thức finsupport chưa port – xuất nguồn sổ để đối soát'] },
    );
  }
}

@Injectable()
export class TcifSpotlightReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcif.spotlight',
    code: 'F6',
    fund: 'TCIF',
    title: 'TCIF – Investment / Income spotlight',
    description: 'Port spotlight (rút gọn): Misa CanDoiTaiKhoan.',
    legacyRoutes: ['GET /tcif/report/investment-spotlight', 'GET /tcif/report/income-statement-spotlight'],
    params: [P_DATE],
    exports: ['xlsx'],
    sources: ['MISA'],
  };
  constructor(@Inject(MISA_READ_PORT) private readonly misa: MisaReadPort) {}
  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const rows = await this.misa.runReport('CanDoiTaiKhoan', { fromDate: date.iso, toDate: date.iso });
    return result(this.definition, { date: date.iso }, [
      {
        key: 'spotlight',
        title: `Spotlight ${date.iso}`,
        columns: [
          col('account', 'TK'),
          col('name', 'Tên'),
          col('debit', 'Nợ', 'decimal', 0),
          col('credit', 'Có', 'decimal', 0),
        ],
        rows: rows.slice(0, 300).map((r) => ({
          account: String(r.AccountNumber ?? r.Account ?? ''),
          name: String(r.AccountName ?? ''),
          debit: String(r.DebitAmount ?? r.DebitBal2 ?? '0'),
          credit: String(r.CreditAmount ?? r.CreditBal2 ?? '0'),
        })),
      },
    ]);
  }
}

/** F7 – BC KQKD gửi IC (không email; xuất bảng nguồn). */
@Injectable()
export class TcifReportIcReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcif.report-ic',
    code: 'F7',
    fund: 'TCIF',
    title: 'TCIF – BC KQKD gửi IC',
    description: 'Port report-ic (không email/PDF Word): nguồn SoNhatKyChung tháng.',
    legacyRoutes: ['GET /cfo/tcif/report-ic'],
    params: [
      { key: 'month', label: 'Tháng', type: 'text', required: true },
      { key: 'year', label: 'Năm', type: 'text', required: true },
    ],
    exports: ['xlsx'],
    sources: ['MISA'],
  };
  constructor(@Inject(MISA_READ_PORT) private readonly misa: MisaReadPort) {}
  async run(params: ReportParams, _ctx: ReportContext): Promise<ReportResult> {
    const month = parseIntParam(params.month, 0, 1, 12);
    const year = parseIntParam(params.year, 0, 2000, 2100);
    if (!month || !year) throw new ReportParamError('Thiếu tháng/năm');
    const from = BusinessDate.parse(`${year}-${String(month).padStart(2, '0')}-01`);
    const to = BusinessDate.parse(
      `${month === 12 ? year + 1 : year}-${String(month === 12 ? 1 : month + 1).padStart(2, '0')}-01`,
    ).addDays(-1);
    const rows = await this.misa.runReport('SoNhatKyChung', { fromDate: from.iso, toDate: to.iso });
    return result(
      this.definition,
      { month: String(month), year: String(year) },
      [
        {
          key: 'ic',
          title: `KQKD IC ${month}/${year}`,
          columns: [col('account', 'TK'), col('debit', 'Nợ', 'decimal', 0), col('credit', 'Có', 'decimal', 0)],
          rows: rows.slice(0, 500).map((r) => ({
            account: String(r.AccountNumber ?? r.Account ?? ''),
            debit: String(r.DebitAmount ?? r.Debit ?? '0'),
            credit: String(r.CreditAmount ?? r.Credit ?? '0'),
          })),
        },
      ],
      { notes: ['PDF/Word template + email: ngoài phạm vi'] },
    );
  }
}
