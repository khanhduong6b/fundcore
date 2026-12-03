import { BusinessDate, Decimal } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import { FINSUPPORT_READ_PORT, type FinsupportReadPort, MISA_READ_PORT, type MisaReadPort } from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import {
  CDTS_LINES,
  type InvestmentActivitiesResult,
  investmentActivities,
  KQHD_LINES,
  OTHER_LINES,
  type ReportType,
  type StoredActivity,
} from '../../domain/tcif/investment-activities';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseIntParam, result } from '../report-kit';
import { WorkingDays } from '../working-days';

const pad = (n: number) => String(n).padStart(2, '0');
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export interface TcifPeriod {
  readonly reportType: ReportType;
  readonly startDate: string;
  readonly endDate: string;
  /** filter của kỳ hiện tại (handleInputParams) */
  readonly filter: Record<string, string>;
  readonly prevFilter: Record<string, string>;
  readonly prevYearFilter: Record<string, string>;
  readonly prevFromDate: string;
  readonly prevToDate: string;
  readonly lastYear: number;
}

/** = getReportRangeWithPrevious + phần đầu getData */
export function tcifPeriod(reportType: ReportType, year: number, month: number, quarter: number): TcifPeriod {
  const lastYear = year - 1;
  if (reportType === 'month') {
    const pm = month === 1 ? 12 : month - 1;
    const py = month === 1 ? year - 1 : year;
    return {
      reportType,
      startDate: `${year}-${pad(month)}-01`,
      endDate: `${year}-${pad(month)}-${pad(lastDay(year, month))}`,
      filter: { reportType, year: String(year), month: String(month) },
      prevFilter: { reportType, year: String(py), month: String(pm) },
      prevYearFilter: { reportType, year: String(lastYear), month: String(month) },
      prevFromDate: `${py}-${pad(pm)}-01`,
      prevToDate: `${py}-${pad(pm)}-${pad(lastDay(py, pm))}`,
      lastYear,
    };
  }
  if (reportType === 'quarter') {
    const sm = (quarter - 1) * 3 + 1;
    const pq = quarter === 1 ? 4 : quarter - 1;
    const py = quarter === 1 ? year - 1 : year;
    const psm = (pq - 1) * 3 + 1;
    return {
      reportType,
      startDate: `${year}-${pad(sm)}-01`,
      endDate: `${year}-${pad(sm + 2)}-${pad(lastDay(year, sm + 2))}`,
      filter: { reportType, year: String(year), quarter: String(quarter) },
      prevFilter: { reportType, year: String(py), quarter: String(pq) },
      prevYearFilter: { reportType, year: String(lastYear), quarter: String(Math.ceil((sm + 2) / 3)) },
      prevFromDate: `${py}-${pad(psm)}-01`,
      prevToDate: `${py}-${pad(psm + 2)}-${pad(lastDay(py, psm + 2))}`,
      lastYear,
    };
  }
  return {
    reportType,
    startDate: `${year}-01-01`,
    endDate: `${year}-12-31`,
    filter: { reportType, year: String(year) },
    prevFilter: { reportType, year: String(lastYear) },
    prevYearFilter: { reportType, year: String(lastYear) },
    prevFromDate: `${lastYear}-01-01`,
    prevToDate: `${lastYear}-12-31`,
    lastYear,
  };
}

const s = (d: Decimal | null | undefined) => (d ? d.toFixed() : null);
const raw = (v: unknown) => (v === null || v === undefined || v === '' ? null : String(v));

