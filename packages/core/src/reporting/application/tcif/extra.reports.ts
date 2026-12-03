import { BusinessDate, Decimal } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import { FINSUPPORT_READ_PORT, type FinsupportReadPort, MISA_READ_PORT, type MisaReadPort } from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import {
  lastDayOfMonthInt,
  lastFourQuarters,
  roaRoaeQuarter,
  tcifKqhdkdMonth,
  tcifProfit,
} from '../../domain/tcif/kqhdkd';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseDate, parseIntParam, result } from '../report-kit';
import { P_DATE, P_FROM, P_TO } from '../tcam/common';

/** F3 – KQHĐKD TCIF = TcifController.getDataKqHdKd (doanh thu 4 nhóm + lợi nhuận theo tháng, Misa SoNhatKyChung). */
@Injectable()
export class TcifKqhdkdReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcif.kqhdkd',
    code: 'F3',
    fund: 'TCIF',
    title: 'TCIF – Kết quả hoạt động kinh doanh',
    description:
      'Port getDataKqHdKd: mỗi tháng gọi Misa SoNhatKyChung; doanh thu đầu tư CK (5115/9112), bán CK (5114/9111 − 9111/63214), cổ tức (5111), lãi tiền gửi (51131+51132 − 9111/51132), lợi nhuận (9111/4211, 9112/4212).',
    legacyRoutes: ['GET /tcif/report/kqhdkd/kqhdkd'],
    params: [
      { key: 'months', label: 'Các tháng (vd 1,2,3)', type: 'text', required: true },
      { key: 'year', label: 'Năm', type: 'text' },
      { key: 'years', label: 'Các năm (vd 2025,2026) – dùng khi không có Năm', type: 'text' },
    ],
    exports: ['xlsx'],
    sources: ['MISA'],
  };
  constructor(@Inject(MISA_READ_PORT) private readonly misa: MisaReadPort) {}

  async run(params: ReportParams, _ctx: ReportContext): Promise<ReportResult> {
    const months = (params.months ?? '')
      .split(',')
      .map((m) => Number.parseInt(m.trim(), 10))
      .filter((m) => m >= 1 && m <= 12);
    const yearsRaw = params.year?.trim() ? params.year : (params.years ?? '');
    const years = yearsRaw
      .split(',')
      .map((y) => Number.parseInt(y.trim(), 10))
      .filter((y) => y >= 2000 && y <= 2100);
    if (!months.length || !years.length) throw new ReportParamError('Thiếu months và year/years hợp lệ');
    const tot = {
      dauTuCK: new Decimal(0),
      doanhThuBanCK: new Decimal(0),
      coTuc: new Decimal(0),
      laiTienGui: new Decimal(0),
    };
    const byMonth: Record<string, string>[] = [];
    for (const y of years) {
      for (const m of months) {
        const from = `${y}-${String(m).padStart(2, '0')}-01`;
        const to = BusinessDate.fromDateInt(lastDayOfMonthInt(y, m)).iso;
        const rows = await this.misa.runReport('SoNhatKyChung', { fromDate: from, toDate: to });
        const k = tcifKqhdkdMonth(rows);
        tot.dauTuCK = tot.dauTuCK.plus(k.dauTuCK);
        tot.doanhThuBanCK = tot.doanhThuBanCK.plus(k.doanhThuBanCK);
        tot.coTuc = tot.coTuc.plus(k.coTuc);
        tot.laiTienGui = tot.laiTienGui.plus(k.laiTienGui);
        byMonth.push({
          month: String(m),
          year: String(y),
          doanhThu: k.doanhThu.toFixed(),
          loiNhuanTT: k.loiNhuanTT.toFixed(),
          doanhThuDauTuThang: k.dauTuCK.toFixed(),
          doanhThuBanCK: k.doanhThuBanCK.toFixed(),
          doanhThuCoTuc: k.coTuc.toFixed(),
          doanhThuTienLaiGui: k.laiTienGui.toFixed(),
        });
      }
    }
    return result(this.definition, { months: months.join(','), years: years.join(',') }, [
      {
        key: 'doanhThu',
        title: 'Doanh thu lũy kế các kỳ chọn',
        columns: [col('key', 'Chỉ tiêu'), col('value', 'Giá trị', 'decimal', 0)],
        rows: [
          { key: 'dauTuCK', value: tot.dauTuCK.toFixed() },
          { key: 'doanhThuBanCK', value: tot.doanhThuBanCK.toFixed() },
          { key: 'coTuc', value: tot.coTuc.toFixed() },
          { key: 'laiTienGui', value: tot.laiTienGui.toFixed() },
        ],
      },
      {
        key: 'dataByMonth',
        title: 'Theo tháng',
        columns: [
          col('year', 'Năm'),
          col('month', 'Tháng'),
          col('doanhThu', 'Doanh thu', 'decimal', 0),
          col('loiNhuanTT', 'Lợi nhuận', 'decimal', 0),
          col('doanhThuDauTuThang', 'DT đầu tư CK', 'decimal', 0),
          col('doanhThuBanCK', 'DT bán CK', 'decimal', 0),
          col('doanhThuCoTuc', 'Cổ tức', 'decimal', 0),
          col('doanhThuTienLaiGui', 'Lãi tiền gửi', 'decimal', 0),
        ],
        rows: byMonth,
      },
    ]);
  }
}

