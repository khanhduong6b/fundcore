import { BusinessDate, Decimal } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { FINSUPPORT_READ_PORT, type FinsupportReadPort } from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult, ReportRow } from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import {
  BS_ASSET_ITEMS,
  BS_ASSET_SCOPE_ITEMS,
  BS_CAPITAL_ITEMS,
  roaeRoaa,
  type StackChart,
  stackByQuarter,
  stackByYear,
} from '../../domain/tcam/balance-sheet-1125';
import { fundNavGrowth, tcgfTaiSanRongSeries, tcgfVsIndexMonthly } from '../../domain/tcam/report-ic';
import {
  aumByMonth,
  bookVsFair,
  doanhThuKdCompare,
  navsMaxMonth,
  portfolioDonut,
  tcamVsVnindex,
  twrMonths,
} from '../../domain/tcam/report-ic-charts';
import {
  COCAU_CHI_PHI_CATEGORIES,
  coCauChiPhi,
  expenseBreakdown,
  kqhdkdTable,
  revenueBreakdown,
} from '../../domain/tcam/report-ic-kqhdkd';
import {
  financialSpotlight,
  incomeMonthsForYear,
  kqkdSpotlight,
  type SpotlightMetrics,
  spotlightMetrics,
} from '../../domain/tcam/report-ic-spotlight';
import { TCAM_IC_SETTING_MODEL, type TcamIcReportSettingDoc } from '../../infra/schemas/tcam-ic-report-setting.schema';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseIntParam, result } from '../report-kit';
import { TcamPortfolioByMonthReport } from '../shared/portfolio-by-month.report';
import { TcgfMonthlyReport } from '../tcgf/monthly.report';
import { TcifD27SeriesReport } from '../tcif/asset.reports';
import { TcifPerformanceLuyKeReport } from '../tcif/performance.report';
import { TcamKqhdkdBalanceReport } from './balance-sheet-1125.report';
import { TcamKqhdkdReport } from './kqhdkd.report';

const ddmmyyyy = (y: number, m0: number, d: number) => {
  const dt = new Date(Date.UTC(y, m0, d));
  return `${String(dt.getUTCDate()).padStart(2, '0')}/${String(dt.getUTCMonth() + 1).padStart(2, '0')}/${dt.getUTCFullYear()}`;
};
const dec = (v: unknown) => {
  const s = v === null || v === undefined || v === '' ? '0' : String(v);
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : new Decimal(0);
};
/** biểu đồ cột chồng → bảng: mỗi nhãn (quý/năm) một dòng, mỗi ItemNo một cột */
const stackTable = (key: string, title: string, firstCol: string, c: StackChart) => ({
  key,
  title,
  columns: [col('label', firstCol), ...c.datasets.map((d) => col(`i${d.itemNo}`, d.label, 'decimal', 0))],
  rows: c.labels.map((label, i) => ({
    label,
    ...Object.fromEntries(c.datasets.map((d) => [`i${d.itemNo}`, (d.data[i] as Decimal).toFixed()])),
  })),
});
const tableRows = (r: ReportResult, key: string) => r.tables.find((t) => t.key === key)?.rows ?? [];

/**
 * C4 – BC KQKD gửi IC (exportBCKQKDSendIC / renderChartBCKQKDSendIC), phần dữ liệu.
 * Phần 1: thông tin kỳ, NAV quỹ TCIF/TCGF so với NAV gốc, hiệu quả TCIF/TCGF so với VN-Index.
 * Phần 2: tab KQHĐKD (bảng tháng, KPI vs kế hoạch, cơ cấu doanh thu/chi phí, chi phí theo tháng).
 * Phần 3: ROAE/ROAA 4 quý (CĐKT 1125 + KQHĐKD năm nay và năm trước).
 * Phần 4: quy mô TS/VCSH theo quý, cơ cấu TS / NV theo năm (CĐKT 1125 đến tháng).
 * Các khối TS-NV/doanh thu/chi phí/ROAE-ROAA/danh mục/AUM/tiêu điểm: phần tiếp theo. Word/PDF/email ngoài phạm vi dữ liệu.
 */
