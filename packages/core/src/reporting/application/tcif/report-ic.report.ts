import { Inject, Injectable } from '@nestjs/common';
import { MISA_READ_PORT, type MisaReadPort } from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult, ReportRow } from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import { BCKQKD_IMAGES, bckqkdChartPages } from '../../domain/tcif/bckqkd-charts';
import { type BckqkdInput, bckqkdTags, reportQuarter } from '../../domain/tcif/bckqkd-docx';
import { DOCX_CONTENT_TYPE, renderDocx } from '../../infra/export/docx';
import { htmlsToPng } from '../../infra/export/png';
import { TEMPLATES } from '../../infra/export/templates';
import type { ExportedFile, ReportContext, ReportHandler } from '../report-handler';
import { col, parseIntParam, result } from '../report-kit';
import { TcifPortfolioByMonthReport } from '../shared/portfolio-by-month.report';
import { TcifAssetScopeReport, TcifAssetStructureReport } from './asset.reports';
import { TcifKqhdkdReport, TcifRoaRoaeReport } from './extra.reports';
import { TcifPerformanceLuyKeReport, TcifPerformanceReport } from './performance.report';
import { TcifIncomeStatementSpotlightReport, TcifSpotlightReport } from './spotlight.report';

const pad = (n: number) => String(n).padStart(2, '0');
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const tableRows = (r: ReportResult, key: string): readonly ReportRow[] =>
  r.tables.find((t) => t.key === key)?.rows ?? [];

interface Collected {
  readonly input: BckqkdInput;
  readonly charts: Parameters<typeof bckqkdChartPages>[0];
}

/**
 * F7 – BC KQKD TCIF gửi IC (exportBCKQKDTCIFSendIC): số liệu chữ + 12 hình biểu đồ → Word. Không gửi email.
 * run() trả bảng "tags" (các giá trị điền vào Word); export docx điền template + hình dựng lại bằng SVG.
 */