/** F2 – Báo cáo hoạt động đầu tư (UBCK) = getReportPortfolioAndOther / getData */
@Injectable()
export class TcifInvestmentActivitiesReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcif.investment-activities',
    code: 'F2',
    fund: 'TCIF',
    title: 'TCIF – Báo cáo hoạt động đầu tư',
    description:
      'Port getReportPortfolioAndOther: kỳ đã chốt → trả bản lưu (tcam_tcif_investment_activities, chỉ đọc); chưa chốt → getData: CĐTS D1–D29 (CanDoiTaiKhoan), KQHĐ D1–D33 (SoNhatKyChung kỳ + lũy kế), danh mục (TongHopKho × giá đóng cửa ngày làm việc cuối kỳ), tài sản khác, chỉ tiêu khác I/II.',
    legacyRoutes: ['GET /cfo/reports/investment-activities'],
    params: [
      { key: 'reportType', label: 'Loại kỳ (month|quarter|year)', type: 'text', required: true },
      { key: 'year', label: 'Năm', type: 'text', required: true },
      { key: 'month', label: 'Tháng', type: 'text' },
      { key: 'quarter', label: 'Quý', type: 'text' },
    ],
    exports: ['xlsx'],
    sources: ['MISA', 'FINSUPPORT'],
  };
  constructor(
    @Inject(MISA_READ_PORT) private readonly misa: MisaReadPort,
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
    private readonly wd: WorkingDays,
  ) {}

  async run(params: ReportParams, _ctx: ReportContext): Promise<ReportResult> {
    const rt = String(params.reportType ?? '');
    if (rt !== 'month' && rt !== 'quarter' && rt !== 'year')
      throw new ReportParamError('reportType phải là month|quarter|year');
    const year = parseIntParam(params.year, 0, 2000, 2100);
    const month = parseIntParam(params.month, 0, 1, 12);
    const quarter = parseIntParam(params.quarter, 0, 1, 4);
    if (!year) throw new ReportParamError('Thiếu năm hợp lệ');
    if (rt === 'month' && !month) throw new ReportParamError("Missing 'month' for monthly report");
    if (rt === 'quarter' && !quarter) throw new ReportParamError("Missing 'quarter' for quarterly report");
    const p = tcifPeriod(rt, year, month, quarter);
    const echo = {
      reportType: rt,
      year: String(year),
      month: month ? String(month) : '',
      quarter: quarter ? String(quarter) : '',
    };

    const stored = await this.fs.findTcifInvestmentActivity(p.filter);
    if (stored) return this.fromStored(echo, stored);

    const startYear = `${p.startDate.slice(0, 4)}-01-01`;
    const [canDoi, nhatKy, inventory, prevReport, samePeriodLastYear, accNhatKy, prevCanDoi, endLastYear] =
      await Promise.all([
        this.misa.runReport('CanDoiTaiKhoan', { fromDate: p.startDate, toDate: p.endDate }),
        this.misa.runReport('SoNhatKyChung', { fromDate: p.startDate, toDate: p.endDate }),
        this.misa.runReport('TongHopKho', { fromDate: p.startDate, toDate: p.endDate }),
        this.fs.findTcifInvestmentActivity(p.prevFilter),
        this.fs.findTcifInvestmentActivity(p.prevYearFilter),
        this.misa.runReport('SoNhatKyChung', { fromDate: startYear, toDate: p.endDate }),
        this.misa.runReport('CanDoiTaiKhoan', { fromDate: p.prevFromDate, toDate: p.prevToDate }),
        this.fs.findTcifInvestmentActivity({ year: String(p.lastYear), month: '12' }),
      ]);
    const priceDate = await this.wd.recentOnOrBefore(BusinessDate.parse(p.endDate));
    const symbols = inventory.map((r) => String(r.InventoryItemCode ?? '')).filter(Boolean);
    const priceRows = symbols.length ? await this.fs.listClosePrices(priceDate.toDateInt(), symbols) : [];
    const prices = new Map<string, Decimal>();
    for (const r of priceRows) {
      const v = r.hasClose === false ? r.open : r.close;
      if (v !== null && v !== undefined) prices.set(r.ticker, new Decimal(v));
    }
    const warnings: string[] = [];
    if (symbols.length && !priceRows.length)
      warnings.push(
        `Không có giá tcsc_stock_trading_data ngày ${priceDate.iso}; finsupport đọc Redis fin_PRICELIST – fundcore không dùng Redis, giá để trống`,
      );
    const r = investmentActivities({
      reportType: rt,
      canDoi,
      prevCanDoi,
      nhatKy,
      accNhatKy,
      inventory,
      prices,
      prevReport: prevReport as StoredActivity | null,
      samePeriodLastYear: samePeriodLastYear as StoredActivity | null,
      endLastYear: endLastYear as StoredActivity | null,
    });
    if (r.missingPrices.length) warnings.push(`Thiếu giá: ${r.missingPrices.join(', ')} (tính giá trị 0)`);
    return this.render({ ...echo, source: 'computed', priceDate: priceDate.iso }, r, warnings);
  }

  private fromStored(
    echo: Record<string, string>,
    d: NonNullable<Awaited<ReturnType<FinsupportReadPort['findTcifInvestmentActivity']>>>,
  ): ReportResult {
    const tsk = d.taiSanKhac ?? {};
    return result(this.definition, { ...echo, source: 'stored' }, [
      {
        key: 'cdts',
        title: 'Báo cáo tài sản (đã chốt)',
        columns: cdtsCols,
        rows: CDTS_LINES.map((l) => {
          const v = (d.cdts?.[l.key] ?? {}) as Record<string, unknown>;
          return {
            key: l.key,
            tt: l.tt ?? '',
            name: l.name,
            value: raw(v.value),
            prevValue: raw(v.prevValue),
            changePct: raw(v.changePct),
          };
        }),
      },
      {
        key: 'kqhd',
        title: 'Kết quả hoạt động (đã chốt)',
        columns: kqhdCols,
        rows: KQHD_LINES.map((l) => {
          const v = (d.kqhd?.[l.key] ?? {}) as Record<string, unknown>;
          return {
            key: l.key,
            tt: l.tt ?? '',
            name: l.name,
            value: raw(v.value),
            prevValue: raw(v.prevValue),
            accValue: raw(v.accValue),
          };
        }),
      },
      {
        key: 'portfolio',
        title: 'Danh mục (đã chốt)',
        columns: portCols,
        rows: (d.portfolios ?? []).map((x) => ({
          symbol: String(x.symbol ?? ''),
          company: String(x.company ?? ''),
          qty: raw(x.qty),
          marketPrice: raw(x.marketPrice),
          marketValue: raw(x.marketValue),
          rate: raw(x.rate),
        })),
      },
      {
        key: 'taiSanKhac',
        title: 'Tài sản khác (đã chốt)',
        columns: tskCols,
        rows: [
          ...TSK_KEYS.map(([k, name]) => ({ key: k, name, value: raw(tsk[k]?.value), rate: raw(tsk[k]?.rate) })),
          { key: 'totalIII', name: 'Tổng', value: raw(d.totalIII), rate: '1' },
        ],
      },
      {
        key: 'other',
        title: 'Chỉ tiêu khác (đã chốt)',
        columns: otherCols,
        rows: OTHER_LINES.map((l) => ({
          key: l.key,
          no: l.no,
          t: l.t,
          now: raw(d.other?.[l.key]?.now),
          prev: raw(d.other?.[l.key]?.prev),
        })),
      },
    ]);
  }

  private render(echo: Record<string, string>, r: InvestmentActivitiesResult, warnings: string[]): ReportResult {
    const byKey = <T extends { key: string }>(xs: readonly T[]) => new Map(xs.map((x) => [x.key, x]));
    const c = byKey(r.cdts);
    const k = byKey(r.kqhd);
    const o = byKey(r.other);
    return result(
      this.definition,
      echo,
      [
        {
          key: 'cdts',
          title: 'Báo cáo tài sản',
          columns: cdtsCols,
          rows: CDTS_LINES.map((l) => {
            const v = c.get(l.key);
            if (l.header)
              return {
                key: l.key,
                tt: l.tt ?? '',
                name: l.name,
                value: 'Kỳ báo cáo',
                prevValue: 'Kỳ trước',
                changePct: '% cùng kỳ năm trước',
              };
            return {
              key: l.key,
              tt: l.tt ?? '',
              name: l.name,
              value: s(v?.value),
              prevValue: s(v?.prevValue),
              changePct: s(v?.changePct),
            };
          }),
        },
        {
          key: 'kqhd',
          title: 'Kết quả hoạt động',
          columns: kqhdCols,
          rows: KQHD_LINES.map((l) => {
            const v = k.get(l.key);
            return {
              key: l.key,
              tt: l.tt ?? '',
              name: l.name,
              value: s(v?.value),
              prevValue: s(v?.prevValue),
              accValue: s(v?.accValue),
            };
          }),
        },
        {
          key: 'portfolio',
          title: 'Danh mục đầu tư',
          columns: portCols,
          rows: r.portfolios.map((x) => ({
            symbol: x.symbol,
            company: x.company,
            qty: x.qty.toFixed(),
            marketPrice: s(x.marketPrice),
            marketValue: x.marketValue.toFixed(),
            rate: x.rate.toFixed(),
          })),
        },
        {
          key: 'taiSanKhac',
          title: 'Tài sản khác',
          columns: tskCols,
          rows: [
            ...TSK_KEYS.map(([key, name]) => ({
              key,
              name,
              value: r.taiSanKhac[key].value.toFixed(),
              rate: r.taiSanKhac[key].rate.toFixed(),
            })),
            { key: 'totalIII', name: 'Tổng', value: r.totalIII.toFixed(), rate: '1' },
          ],
        },
        {
          key: 'other',
          title: 'Chỉ tiêu khác',
          columns: otherCols,
          rows: OTHER_LINES.map((l) => ({
            key: l.key,
            no: l.no,
            t: l.t,
            now: s(o.get(l.key)?.now),
            prev: s(o.get(l.key)?.prev),
          })),
        },
      ],
      { warnings, notes: ['Chốt sổ (confirm) ghi vào finsupport – không port; fundcore chỉ đọc bản đã chốt'] },
    );
  }
}

