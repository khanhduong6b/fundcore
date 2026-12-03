import { Inject, Injectable } from '@nestjs/common';
import { FINSUPPORT_READ_PORT, type FinsupportReadPort } from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult, ReportTable } from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import {
  CCQ_FIELDS,
  countNdtByThursday,
  groupCcqByWeek,
  nearest5Weeks,
  sevenWeeksAgo,
  WEEK_AGENTS,
  type WeekGroup,
  wednesdayOfWeek,
  weekDatesInfo,
} from '../../domain/tcgf/weekly';
import {
  chartWeekRanges,
  latestPerMonthByCustomer,
  n,
  pickCdktPerWeek,
  top10Codes,
  weekCalc,
} from '../../domain/tcgf/weekly-calc';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, result } from '../report-kit';

const weekTable = (key: string, title: string, gs: readonly WeekGroup[], withCount: boolean): ReportTable => ({
  key,
  title,
  columns: [
    col('week', 'Tuần'),
    col('dateInt', 'Ngày đầu'),
    ...CCQ_FIELDS.map((f) => col(f, f, 'decimal', 0)),
    ...(withCount ? [col('countNDTJoin', 'Số NĐT tham gia', 'decimal', 0)] : []),
  ],
  rows: gs.map((g) => ({
    week: `${g.week}/${g.year}`,
    dateInt: String(g.dateInt),
    ...Object.fromEntries(CCQ_FIELDS.map((f) => [f, g.sums[f].toFixed()])),
    ...(withCount ? { countNDTJoin: g.countNDTJoin.toFixed() } : {}),
  })),
});

