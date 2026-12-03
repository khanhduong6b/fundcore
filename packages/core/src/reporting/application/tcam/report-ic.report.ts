import { Decimal } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { FINSUPPORT_READ_PORT, type FinsupportReadPort } from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult, ReportRow } from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import { fundNavGrowth, tcgfTaiSanRongSeries, tcgfVsIndexMonthly } from '../../domain/tcam/report-ic';
import { TCAM_IC_SETTING_MODEL, type TcamIcReportSettingDoc } from '../../infra/schemas/tcam-ic-report-setting.schema';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseIntParam, result } from '../report-kit';
import { TcgfMonthlyReport } from '../tcgf/monthly.report';
import { TcifD27SeriesReport } from '../tcif/asset.reports';
import { TcifPerformanceLuyKeReport } from '../tcif/performance.report';

const ddmmyyyy = (y: number, m0: number, d: number) => {
  const dt = new Date(Date.UTC(y, m0, d));
  return `${String(dt.getUTCDate()).padStart(2, '0')}/${String(dt.getUTCMonth() + 1).padStart(2, '0')}/${dt.getUTCFullYear()}`;
};
const dec = (v: unknown) => {
  const s = v === null || v === undefined || v === '' ? '0' : String(v);
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : new Decimal(0);
};
const tableRows = (r: ReportResult, key: string) => r.tables.find((t) => t.key === key)?.rows ?? [];

/**
 * C4 – BC KQKD gửi IC (exportBCKQKDSendIC / renderChartBCKQKDSendIC), phần dữ liệu.
 * Phần 1: thông tin kỳ, NAV quỹ TCIF/TCGF so với NAV gốc, hiệu quả TCIF/TCGF so với VN-Index.
 * Các khối KQHĐKD/cơ cấu TS-NV/doanh thu/chi phí/ROAE-ROAA/danh mục/AUM/tiêu điểm: phần tiếp theo. Word/PDF/email ngoài phạm vi dữ liệu.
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
    sources: ['FINSUPPORT', 'MISA'],
  };
  constructor(
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
    @InjectModel(TCAM_IC_SETTING_MODEL) private readonly settings: Model<TcamIcReportSettingDoc>,
    private readonly tcifD27: TcifD27SeriesReport,
    private readonly tcifLuyKe: TcifPerformanceLuyKeReport,
    private readonly tcgfMonthly: TcgfMonthlyReport,
  ) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const month = parseIntParam(params.month, 0, 0, 99);
    const year = parseIntParam(params.year, 0, 0, 9999);
    if (!month || !year || month < 1 || month > 12) throw new ReportParamError('Thang hoac nam khong hop le');
    const conf = await this.settings.findOne({ key: 'default' }).lean();
    if (!conf) throw new ReportParamError('Thiếu cấu hình tcam_ic_report_settings (chạy migration)');
    const p = { year: String(year), month: String(month) };
    const [d27, luyke, monthly, tsr] = await Promise.all([
      this.tcifD27.run(p, ctx),
      this.tcifLuyKe.run(p, ctx),
      this.tcgfMonthly.run(p, ctx),
      this.fs.listTcgfTaiSanRong(year, month),
    ]);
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
      ],
      {
        notes: [
          'NAV gốc lấy từ cấu hình tcam_ic_report_settings',
          'Phần tiếp: KQHĐKD, cơ cấu TS/NV, doanh thu/chi phí, ROAE/ROAA, danh mục CK, AUM, tiêu điểm; Word/PDF (template) & email ngoài phạm vi',
        ],
        warnings: [...warnings, ...d27.warnings, ...luyke.warnings, ...monthly.warnings],
      },
    );
  }
}
