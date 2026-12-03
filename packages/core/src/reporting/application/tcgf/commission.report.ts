import { BusinessDate, Decimal } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { FINSUPPORT_READ_PORT, type FinsupportReadPort } from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult, ReportRow } from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import {
  ctvCommission,
  ctvCommissionDetail,
  daysDiff,
  isWholeMonth,
  resolveCtvSettings,
} from '../../domain/tcgf/commission';
import {
  TCGF_CTV_DEFAULT_MODEL,
  type TcgfCtvDefaultSettingDoc,
} from '../../infra/schemas/tcgf-ctv-default-setting.schema';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseDate, result } from '../report-kit';
import { P_FROM, P_TO } from '../tcam/common';

const s = (v: unknown) => (v instanceof Decimal ? v.toString() : v === null || v === undefined ? '' : String(v));

const SUMMARY_COLS = [
  col('ctv', 'CTV'),
  col('sellFee', 'Phí bán', 'decimal', 0),
  col('mngtFee', 'Phí quản lý', 'decimal', 0),
  col('aum', 'AUM bình quân', 'decimal', 0),
  col('commissionRate', 'Tỷ lệ hoa hồng (%)', 'decimal', 2),
  col('totalFee', 'Tổng phí', 'decimal', 0),
  col('isPayable', 'Đủ ngưỡng chi'),
  col('commissionFee', 'Hoa hồng', 'decimal', 0),
  col('monthLyPayAmount', 'Chi trong tháng', 'decimal', 0),
  col('tax', 'Thuế TNCN', 'decimal', 0),
  col('earnAmount', 'Thực nhận', 'decimal', 0),
  col('commissionFeeLeft', 'Hoa hồng còn lại', 'decimal', 0),
];
const DETAIL_COLS = [
  col('InvestorAccount', 'Tài khoản NĐT'),
  col('ctv', 'CTV'),
  col('sellFee', 'Phí bán', 'decimal', 0),
  col('mngtFee', 'Phí quản lý', 'decimal', 0),
  col('aum', 'AUM bình quân', 'decimal', 0),
  col('navDays', 'Số ngày có NAV', 'decimal', 0),
];

/** G7 – Hoa hồng CTV TCGF (dataCommissionFee + /detail) */
@Injectable()
export class TcgfCommissionReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcgf.commission',
    code: 'G7',
    fund: 'TCGF',
    title: 'TCGF – Hoa hồng CTV',
    description:
      'Port getDataCommissionFeeByCtv / getDetailDataCommissionFeeByCtv: tháng trọn vẹn đã chốt → TcgfCtvFeeData; còn lại tính từ InvestorBalance + NĐT CCQ + phí bán, cấu hình TcgfCtvSetting (mặc định: seed fundcore).',
    legacyRoutes: ['GET /cfo/tcgf/dataCommissionFee', 'GET /cfo/tcgf/dataCommissionFee/detail'],
    params: [
      { ...P_FROM, required: true },
      { ...P_TO, required: true },
      {
        key: 'view',
        label: 'Kiểu xem',
        type: 'select',
        default: 'summary',
        options: [
          { value: 'summary', label: 'Theo CTV' },
          { value: 'detail', label: 'Chi tiết NĐT' },
        ],
      },
    ],
    exports: ['xlsx'],
    sources: ['FINSUPPORT'],
  };
  constructor(
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
    @InjectModel(TCGF_CTV_DEFAULT_MODEL) private readonly defaults: Model<TcgfCtvDefaultSettingDoc>,
  ) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const from = parseDate(params.fromDate, 'Từ ngày');
    const to = parseDate(params.toDate, 'Đến ngày', ctx.clock.today);
    const detail = String(params.view ?? 'summary') === 'detail';
    const echo = { fromDate: from.iso, toDate: to.iso, view: detail ? 'detail' : 'summary' };
    const cols = detail ? DETAIL_COLS : SUMMARY_COLS;
    const title = detail ? 'Chi tiết hoa hồng theo NĐT' : 'Hoa hồng theo CTV';

    if (isWholeMonth(from.iso, to.iso)) {
      const [y, m] = to.iso.split('-').map(Number);
      const stored = await this.fs.listTcgfCtvFeeData(y ?? 0, m ?? 0, detail);
      if (stored.length > 0) {
        const rows: ReportRow[] = stored.map((d) => {
          const r: Record<string, string> = {};
          for (const c of cols) r[c.key] = s(d[c.key]);
          if (detail) r.navDays = String(Array.isArray(d.navByDate) ? d.navByDate.length : 0);
          return r;
        });
        return result(this.definition, echo, [{ key: 'commission', title, columns: cols, rows }], {
          notes: [`Tháng ${m}/${y}: dữ liệu đã chốt (TcgfCtvFeeData isLatest)`],
        });
      }
    }

    const def = await this.defaults.findOne({ key: 'default' }).lean();
    if (!def) throw new ReportParamError('Thiếu cấu hình tcgf_ctv_default_settings (chạy migration)');
    const days = daysDiff(from.iso, to.iso);
    const [sources, ndt, trans, setting] = await Promise.all([
      this.fs.listTcgfInvestorSources(to.toDateInt()),
      this.fs.listTcgfNdtCcqNav(from.toDateInt(), to.toDateInt()),
      this.fs.listTcgfInvestorCcqTransFees(from.toDateInt(), to.toDateInt(), detail),
      this.fs.getTcgfCtvSetting(),
    ]);
    const settings = resolveCtvSettings(setting, def as unknown as Record<string, unknown>);
    const notes = ['Ngày tính AUM = ngày(đến) − ngày(từ) + 1 (theo finsupport, chỉ phần ngày trong tháng)'];
    if (!setting) notes.push('Không có TcgfCtvSetting: dùng cấu hình mặc định fundcore');

    const rows: ReportRow[] = detail
      ? ctvCommissionDetail(sources, ndt, trans, settings.interest, days).map((r) => ({
          InvestorAccount: r.InvestorAccount,
          ctv: r.ctv,
          sellFee: r.sellFee === null ? '' : r.sellFee.toString(),
          mngtFee: r.mngtFee.toString(),
          aum: r.aum.toString(),
          navDays: String(r.navByDate.length),
        }))
      : ctvCommission(sources, ndt, trans, settings, days).map((r) => ({
          ctv: r.ctv,
          sellFee: r.sellFee.toString(),
          mngtFee: r.mngtFee.toString(),
          aum: r.aum.toString(),
          commissionRate: r.commissionRate.toString(),
          totalFee: r.totalFee.toString(),
          isPayable: r.isPayable ? 'true' : 'false',
          commissionFee: r.commissionFee.toString(),
          monthLyPayAmount: r.monthLyPayAmount.toString(),
          tax: r.tax.toString(),
          earnAmount: r.earnAmount.toString(),
          commissionFeeLeft: r.commissionFeeLeft.toString(),
        }));
    return result(this.definition, echo, [{ key: 'commission', title, columns: cols, rows }], { notes });
  }
}

