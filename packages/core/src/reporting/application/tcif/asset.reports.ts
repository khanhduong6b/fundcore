import { BusinessDate } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import { FINSUPPORT_READ_PORT, type FinsupportReadPort, MISA_READ_PORT, type MisaReadPort } from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult, ReportRow } from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import { assetScopeKeep, filterLatestByQuarter, fourQuarterEnds } from '../../domain/tcif/asset-structure';
import { tcifCdtsValues } from '../../domain/tcif/investment-activities';
import { lastDayOfMonthInt } from '../../domain/tcif/kqhdkd';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseIntParam, result } from '../report-kit';

const BAL_COLS = [
  col('year', 'Năm'),
  col('month', 'Tháng'),
  col('dateInt', 'Ngày', 'decimal', 0),
  col('account', 'TK'),
  col('closingDebit', 'Dư Nợ cuối', 'decimal', 0),
  col('closingCredit', 'Dư Có cuối', 'decimal', 0),
];

/** F4 – Cơ cấu tài sản = getAssetStructureData (tcam_tcif_account_balances) */
@Injectable()
export class TcifAssetStructureReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcif.asset-structure',
    code: 'F4',
    fund: 'TCIF',
    title: 'TCIF – Cơ cấu tài sản',
    description:
      'Port getAssetStructureData: dư TK 112/1281/121/131 theo tháng (dataTaiSan) + quy mô TS 112/121/411/421/128/131 lấy tháng cuối quý (dataAssetScope).',
    legacyRoutes: ['GET /tcif/report/asset-structure'],
    params: [{ key: 'years', label: 'Năm', type: 'text', required: true }],
    exports: ['xlsx'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const year = parseIntParam(params.years ?? params.year, 0, 2000, 2100);
    if (!year) throw new ReportParamError('year is required');
    const asset = ['112', '1281', '121', '131'];
    const scope = ['112', '121', '411', '421', '128', '131'];
    const raw = await this.fs.listTcifAccountBalances([year], [...asset, '411', '421', '128', '138']);
    const toRow = (r: (typeof raw)[number]): ReportRow => ({
      year: String(r.year),
      month: String(r.month),
      dateInt: String(r.dateInt),
      account: r.accountNumber,
      closingDebit: r.closingDebit,
      closingCredit: r.closingCredit,
    });
    const sortKey = (a: (typeof raw)[number], b: (typeof raw)[number]) =>
      a.dateInt - b.dateInt || a.accountNumber.localeCompare(b.accountNumber);
    return result(this.definition, { years: String(year) }, [
      {
        key: 'dataTaiSan',
        title: `Tài sản ${year}`,
        columns: BAL_COLS,
        rows: raw
          .filter((r) => asset.includes(r.accountNumber))
          .sort(sortKey)
          .map(toRow),
      },
      {
        key: 'dataAssetScope',
        title: `Quy mô tài sản theo quý ${year}`,
        columns: BAL_COLS,
        rows: filterLatestByQuarter(
          raw.filter((r) => scope.includes(r.accountNumber)),
          ctx.clock.today,
        )
          .sort(sortKey)
          .map(toRow),
      },
    ]);
  }
}