const TSK_KEYS: readonly ['thuCoTuc' | 'thuLaiTienGui' | 'thuTienBanCK' | 'tienTuongDuong', string][] = [
  ['thuCoTuc', 'Phải thu cổ tức'],
  ['thuLaiTienGui', 'Phải thu lãi tiền gửi'],
  ['thuTienBanCK', 'Phải thu tiền bán chứng khoán'],
  ['tienTuongDuong', 'Tiền và tương đương tiền'],
];
const cdtsCols = [
  col('key', 'Mã'),
  col('tt', 'TT'),
  col('name', 'Chỉ tiêu'),
  col('value', 'Kỳ báo cáo', 'decimal', 0),
  col('prevValue', 'Kỳ trước', 'decimal', 0),
  col('changePct', '% cùng kỳ năm trước', 'decimal', 2),
];
const kqhdCols = [
  col('key', 'Mã'),
  col('tt', 'TT'),
  col('name', 'Chỉ tiêu'),
  col('value', 'Kỳ báo cáo', 'decimal', 0),
  col('prevValue', 'Kỳ trước', 'decimal', 0),
  col('accValue', 'Lũy kế từ đầu năm', 'decimal', 0),
];
const portCols = [
  col('symbol', 'Mã'),
  col('company', 'Tên'),
  col('qty', 'Số lượng', 'decimal', 0),
  col('marketPrice', 'Giá TT', 'decimal', 0),
  col('marketValue', 'Giá trị TT', 'decimal', 0),
  col('rate', 'Tỷ lệ/Tổng TS', 'decimal', 4),
];
const tskCols = [
  col('key', 'Mã'),
  col('name', 'Khoản'),
  col('value', 'Giá trị', 'decimal', 0),
  col('rate', 'Tỷ lệ', 'decimal', 4),
];
const otherCols = [
  col('key', 'Mã'),
  col('no', 'STT'),
  col('t', 'Chỉ tiêu'),
  col('now', 'Kỳ báo cáo', 'decimal', 4),
  col('prev', 'Kỳ trước', 'decimal', 4),
];