const ddmmyyyy = (dateInt: unknown) => {
  const n = Number(dateInt);
  return Number.isFinite(n) && n > 19000000 ? BusinessDate.fromDateInt(n).iso.split('-').reverse().join('/') : '';
};

/** G8 – Chỉ tiêu giới hạn đầu tư TCGF (đọc bản tính hằng ngày đã lưu) */
@Injectable()
export class TcgfLimitedIndicatorsReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcgf.limited-indicators',
    code: 'G8',
    fund: 'TCGF',
    title: 'TCGF – Chỉ tiêu giới hạn',
    description:
      'Port getLimitedIndicatorsData: TCGF_LimitedIndicators_Daily theo ngày, tách tiêu chí và danh sách mã.',
    legacyRoutes: ['GET /cfo/tcgf/limited-indicators'],
    params: [{ key: 'date', label: 'Ngày', type: 'date', required: true, default: 'today' }],
    exports: ['xlsx'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const doc = await this.fs.findTcgfLimitedIndicators(date.toDateInt());
    const echo = { date: date.iso };
    const critCols = [
      col('criterion', 'Tiêu chí'),
      col('limit', 'Giới hạn', 'decimal', 0),
      col('actual', 'Thực tế', 'decimal', 0),
      col('isExceed', 'Vượt'),
    ];
    const stockCols = [
      col('criterion', 'Tiêu chí'),
      col('symbol', 'Mã'),
      col('actual', 'Giá trị', 'decimal', 0),
      col('isExceed', 'Vượt'),
    ];
    if (!doc) {
      return result(
        this.definition,
        echo,
        [
          { key: 'criteria', title: 'Tiêu chí', columns: critCols, rows: [] },
          { key: 'stocks', title: 'Theo mã', columns: stockCols, rows: [] },
        ],
        { warnings: ['Not found data'] },
      );
    }
    const criteria = (doc.criteria ?? {}) as Record<string, Record<string, unknown> | null>;
    const crit: ReportRow[] = [];
    const stocks: ReportRow[] = [];
    for (const [k, c] of Object.entries(criteria)) {
      if (!c) continue;
      crit.push({
        criterion: k,
        limit: s(c.limit),
        actual: s(c.actual),
        isExceed: c.isExceed === undefined ? '' : String(Boolean(c.isExceed)),
      });
      if (Array.isArray(c.stocks)) {
        for (const st of c.stocks as Record<string, unknown>[]) {
          stocks.push({
            criterion: k,
            symbol: s(st.symbol),
            actual: s(st.actual),
            isExceed: String(Boolean(st.isExceed)),
          });
        }
      }
    }
    return result(
      this.definition,
      { ...echo, reportDateStr: ddmmyyyy(doc.dateInt), monthEndStr: ddmmyyyy(doc.monthEndInt) },
      [
        { key: 'criteria', title: 'Tiêu chí', columns: critCols, rows: crit },
        { key: 'stocks', title: 'Theo mã', columns: stockCols, rows: stocks },
      ],
      { notes: ['Bản tính do job hằng ngày finsupport lưu; gửi email ngoài phạm vi'] },
    );
  }
}