@Injectable()
export class TcifReportIcReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcif.report-ic',
    code: 'F7',
    fund: 'TCIF',
    title: 'TCIF – BC KQKD gửi IC',
    description:
      'Port exportBCKQKDTCIFSendIC (không email): gom F2/F3/F4/F5/F6/F8 + sổ nhật ký Misa, xuất Word theo template (12 hình dựng lại bằng SVG từ cùng số liệu).',
    legacyRoutes: ['GET /cfo/tcif/report-ic', 'POST /cfo/tcif/export-bckqkd-send-ic'],
    params: [
      { key: 'month', label: 'Tháng', type: 'text', required: true },
      { key: 'year', label: 'Năm', type: 'text', required: true },
    ],
    exports: ['docx', 'xlsx'],
    sources: ['MISA', 'FINSUPPORT'],
  };
  private readonly cache = new WeakMap<ReportResult, Collected>();

  constructor(
    @Inject(MISA_READ_PORT) private readonly misa: MisaReadPort,
    private readonly kqhdkd: TcifKqhdkdReport,
    private readonly roa: TcifRoaRoaeReport,
    private readonly spotlight: TcifSpotlightReport,
    private readonly income: TcifIncomeStatementSpotlightReport,
    private readonly performance: TcifPerformanceReport,
    private readonly luyKe: TcifPerformanceLuyKeReport,
    private readonly assets: TcifAssetStructureReport,
    private readonly scope: TcifAssetScopeReport,
    private readonly portfolio: TcifPortfolioByMonthReport,
  ) {}

  private async collect(month: number, year: number, ctx: ReportContext): Promise<Collected & { warnings: string[] }> {
    const iso = `${year}-${pad(month)}-${pad(lastDay(year, month))}`;
    const months = Array.from({ length: month }, (_, k) => k + 1).join(',');
    const q = reportQuarter(year, month);
    const y = String(year);
    const m = String(month);
    const [spotlight, income, kqkd, kqkdPrev, perf, luyke, assets, scope, portfolio, roa, canDoi, canDoiYtd, nhatKy] =
      await Promise.all([
        this.spotlight.run({ y, m }, ctx),
        this.income.run({ y, m }, ctx),
        this.kqhdkd.run({ months, year: y }, ctx),
        this.kqhdkd.run({ months, year: String(year - 1) }, ctx),
        this.performance.run({ year: y, month: m }, ctx),
        this.luyKe.run({ year: y, month: m }, ctx),
        this.assets.run({ years: y }, ctx),
        this.scope.run({ year: String(q.year), quarter: String(q.quarter) }, ctx),
        this.portfolio.run({ year: y, month: m }, ctx),
        this.roa.run({ year: String(q.year), quarter: String(q.quarter) }, ctx),
        this.misa.runReport('CanDoiTaiKhoan', { fromDate: iso, toDate: iso }),
        this.misa.runReport('CanDoiTaiKhoan', { fromDate: `${year}-01-01`, toDate: iso }),
        this.misa.runReport('SoNhatKyChung', { fromDate: `${year}-01-01`, toDate: iso }),
      ]);
    const input: BckqkdInput = {
      year,
      month,
      spotlight: tableRows(spotlight, 'spotlight'),
      income: tableRows(income, 'spotlight'),
      kqkdByMonth: tableRows(kqkd, 'dataByMonth'),
      canDoi: canDoi as unknown as BckqkdInput['canDoi'],
      canDoiYtd: canDoiYtd as unknown as BckqkdInput['canDoiYtd'],
      nhatKy: nhatKy as unknown as BckqkdInput['nhatKy'],
    };
    const charts = {
      year,
      month,
      lastDate: `${pad(lastDay(year, month))}/${pad(month)}/${year}`,
      kqkdByMonth: input.kqkdByMonth,
      kqkdPrevByMonth: tableRows(kqkdPrev, 'dataByMonth'),
      performance: tableRows(perf, 'performance'),
      performanceLuyKe: tableRows(luyke, 'luyke'),
      assetMonthly: tableRows(assets, 'dataTaiSan'),
      assetScope: tableRows(scope, 'assetScope'),
      portfolio: tableRows(portfolio, 'portfolio'),
      spotlight: input.spotlight,
      income: input.income,
      roa: tableRows(roa, 'roa'),
    };
    const warnings = [spotlight, income, kqkd, perf, luyke, assets, scope, portfolio, roa].flatMap((r) => [
      ...r.warnings,
    ]);
    return { input, charts, warnings };
  }

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const month = parseIntParam(params.month, 0, 1, 12);
    const year = parseIntParam(params.year, 0, 2000, 2100);
    if (!month || !year) throw new ReportParamError('Thiếu tháng/năm');
    const c = await this.collect(month, year, ctx);
    const tags = bckqkdTags(c.input);
    const flat: ReportRow[] = [];
    const walk = (prefix: string, v: unknown) => {
      if (Array.isArray(v)) {
        for (const [i, x] of v.entries()) walk(`${prefix}[${i}]`, x);
      } else if (v && typeof v === 'object')
        for (const [k, x] of Object.entries(v)) walk(prefix ? `${prefix}.${k}` : k, x);
      else flat.push({ tag: prefix, value: String(v ?? '') });
    };
    walk('', tags);
    const r = result(
      this.definition,
      { month: String(month), year: String(year) },
      [
        {
          key: 'tags',
          title: `Giá trị điền Word BCKQKD TCIF ${month}/${year}`,
          columns: [col('tag', 'Tag'), col('value', 'Giá trị')],
          rows: flat,
        },
      ],
      {
        warnings: c.warnings,
        notes: [
          'Hình trong Word dựng lại bằng SVG từ cùng số liệu (finsupport chụp màn hình dashboard Chart.js) – kiểu dáng đơn giản hơn',
          'textQuarter dùng quý đã kết thúc gần nhất đúng năm (tháng 1–2 → Q4 năm trước); finsupport ghép quý đó với năm hiện tại',
          'Tiêu điểm LNTT: kế hoạch (FinController.getTarget_TCIF) chưa port → hình tổng quan không có % kế hoạch',
        ],
      },
    );
    this.cache.set(r, { input: c.input, charts: c.charts });
    return r;
  }

  async exportDocx(r: ReportResult, ctx: ReportContext, opts: { browserPath?: string }): Promise<ExportedFile> {
    const month = Number(r.params.month);
    const year = Number(r.params.year);
    const c = this.cache.get(r) ?? (await this.collect(month, year, ctx));
    const tags = bckqkdTags(c.input);
    const pages = bckqkdChartPages(c.charts);
    const pngs = await htmlsToPng(
      pages.map((html, i) => ({ html, width: BCKQKD_IMAGES[i]?.w ?? 800, height: BCKQKD_IMAGES[i]?.h ?? 600 })),
      opts.browserPath,
    );
    const images: Record<string, Buffer> = {};
    BCKQKD_IMAGES.forEach((im, i) => {
      const png = pngs[i];
      if (png) images[im.file] = png;
    });
    const body = renderDocx(TEMPLATES.tcifBckqkd, tags, images, { expressions: true });
    return { filename: `TCIF_BCKQKD - T${pad(month)}.${year}.docx`, contentType: DOCX_CONTENT_TYPE, body };
  }
}
