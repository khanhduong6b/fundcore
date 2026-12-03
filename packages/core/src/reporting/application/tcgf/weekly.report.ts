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

/** G2 – Báo cáo tuần TCGF = getDataWeekReportTCGF (phần 1: lịch tuần, NAV+VN-Index, nhóm tuần CCQ, NĐT thứ 5) */
@Injectable()
export class TcgfWeeklyReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcgf.weekly',
    code: 'G2',
    fund: 'TCGF',
    title: 'TCGF – Báo cáo tuần',
    description:
      'Port getDataWeekReportTCGF phần dữ liệu: NAV CCQ ≤ ngày + VN-Index (tcsc_fiin_trading_datas), XNT CCQ 7 tuần nhóm theo tuần (tổng, TCAM/Fmarket/VNSC/TCBS), số NĐT thứ 5, lịch tuần (weekDates/nearest5Weeks/thứ 4).',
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
      ],
      {
        notes: [
          'Phần 2 chưa port: top 10 NĐT phát hành/thu hồi, CĐKT theo tuần, XNT theo ngành, processWeekDataCalculations',
          'PDF/email ngoài phạm vi',
        ],
      },
    );
  }
}