/** F4 – Quy mô tài sản 4 quý = getAssetScope (Misa cân đối ngày cuối quý) */
@Injectable()
export class TcifAssetScopeReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcif.asset-scope',
    code: 'F4',
    fund: 'TCIF',
    title: 'TCIF – Quy mô tài sản 4 quý',
    description:
      'Port getAssetScope: Misa CanDoiTaiKhoan tại ngày cuối 4 quý liền kề, TK 112/121/411/421/128/131; bỏ quý chưa kết thúc (theo ngày T2–T6 cuối quý).',
    legacyRoutes: ['GET /tcif/report/asset-scope'],
    params: [
      { key: 'year', label: 'Năm', type: 'text', required: true },
      { key: 'quarter', label: 'Quý', type: 'text', required: true },
    ],
    exports: ['xlsx'],
    sources: ['MISA'],
  };
  constructor(@Inject(MISA_READ_PORT) private readonly misa: MisaReadPort) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const year = parseIntParam(params.year, 0, 2000, 2100);
    const quarter = parseIntParam(params.quarter, 0, 1, 4);
    if (!year || !quarter) throw new ReportParamError('Thiếu năm/quý hợp lệ');
    const scope = ['112', '121', '411', '421', '128', '131'];
    const rows: ReportRow[] = [];
    for (const q of fourQuarterEnds(year, quarter)) {
      if (!assetScopeKeep(q.year, q.quarter, year, ctx.clock.today)) continue;
      const dt = lastDayOfMonthInt(q.year, q.quarter * 3);
      const iso = BusinessDate.fromDateInt(dt).iso;
      const data = await this.misa.runReport('CanDoiTaiKhoan', { fromDate: iso, toDate: iso });
      for (const d of data) {
        const acc = String(d.AccountNumber ?? '');
        if (!scope.includes(acc)) continue;
        rows.push({
          year: String(q.year),
          month: String(q.quarter * 3),
          dateInt: String(dt),
          account: acc,
          closingDebit: String(d.ClosingDebitAmount ?? '0'),
          closingCredit: String(d.ClosingCreditAmount ?? '0'),
        });
      }
    }
    return result(this.definition, { year: String(year), quarter: String(quarter) }, [
      { key: 'assetScope', title: `Quy mô TS 4 quý đến Q${quarter}/${year}`, columns: BAL_COLS, rows },
    ]);
  }
}

/** F4 – Chuỗi D27 (NAV) theo tháng = getCdtsD27Series (giá trị đã chốt trong tcam_tcif_investment_activities) */
@Injectable()
export class TcifD27SeriesReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcif.d27-series',
    code: 'F4',
    fund: 'TCIF',
    title: 'TCIF – Chuỗi D27 (tài sản ròng) theo tháng',
    description:
      'Port getCdtsD27Series: cdts.D27 của báo cáo HĐĐT tháng đã lưu. Tháng chưa lưu: tính lại như getData (F2) – CĐTS D27 từ Misa CanDoiTaiKhoan tháng.',
    legacyRoutes: ['GET /tcif/report/cdts/d27-series'],
    params: [
      { key: 'year', label: 'Năm', type: 'text', required: true },
      { key: 'month', label: 'Đến tháng', type: 'text', required: true },
    ],
    exports: ['xlsx'],
    sources: ['FINSUPPORT', 'MISA'],
  };
  constructor(
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
    @Inject(MISA_READ_PORT) private readonly misa: MisaReadPort,
  ) {}

  async run(params: ReportParams, _ctx: ReportContext): Promise<ReportResult> {
    const year = parseIntParam(params.year, 0, 1900, 2100);
    const month = parseIntParam(params.month, 0, 1, 12);
    if (!year || !month) throw new ReportParamError('month/year is required and must be valid');
    const months = Array.from({ length: month }, (_, i) => i + 1);
    const stored = new Map((await this.fs.listTcifInvestmentActivityD27(year, months)).map((d) => [d.month, d.d27]));
    const rows = await Promise.all(
      months.map(async (mm) => {
        const v = stored.get(mm);
        if (v !== undefined && v !== null) return { month: String(mm), year: String(year), d27: v };
        // = fallback getData('month'): cdts.D27 = Tổng tài sản − Tổng nợ (CanDoiTaiKhoan tháng)
        const mmp = String(mm).padStart(2, '0');
        const last = String(lastDayOfMonthInt(year, mm) % 100).padStart(2, '0');
        const canDoi = await this.misa.runReport('CanDoiTaiKhoan', {
          fromDate: `${year}-${mmp}-01`,
          toDate: `${year}-${mmp}-${last}`,
        });
        return { month: String(mm), year: String(year), d27: tcifCdtsValues(canDoi).get('D27')?.toFixed() ?? '0' };
      }),
    );
    const warnings: string[] = [];
    return result(
      this.definition,
      { year: String(year), month: String(month) },
      [
        {
          key: 'd27',
          title: `D27 1–${month}/${year}`,
          columns: [col('year', 'Năm'), col('month', 'Tháng'), col('d27', 'D27', 'decimal', 0)],
          rows,
        },
      ],
      { warnings },
    );
  }
}