@Injectable()
export class TcamReportIcReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.report-ic',
    code: 'C4',
    fund: 'TCAM',
    title: 'TCAM – BC KQKD gửi IC',
    description:
      'Port renderChartBCKQKDSendIC (dữ liệu, phần 1): kỳ báo cáo, NAV TCIF (D27) / TCGF (tài sản ròng) so với NAV gốc, hiệu quả lũy kế TCIF và TCGF so với VN-Index.',
    legacyRoutes: ['POST /cfo/tcam/report-ic/export', 'GET /cfo/tcam/report-ic/view'],
    params: [
      { key: 'month', label: 'Tháng', type: 'int', required: true },
      { key: 'year', label: 'Năm', type: 'int', required: true },
    ],
    exports: ['xlsx'],
    sources: ['FINSUPPORT', 'MISA', 'BRAVO'],
  };
  constructor(
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
    @InjectModel(TCAM_IC_SETTING_MODEL) private readonly settings: Model<TcamIcReportSettingDoc>,
    private readonly tcifD27: TcifD27SeriesReport,
    private readonly tcifLuyKe: TcifPerformanceLuyKeReport,
    private readonly tcgfMonthly: TcgfMonthlyReport,
    private readonly kqhdkd: TcamKqhdkdReport,
    private readonly balance1125: TcamKqhdkdBalanceReport,
    private readonly portfolio: TcamPortfolioByMonthReport,
  ) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const month = parseIntParam(params.month, 0, 0, 99);
    const year = parseIntParam(params.year, 0, 0, 9999);
    if (!month || !year || month < 1 || month > 12) throw new ReportParamError('Thang hoac nam khong hop le');
    const conf = await this.settings.findOne({ key: 'default' }).lean();
    if (!conf) throw new ReportParamError('Thiếu cấu hình tcam_ic_report_settings (chạy migration)');
    const p = { year: String(year), month: String(month) };
    const [d27, luyke, monthly, tsr, kq, kqPrev, bs, bsToMonth] = await Promise.all([
      this.tcifD27.run(p, ctx),
      this.tcifLuyKe.run(p, ctx),
      this.tcgfMonthly.run(p, ctx),
      this.fs.listTcgfTaiSanRong(year, month),
      this.kqhdkd.compute(
        year,
        Array.from({ length: month }, (_, i) => i + 1),
      ),
      this.kqhdkd.compute(
        year - 1,
        Array.from({ length: 12 }, (_, i) => i + 1),
      ),
      this.balance1125.compute([year, year - 1, year - 2], ctx.clock.today.iso),
      this.balance1125.compute([year, year - 1, year - 2], ctx.clock.today.iso, month),
    ]);
    const p5 = await this.part5(year, month, ctx, kq, conf.aumExcludeClientIds ?? []);
    const roa = roaeRoaa(year, month, kq.dataByMonth, kqPrev.dataByMonth, bs.dataAssetScope);
    const keHoach = {
      lnttNam: dec(conf.keHoachLnttNam),
      lnttQuy: dec(conf.keHoachLnttQuy),
      lnttThang: dec(conf.keHoachLnttThang),
    };
    const tab = kqhdkdTable(kq.dataByMonth, keHoach);
    const f = (x: { toFixed(): string }) => x.toFixed();
    const warnings: string[] = [];
    const tcifRow = tableRows(d27, 'd27').find((r) => r.year === String(year) && r.month === String(month));
    const tcgfRow = tcgfTaiSanRongSeries(tsr, year, month).find((r) => r.month === month);
    if (!tcifRow) warnings.push('Không có D27 TCIF của tháng');
    const navTcif = fundNavGrowth(tcifRow?.d27, dec(conf.originNavTCIF));
    const navTcgf = fundNavGrowth(tcgfRow?.taiSanRongCuaQuy.toFixed(), dec(conf.originNavTCGF));
    const info: ReportRow[] = [
      { key: 'month', value: String(month).padStart(2, '0') },
      { key: 'year', value: String(year) },
      { key: 'prevYear', value: String(year - 1) },
      { key: 'lastDateOfMonthStr', value: ddmmyyyy(year, month, 0) },
      { key: 'lastDateOfPreMonthStr', value: ddmmyyyy(year, month - 1, 0) },
      { key: 'nearestQuarter', value: String(roa.nearest.quarter).padStart(2, '0') },
      { key: 'nearestQuarterText', value: ['I', 'II', 'III', 'IV'][roa.nearest.quarter - 1] ?? '' },
      { key: 'nearestYear', value: String(roa.nearest.year) },
    ];
    const navRows: ReportRow[] = [
      {
        fund: 'TCIF',
        nav: navTcif.nav.toFixed(),
        originNav: conf.originNavTCIF,
        growthPercent: navTcif.growthPercent.toFixed(),
        trend: navTcif.trend,
      },
      {
        fund: 'TCGF',
        nav: navTcgf.nav.toFixed(),
        originNav: conf.originNavTCGF,
        growthPercent: navTcgf.growthPercent.toFixed(),
        trend: navTcgf.trend,
      },
    ];
    const tcifPerf: ReportRow[] = tableRows(luyke, 'luyke').map((r) => ({
      label: `T${r.month} ${r.year}`,
      percentVNIndex: dec(r.percentVNIndex).times(100).toFixed(),
      percentDM: dec(r.percentDM).times(100).toFixed(),
    }));
    const pts = (key: string, field: string) =>
      tableRows(monthly, key).map((r) => ({ dateInt: Number(r.dateInt), value: dec(r[field]) }));
    const tcgfPerf: ReportRow[] = tcgfVsIndexMonthly(pts('navccq', 'unitNav'), pts('index', 'value')).map((r) => ({
      dateInt: String(r.dateInt),
      tcgfPct: r.tcgfPct.toFixed(),
      vnindexPct: r.vnindexPct.toFixed(),
    }));
    return result(
      this.definition,
      p,
      [
        { key: 'info', title: 'Kỳ báo cáo', columns: [col('key', 'Trường'), col('value', 'Giá trị')], rows: info },
        {
          key: 'navFunds',
          title: 'NAV quỹ so với NAV gốc (tỷ đồng)',
          columns: [
            col('fund', 'Quỹ'),
            col('nav', 'NAV', 'decimal', 2),
            col('originNav', 'NAV gốc', 'decimal', 2),
            col('growthPercent', '% thay đổi', 'decimal', 2),
            col('trend', 'Xu hướng'),
          ],
          rows: navRows,
        },
        {
          key: 'tcifPerformance',
          title: 'Biểu đồ 12a: Hiệu quả lũy kế TCIF vs VN-Index (%)',
          columns: [
            col('label', 'Tháng'),
            col('percentVNIndex', 'VNIndex lũy kế (%)', 'decimal', 2),
            col('percentDM', 'TCIF lũy kế (%)', 'decimal', 2),
          ],
          rows: tcifPerf,
        },
        {
          key: 'tcgfPerformance',
          title: 'Biểu đồ 12b: TCGF vs VN-Index theo tháng (%)',
          columns: [
            col('dateInt', 'Ngày'),
            col('vnindexPct', 'VNIndex (%)', 'decimal', 2),
            col('tcgfPct', 'TCGF (%)', 'decimal', 2),
          ],
          rows: tcgfPerf,
        },
        {
          key: 'kqhdkdMonthly',
          title: 'KQHĐKD theo tháng (đồng)',
          columns: [
            col('month', 'Tháng'),
            col('doanhThu', 'Doanh thu', 'decimal', 0),
            col('chiPhi', 'Chi phí', 'decimal', 0),
            col('lntt', 'LNTT', 'decimal', 0),
            col('luyKeQuy', 'Lũy kế quý', 'decimal', 0),
            col('luyKeNam', 'Lũy kế năm', 'decimal', 0),
            col('pctKeHoach', '% KH năm', 'decimal', 2),
          ],
          rows: [
            ...tab.rows.map((r) => ({
              month: String(r.month),
              doanhThu: f(r.doanhThu),
              chiPhi: f(r.chiPhi),
              lntt: f(r.lntt),
              luyKeQuy: f(r.luyKeQuy),
              luyKeNam: f(r.luyKeNam),
              pctKeHoach: f(r.pctKeHoach),
            })),
            {
              month: 'Tổng',
              doanhThu: f(tab.total.doanhThu),
              chiPhi: f(tab.total.chiPhi),
              lntt: f(tab.total.lntt),
              luyKeQuy: f(tab.total.luyKeQuy),
              luyKeNam: f(tab.total.luyKeNam),
              pctKeHoach: f(tab.total.pctKeHoach),
            },
          ],
        },
        {
          key: 'kqhdkdKpi',
          title: 'LNTT so với kế hoạch (tỷ đồng)',
          columns: [
            col('period', 'Kỳ'),
            col('lntt', 'LNTT', 'decimal', 2),
            col('keHoach', 'Kế hoạch', 'decimal', 2),
            col('variance', 'Chênh lệch', 'decimal', 2),
            col('variancePct', '% chênh lệch', 'decimal', 2),
          ],
          rows: [
            {
              period: 'Năm',
              lntt: f(tab.kpi.lnttNam),
              keHoach: f(keHoach.lnttNam),
              variance: f(tab.kpi.lnttNamVariance),
              variancePct: f(tab.kpi.lnttNamVariancePct),
            },
            {
              period: 'Quý',
              lntt: f(tab.kpi.lnttQuy),
              keHoach: f(keHoach.lnttQuy),
              variance: f(tab.kpi.lnttQuyVariance),
              variancePct: f(tab.kpi.lnttQuyVariancePct),
            },
            {
              period: 'Tháng',
              lntt: f(tab.kpi.lnttThang),
              keHoach: f(keHoach.lnttThang),
              variance: f(tab.kpi.lnttThangVariance),
              variancePct: f(tab.kpi.lnttThangVariancePct),
            },
          ],
        },
        {
          key: 'revenueBreakdown',
          title: 'Cơ cấu doanh thu lũy kế (tỷ đồng)',
          columns: [col('label', 'Nguồn'), col('value', 'Giá trị', 'decimal', 2)],
          rows: revenueBreakdown(kq.doanhThu).map((x) => ({ label: x.label, value: f(x.value) })),
        },
        {
          key: 'expenseBreakdown',
          title: 'Cơ cấu chi phí lũy kế (tỷ đồng)',
          columns: [col('label', 'Khoản mục'), col('value', 'Giá trị', 'decimal', 2)],
          rows: expenseBreakdown(kq.chiPhiList).map((x) => ({ label: x.label, value: f(x.value) })),
        },
        stackTable(
          'quyMoTsVcsh',
          'Quy mô tổng tài sản & VCSH 4 quý gần nhất (đồng)',
          'Quý',
          stackByQuarter(bsToMonth.dataAssetScope, BS_ASSET_SCOPE_ITEMS, year, month),
        ),
        stackTable(
          'coCauTaiSan',
          'Cơ cấu tài sản theo năm (đồng)',
          'Năm',
          stackByYear(bsToMonth.dataTaiSan, BS_ASSET_ITEMS),
        ),
        stackTable(
          'coCauNguonVon',
          'Cơ cấu nguồn vốn theo năm (đồng)',
          'Năm',
          stackByYear(bsToMonth.dataNguonVon, BS_CAPITAL_ITEMS),
        ),
        {
          key: 'roaeRoaa',
          title: 'ROAE & ROAA 4 quý gần nhất (%)',
          columns: [
            col('label', 'Quý'),
            col('profit', 'LNST quý', 'decimal', 0),
            col('avgEquity', 'VCSH bình quân', 'decimal', 0),
            col('avgAsset', 'Tổng TS bình quân', 'decimal', 0),
            col('roae', 'ROAE (%)', 'decimal', 2),
            col('roaa', 'ROAA (%)', 'decimal', 2),
          ],
          rows: roa.rows.map((r) => ({
            label: r.label,
            profit: f(r.profit),
            avgEquity: f(r.avgEquity),
            avgAsset: f(r.avgAsset),
            roae: f(r.roae),
            roaa: f(r.roaa),
          })),
        },
        {
          key: 'coCauChiPhi',
          title: `Chi phí theo tháng (${year}) (tỷ đồng)`,
          columns: [
            col('label', 'Tháng'),
            ...COCAU_CHI_PHI_CATEGORIES.map((c) => col(c.key, c.label, 'decimal', 2)),
            col('total', 'Tổng', 'decimal', 2),
          ],
          rows: coCauChiPhi(kq.dataByMonth).map((r) => ({
            label: r.label,
            ...Object.fromEntries(Object.entries(r.values).map(([k, v]) => [k, f(v)])),
            total: f(r.total),
          })),
        },
        ...p5.tables,
      ],
      {
        notes: [
          'NAV gốc lấy từ cấu hình tcam_ic_report_settings',
          'Phần 5: doanh thu KD so cùng kỳ, danh mục CK (donut theo ngày cuối tháng), GTHL/GTSS, danh mục vs VN-Index, cơ cấu doanh thu tháng, AUM, tiêu điểm KQKD và BCTC',
          'Word/PDF (template) & email: ngoài phạm vi',
        ],
        warnings: [
          ...(conf.keHoachLnttNam === undefined
            ? ['Thiếu kế hoạch LNTT trong tcam_ic_report_settings (chạy migration 000015)']
            : []),
          ...warnings,
          ...d27.warnings,
          ...luyke.warnings,
          ...monthly.warnings,
          ...p5.warnings,
        ],
      },
    );
  }

  /** Phần 5 (renderChartDoanhThuKD … renderChartTieuDiemBCTaiChinh) */
  private async part5(
    year: number,
    month: number,
    ctx: ReportContext,
    ytdCur: Awaited<ReturnType<TcamKqhdkdReport['compute']>>,
    aumExclude: readonly string[],
  ) {
    const f = (x: { toFixed(): string } | null) => (x === null ? null : x.toFixed());
    const today = ctx.clock.today;
    const warnings: string[] = [];
    const pad = (n: number) => String(n).padStart(2, '0');
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const lastDate = BusinessDate.parse(`${year}-${pad(month)}-${pad(lastDay)}`);
    const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
    const years3: [number, number, number] = [year - 2, year - 1, year];

    const [kqMonth, kqMonthPrev, kqYtdPrev, daily, twr, decPrev, bs4, ...incomes] = await Promise.all([
      this.kqhdkd.compute(year, [month]),
      this.kqhdkd.compute(year - 1, [month]),
      this.kqhdkd.compute(year - 1, upTo(month)),
      this.portfolio.computeDaily(lastDate),
      this.fs.listTwr('TCAM', year * 10000 + 101, lastDate.toDateInt()),
      this.portfolio.compute(year - 1, 12, today),
      this.balance1125.compute([year - 3, ...years3], today.iso, month),
      ...years3.map((y) => this.kqhdkd.compute(y, incomeMonthsForYear(y, today.iso))),
    ]);
    const byMonth = await Promise.all(
      upTo(month).map(async (m) => {
        const r = await this.portfolio.compute(year, m, today);
        return { month: m, summary: r.built.summary, vnindex: await this.portfolio.vnindexClose(r.dateEnd) };
      }),
    );
    const decVn = await this.portfolio.vnindexClose(decPrev.dateEnd);

    // AUM (getNavs): NAV báo cáo ngày gần nhất ≤ cuối mỗi tháng, bỏ client_id cấu hình
    const aumMonths = upTo(Math.min(month, navsMaxMonth(year, today.iso)));
    const navs = await Promise.all(
      aumMonths.map(async (m) => {
        const end = year * 10000 + m * 100 + new Date(Date.UTC(year, m, 0)).getUTCDate();
        const d = await this.fs.findLatestNavDateInt('navReport', 0, end, aumExclude);
        const data = d ? (await this.fs.listNavReportsByDate(d)).filter((x) => !aumExclude.includes(x.clientId)) : [];
        return { month: m, data };
      }),
    );
    if (!aumExclude.length)
      warnings.push('AUM: chưa cấu hình aumExcludeClientIds (finsupport loại 1 tài khoản khỏi AUM) – đang tính tất cả');

    const months = twrMonths(
      twr.map((t) => t.dateInt),
      year,
    );
    const vnMap = new Map(
      byMonth.map((r) => [r.month, { fair: r.summary.totalMarketValue, vnindex: r.vnindex ?? new Decimal(0) }]),
    );
    const vsIndex = tcamVsVnindex(months, vnMap, {
      fair: decPrev.built.summary.totalMarketValue,
      vnindex: decVn ?? new Decimal(0),
    });
    const donut = portfolioDonut(daily.rows);
    const income = new Map<number, SpotlightMetrics>(years3.map((y, i) => [y, spotlightMetrics(incomes[i])]));
    const bsRows = bs4.dataFinancialSpotlight.length
      ? bs4.dataFinancialSpotlight
      : [...bs4.dataTaiSan, ...bs4.dataNguonVon, ...bs4.dataAssetScope];
    const kqkd = kqkdSpotlight(
      spotlightMetrics(kqMonth),
      spotlightMetrics(kqMonthPrev),
      spotlightMetrics(ytdCur),
      spotlightMetrics(kqYtdPrev),
    );
    const fin = financialSpotlight(years3, bsRows, income);

    const tables = [
      {
        key: 'doanhThuKd',
        title: `Doanh thu mảng kinh doanh so với cùng kỳ – tháng ${month} (tỷ đồng)`,
        columns: [
          col('label', 'Mảng'),
          col('cur', `Tháng ${month}/${year}`, 'decimal', 2),
          col('prev', `Tháng ${month}/${year - 1}`, 'decimal', 2),
        ],
        rows: doanhThuKdCompare(kqMonth.doanhThu, kqMonthPrev.doanhThu).map((r) => ({
          label: r.label,
          cur: f(r.cur),
          prev: f(r.prev),
        })),
      },
      {
        key: 'danhMucCk',
        title: `Danh mục đầu tư chứng khoán ngày ${lastDate.iso} (tổng ${donut.totalBillion.toFixed(0)} tỷ)`,
        columns: [col('symbol', 'Mã'), col('marketValue', 'Giá trị thị trường', 'decimal', 0)],
        rows: donut.slices.map((x) => ({ symbol: x.symbol, marketValue: f(x.marketValue) })),
      },
      {
        key: 'gthlGtss',
        title: `GTHL so với GTSS của danh mục (${year}) (tỷ đồng)`,
        columns: [
          col('label', 'Tháng'),
          col('bookValue', 'GTSS', 'decimal', 2),
          col('fairValue', 'GTHL', 'decimal', 2),
        ],
        rows: bookVsFair(byMonth).map((r) => ({
          label: r.label,
          bookValue: f(r.bookValue),
          fairValue: f(r.fairValue),
        })),
      },
      {
        key: 'danhMucVsVnindex',
        title: 'Hiệu quả danh mục đầu tư so với VN-Index (% so với tháng trước)',
        columns: [
          col('label', 'Tháng'),
          col('tcam', 'TCAM (%)', 'decimal', 2),
          col('vnindex', 'VN-Index (%)', 'decimal', 2),
        ],
        rows: vsIndex.map((r) => ({ label: r.label, tcam: f(r.tcam), vnindex: f(r.vnindex) })),
      },
      {
        key: 'coCauDoanhThu',
        title: `Cơ cấu doanh thu (${pad(month)}/${year}) (tỷ đồng)`,
        columns: [col('label', 'Nguồn'), col('value', 'Giá trị', 'decimal', 2)],
        rows: revenueBreakdown(kqMonth.doanhThu).map((x) => ({ label: x.label, value: f(x.value) })),
      },
      {
        key: 'aum',
        title: `Cơ cấu tổng tài sản của khách hàng quản lý (${year}) (tỷ đồng)`,
        columns: [
          col('label', 'Tháng'),
          col('tc', 'Tổ chức', 'decimal', 2),
          col('cn', 'Cá nhân', 'decimal', 2),
          col('total', 'Tổng', 'decimal', 2),
        ],
        rows: aumByMonth(navs, month, year).map((r) => ({
          label: r.label,
          tc: f(r.tc),
          cn: f(r.cn),
          total: f(r.total),
        })),
      },
      {
        key: 'tieuDiemKqkd',
        title: 'Tiêu điểm báo cáo KQKD (tỷ đồng)',
        columns: [
          col('label', 'Chỉ tiêu'),
          col('monthCurrent', `T${pad(month)}.${year}`, 'decimal', 3),
          col('monthPrev', `T${pad(month)}.${year - 1}`, 'decimal', 3),
          col('monthChange', `So T${pad(month)}.${year - 1} (%)`, 'decimal', 1),
          col('yearCurrent', `Năm ${year}`, 'decimal', 3),
          col('yearPrev', `Năm ${year - 1}`, 'decimal', 3),
          col('yearChange', 'Thay đổi (%)', 'decimal', 1),
          col('rowType', 'Kiểu dòng'),
        ],
        rows: kqkd.map((r) => ({
          label: r.label,
          monthCurrent: f(r.monthCurrent),
          monthPrev: f(r.monthPrev),
          monthChange: f(r.monthChange),
          yearCurrent: f(r.yearCurrent),
          yearPrev: f(r.yearPrev),
          yearChange: f(r.yearChange),
          rowType: r.rowType,
        })),
      },
      {
        key: 'tieuDiemBctc',
        title: 'Tiêu điểm báo cáo tài chính (khoản mục: tỷ đồng; chỉ số: %; GTSS/CP: đồng)',
        columns: [
          col('index', 'STT'),
          col('label', 'Chỉ tiêu'),
          col('previousYear2', `FY ${years3[0]}`, 'decimal', 2),
          col('previousYear1', `FY ${years3[1]}`, 'decimal', 2),
          col('currentYear', `Năm ${years3[2]}`, 'decimal', 2),
          col('change', `So FY ${years3[1]} (%)`, 'decimal', 1),
          col('unit', 'Đơn vị'),
          col('rowType', 'Kiểu dòng'),
        ],
        rows: fin.map((r) => ({
          index: r.index,
          label: r.label,
          previousYear2: f(r.previousYear2),
          previousYear1: f(r.previousYear1),
          currentYear: f(r.currentYear),
          change: f(r.change),
          unit: r.unit,
          rowType: r.rowType,
        })),
      },
    ];
    return { tables, warnings };
  }
}