/** F5 – ROAE/ROAA 4 quý = TcifController.getDataROAROAEQuy */
@Injectable()
export class TcifRoaRoaeReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcif.roa-roae',
    code: 'F5',
    fund: 'TCIF',
    title: 'TCIF – ROAE / ROAA theo quý',
    description:
      'Port getDataROAROAEQuy: quý chọn + 3 quý trước; lợi nhuận từ Misa SoNhatKyChung; VCSH/Tổng TS từ tcam_tcif_account_balances (dư cuối ngày cuối quý).',
    legacyRoutes: ['GET /tcif/report/roa-roae'],
    params: [
      { key: 'year', label: 'Năm', type: 'text', required: true },
      { key: 'quarter', label: 'Quý (1–4)', type: 'text', required: true },
    ],
    exports: ['xlsx'],
    sources: ['MISA', 'FINSUPPORT'],
  };
  constructor(
    @Inject(MISA_READ_PORT) private readonly misa: MisaReadPort,
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
  ) {}

  async run(params: ReportParams, _ctx: ReportContext): Promise<ReportResult> {
    const year = parseIntParam(params.year, 0, 2000, 2100);
    const quarter = parseIntParam(params.quarter, 0, 1, 4);
    if (!year || !quarter) throw new ReportParamError('Thiếu năm/quý hợp lệ');
    const balances = await this.fs.listTcifAccountBalances(
      [year - 1, year],
      ['411', '421', '112', '121', '128', '131'],
    );
    const rows: Record<string, string>[] = [];
    const warnings: string[] = [];
    for (const q of lastFourQuarters(year, quarter)) {
      const from = `${q.year}-${String(q.startMonth).padStart(2, '0')}-01`;
      const curEnd = lastDayOfMonthInt(q.year, q.endMonth);
      const prevEnd = lastDayOfMonthInt(q.year, q.startMonth - 1);
      const journal = await this.misa.runReport('SoNhatKyChung', {
        fromDate: from,
        toDate: BusinessDate.fromDateInt(curEnd).iso,
      });
      const r = roaRoaeQuarter(q, tcifProfit(journal), balances, prevEnd, curEnd);
      if (!r.roae || !r.roaa)
        warnings.push(
          `Q${q.quarter}/${q.year}: mẫu số 0 (thiếu dư TK ngày ${prevEnd}/${curEnd}) – finsupport ra Infinity/NaN`,
        );
      rows.push({
        year: String(r.year),
        quarter: String(r.quarter),
        loiNhuan: r.loiNhuan.toFixed(),
        vonChuSoHuuDK: r.vonChuSoHuuDK.toFixed(),
        vonChuSoHuuCK: r.vonChuSoHuuCK.toFixed(),
        ROAE: r.roae ? r.roae.toDecimalPlaces(10).toFixed() : '',
        tongTaiSanDK: r.tongTaiSanDK.toFixed(),
        tongTaiSanCK: r.tongTaiSanCK.toFixed(),
        ROAA: r.roaa ? r.roaa.toDecimalPlaces(10).toFixed() : '',
      });
    }
    return result(
      this.definition,
      { year: String(year), quarter: String(quarter) },
      [
        {
          key: 'roa',
          title: `ROAE/ROAA 4 quý đến Q${quarter}/${year}`,
          columns: [
            col('year', 'Năm'),
            col('quarter', 'Quý'),
            col('loiNhuan', 'Lợi nhuận', 'decimal', 0),
            col('vonChuSoHuuDK', 'VCSH đầu kỳ', 'decimal', 0),
            col('vonChuSoHuuCK', 'VCSH cuối kỳ', 'decimal', 0),
            col('ROAE', 'ROAE', 'decimal', 6),
            col('tongTaiSanDK', 'Tổng TS đầu kỳ', 'decimal', 0),
            col('tongTaiSanCK', 'Tổng TS cuối kỳ', 'decimal', 0),
            col('ROAA', 'ROAA', 'decimal', 6),
          ],
          rows,
        },
      ],
      { warnings, notes: ['D19: mẫu số 0 → để trống thay vì Infinity/NaN của finsupport'] },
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
    title: 'TCIF – Hiệu quả (performence)',
    description: 'Port roa-roae/performence (rút gọn): CanDoiTaiKhoan kỳ + YTD.',
    legacyRoutes: ['GET /tcif/report/performence', 'GET /tcif/report/performence-luyke'],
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