/** G2 – Báo cáo tuần TCGF = getDataWeekReportTCGF  */
@Injectable()
export class TcgfWeeklyReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcgf.weekly',
    code: 'G2',
    fund: 'TCGF',
    title: 'TCGF – Báo cáo tuần',
    description:
      'Port getDataWeekReportTCGF + processWeekDataCalculations: NAV CCQ ≤ ngày + VN-Index (tcsc_fiin_trading_datas), XNT CCQ 7 tuần nhóm theo tuần (tổng, TCAM/Fmarket/VNSC/TCBS), số NĐT thứ 5, lịch tuần (weekDates/nearest5Weeks/thứ 4).',
    legacyRoutes: ['GET /cfo/tcgf/getDataWeekReport'],
    params: [{ key: 'date', label: 'Ngày (YYYYMMDD)', type: 'text' }],
    exports: ['xlsx'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const raw = String(params.date ?? '').replace(/-/g, '') || ctx.clock.today.iso.replace(/-/g, '');
    if (!/^\d{8}$/.test(raw)) throw new ReportParamError('date phải dạng YYYYMMDD');
    const date = Number(raw); // allow-number: dateInt
    const from = sevenWeeksAgo(date);
    const [navs, ccq] = await Promise.all([
      this.fs.listTcgfNavWithIndex(date),
      this.fs.listTcgfXuatNhapTonCcq(from, date),
    ]);
    if (navs.length < 2) throw new ReportParamError(`Thiếu NAV CCQ TCGF đến ${date} (cần ≥ 2 kỳ)`);
    const rows = [...ccq].sort((a, b) => Number(a.dateInt ?? 0) - Number(b.dateInt ?? 0));
    // dataNavCCQ[0].Date / [1].Date → dùng dateInt tương ứng
    const cur = weekDatesInfo(navs[0]?.dateInt ?? date);
    const last = weekDatesInfo(navs[1]?.dateInt ?? date);
    const weeks = nearest5Weeks(navs[1]?.dateInt ?? date);
    const total = groupCcqByWeek(rows, from, date, { toExclusive: true });
    const thursday = countNdtByThursday(rows, from, date);

    // ---- phần 2: dataByWeeks, top 10, CĐKT tuần, XNT ngành, processWeekDataCalculations ----
    const ddInt = (x: string) => {
      const [d, m, y] = x.split('/').map(Number);
      return (y ?? 0) * 10000 + (m ?? 0) * 100 + (d ?? 0); // allow-number: dateInt
    };
    const wednesdays = weeks.map(wednesdayOfWeek);
    const wed5 = wednesdays[5] ?? 0;
    const calc = weekCalc({
      ccqRows: rows,
      lastWeek: {
        monday: ddInt(last.monday),
        friday: ddInt(last.friday),
        mondayLastWeek: ddInt(last.mondayLastWeek),
        fridayLastWeek: ddInt(last.fridayLastWeek),
      },
      wednesdays,
      navs,
    });
    const codes = top10Codes(calc.week, wed5);
    const chartWeeks = total.length ? total.slice(-6).map((g) => `${g.week}/${g.year}`) : nearest5Weeks(date);
    const ranges = chartWeekRanges(chartWeeks);
    const [hist, cdktRows, xnt] = await Promise.all([
      this.fs.listTcgfCcqByCustomers(codes, date),
      ranges.length
        ? this.fs.listTcgfCdktDaily(Math.min(...ranges.map((r) => r.from)), Math.max(...ranges.map((r) => r.to)))
        : Promise.resolve([]),
      this.fs.listTcgfXntDaily(wed5),
    ]);
    const branches = new Map(
      (await this.fs.listSymbolBranches(xnt.map((x) => String(x.ItemCode ?? '')))).map((b) => [
        b.symbol,
        b.branchLevel2,
      ]),
    );
    const top10 = latestPerMonthByCustomer(hist.filter((r) => Number(r.dateInt) === wed5));
    const top10Wbw = latestPerMonthByCustomer(hist);
    const cdkt = pickCdktPerWeek(ranges, cdktRows);
    const fx = (d: { toFixed(): string } | null | undefined) => (d ? d.toFixed() : null);
    const ccqCols = [
      'dateInt',
      'CustomerCode',
      'CustomerName',
      'AgentCode',
      'Quantity',
      'Amount',
      'Quantity2',
      'Amount2',
      'Quantity3',
      'Amount3',
    ];
    const ccqRow = (r: Readonly<Record<string, unknown>>) =>
      Object.fromEntries(ccqCols.map((k) => [k, r[k] === undefined || r[k] === null ? '' : String(r[k])]));
    const part2: ReportTable[] = [
      {
        key: 'summary',
        title: 'Tổng hợp tuần (processWeekDataCalculations)',
        columns: [col('item', 'Chỉ tiêu'), col('value', 'Giá trị')],
        rows: Object.entries(calc.totals).map(([item, v]) => ({
          item,
          value: typeof v === 'object' ? fx(v) : String(v),
        })),
      },
      {
        key: 'agents',
        title: 'Theo đại lý (tuần / tuần trước)',
        columns: [
          'key',
          'countNdt',
          'countNdtLastWeek',
          'ndtChange',
          'ndtChangeShow',
          'ccqIssuance',
          'ccqIssuanceLastWeek',
          'ccqIssuanceValue',
          'ccqRedemption',
          'ccqRedemptionLastWeek',
          'ccqRedemptionValue',
          'ccqIssuanceChange',
          'ccqRedemptionChange',
        ].map((k) => col(k, k)),
        rows: calc.agents.map((a) =>
          Object.fromEntries(
            Object.entries(a).map(([k, v]) => [k, v === null ? null : typeof v === 'object' ? fx(v) : String(v)]),
          ),
        ),
      },
      {
        key: 'aumByWeek',
        title: 'AUM theo tuần (tỷ đồng, NAV/CCQ thứ 4)',
        columns: [
          col('week', 'Tuần'),
          col('agent', 'Đại lý'),
          col('countNDT', 'Số NĐT', 'decimal', 0),
          col('ccq', 'CCQ', 'decimal', 2),
          col('aum', 'AUM', 'decimal', 4),
          col('aumChange', '% thay đổi', 'decimal', 2),
        ],
        rows: calc.weeks.flatMap((w) =>
          w.agents.map((a) => ({
            week: w.week,
            agent: a.agent,
            countNDT: String(a.countNDT),
            ccq: a.ccq.toFixed(),
            aum: fx(a.aum),
            aumChange: fx(a.aumChange),
          })),
        ),
      },
      {
        key: 'cocaundt',
        title: 'Cơ cấu NĐT (thứ 6 tuần 6 / tuần 5)',
        columns: [col('item', 'Chỉ tiêu'), col('value', 'Giá trị')],
        rows: Object.entries(calc.cocaundt).map(([item, v]) => ({
          item,
          value: typeof v === 'object' ? fx(v) : String(v),
        })),
      },
      {
        key: 'topndt',
        title: `Top 10 NĐT cá nhân ngày ${calc.friday ?? ''} (tổng ${calc.topndtTotal.toFixed()})`,
        columns: [...ccqCols, 'InvestorAccount'].map((k) => col(k, k)),
        rows: calc.topndt.map((r) => ({ ...ccqRow(r), InvestorAccount: String(r.InvestorAccount ?? '') })),
      },
      {
        key: 'phanTichNav',
        title: 'Phân tích NAV NĐT cá nhân',
        columns: [
          col('bucket', 'Nhóm'),
          col('countNDT', 'Số NĐT', 'decimal', 0),
          col('tyTrong', 'Tỷ trọng %', 'decimal', 2),
          col('navTrungBinh', 'NAV TB', 'decimal', 0),
        ],
        rows: [
          ...calc.buckets.map((b) => ({
            bucket: b.key,
            countNDT: String(b.countNDT),
            tyTrong: fx(b.tyTrong),
            navTrungBinh: b.navTrungBinh.toFixed(),
          })),
          { bucket: 'total', countNDT: String(calc.bucketTotal), tyTrong: null, navTrungBinh: null },
        ],
      },
      {
        key: 'top10',
        title: `Top 10 NĐT phát hành/thu hồi ngày ${wed5}`,
        columns: [
          col('CustomerCode', 'Mã KH'),
          col('CustomerName', 'Tên'),
          col('year', 'Năm'),
          col('month', 'Tháng'),
          col('maxDateInt', 'Ngày'),
          col('Quantity', 'CCQ', 'decimal', 2),
          col('Amount', 'Giá trị', 'decimal', 0),
        ],
        rows: top10.flatMap((g) =>
          g.documents.map((d) => ({
            CustomerCode: g.CustomerCode,
            CustomerName: String(d.CustomerName ?? ''),
            year: String(d.year),
            month: String(d.month),
            maxDateInt: String(d.maxDateInt),
            Quantity: n(d.r.Quantity).toFixed(),
            Amount: n(d.r.Amount).toFixed(),
          })),
        ),
      },
      {
        key: 'top10Wbw',
        title: 'Top 10 NĐT – lịch sử theo tháng',
        columns: [
          col('CustomerCode', 'Mã KH'),
          col('CustomerName', 'Tên'),
          col('year', 'Năm'),
          col('month', 'Tháng'),
          col('maxDateInt', 'Ngày'),
          col('Quantity', 'CCQ', 'decimal', 2),
          col('Amount', 'Giá trị', 'decimal', 0),
        ],
        rows: top10Wbw.flatMap((g) =>
          g.documents.map((d) => ({
            CustomerCode: g.CustomerCode,
            CustomerName: String(d.CustomerName ?? ''),
            year: String(d.year),
            month: String(d.month),
            maxDateInt: String(d.maxDateInt),
            Quantity: n(d.r.Quantity).toFixed(),
            Amount: n(d.r.Amount).toFixed(),
          })),
        ),
      },
      {
        key: 'cdkt',
        title: 'CĐKT theo tuần (bản ghi mới nhất mỗi tuần)',
        columns: [
          'dateInt',
          'TienVaTuongDuongTien',
          'DauTuTaiChinhNganHan',
          'KhoanPhaiThuKhac',
          'PhaiThanhToanCK',
          'PhaiTraKhac',
          'TongTaiSan',
          'TongNo',
          'TongVonChuSoHuu',
          'TaiSanRongCuaQuy',
          'SoLuongCCQLuuHanh',
          'GiaTriTaiSanRongTren1CCQ',
        ].map((k) => col(k, k)),
        rows: cdkt.picked.map((r) =>
          Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v === null || v === undefined ? '' : String(v)])),
        ),
      },
      {
        key: 'chartWeeks',
        title: 'Tuần biểu đồ',
        columns: [col('week', 'Tuần'), col('wednesday', 'Ngày CĐKT/thứ 4')],
        rows: chartWeeks.map((w, k) => ({ week: w, wednesday: cdkt.wednesdays[k] ?? '' })),
      },
      {
        key: 'xnt',
        title: `XNT danh mục ngày ${wed5} theo ngành`,
        columns: [
          col('ItemCode', 'Mã'),
          col('ItemName', 'Tên'),
          col('branch', 'Ngành'),
          col('CloseInventory', 'Tồn cuối', 'decimal', 0),
          col('CloseAmount', 'GT cuối', 'decimal', 0),
        ],
        rows: xnt.map((x) => ({
          ItemCode: String(x.ItemCode ?? ''),
          ItemName: String(x.ItemName ?? ''),
          branch: branches.get(String(x.ItemCode ?? '')) || 'Khác',
          CloseInventory: n(x.CloseInventory).toFixed(),
          CloseAmount: n(x.CloseAmount).toFixed(),
        })),
      },
    ];
    return result(
      this.definition,
      { date: String(date), date7WeeksAgo: String(from) },
      [
        {
          key: 'weekDates',
          title: 'Lịch tuần',
          columns: [
            'kind',
            'monday',
            'friday',
            'mondayLastWeek',
            'fridayLastWeek',
            'countDate',
            'thisWeek',
            'lastWeek',
          ].map((k) => col(k, k)),
          rows: [
            { kind: 'weekDates', ...cur, countDate: String(cur.countDate) },
            { kind: 'lastWeekDates', ...last, countDate: String(last.countDate) },
          ],
        },
        {
          key: 'nearest5Weeks',
          title: '6 tuần gần nhất + thứ 4',
          columns: [col('week', 'Tuần'), col('wednesday', 'Thứ 4')],
          rows: weeks.map((w) => ({ week: w, wednesday: String(wednesdayOfWeek(w)) })),
        },
        {
          key: 'navccq',
          title: 'NAV CCQ + VN-Index',
          columns: [
            col('dateInt', 'Ngày'),
            col('quantity', 'Số CCQ', 'decimal', 2),
            col('nav', 'NAV', 'decimal', 0),
            col('unitNav', 'NAV/CCQ', 'decimal', 2),
            col('vnIndex', 'VN-Index', 'decimal', 2),
          ],
          rows: navs.map((n) => ({ ...n, dateInt: String(n.dateInt) })),
        },
        weekTable('groupWeek', 'Phát hành/thu hồi CCQ theo tuần (date7WeeksAgo ≤ d < date)', total, false),
        ...WEEK_AGENTS.map((a) =>
          weekTable(
            `groupWeek${a.key}`,
            `Theo tuần – ${a.label}`,
            groupCcqByWeek(rows, from, date, { agentCode: a.agentCode }),
            true,
          ),
        ),
        {
          key: 'countNDTByThursday',
          title: 'Số NĐT theo thứ 5',
          columns: [
            col('week', 'Tuần'),
            col('dateInt', 'Ngày'),
            col('countCaNhan', 'Cá nhân', 'decimal', 0),
            col('countToChuc', 'Tổ chức', 'decimal', 0),
            col('sumAmountCaNhan', 'CCQ cá nhân', 'decimal', 2),
            col('sumAmountToChuc', 'CCQ tổ chức', 'decimal', 2),
          ],
          rows: thursday.map((t) => ({
            week: `${t.week}/${t.year}`,
            dateInt: String(t.dateInt),
            countCaNhan: t.countCaNhan.toFixed(),
            countToChuc: t.countToChuc.toFixed(),
            sumAmountCaNhan: t.sumAmountCaNhan.toFixed(),
            sumAmountToChuc: t.sumAmountToChuc.toFixed(),
          })),
        },
        ...part2,
      ],
      {
        notes: [
          'MAS: getDataWeekReportTCGF không truyền nhóm tuần MAS (undefined) – chỉ có trong processWeekDataCalculations theo AgentCode MAS_DLPP',
          'Phép chia 0 của JS: chuỗi giữ "NaN"/"Infinity"; giá trị số để trống',
          'PDF/email ngoài phạm vi',
        ],
      },
    );
  }
}
