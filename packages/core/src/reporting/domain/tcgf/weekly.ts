import { Decimal } from '@fundcore/kernel';

/**
 * G2 – báo cáo tuần TCGF: lịch tuần (TimeUtil) + các aggregate Mongo của getDataWeekReportTCGF, tính trong bộ nhớ.
 * Ngày lịch thuần (không múi giờ): dùng phép tính UTC trên Y-M-D.
 */
const DAY = 86_400_000;
type Ymd = { y: number; m: number; d: number };
const toUtc = (x: Ymd) => Date.UTC(x.y, x.m - 1, x.d);
const fromUtc = (t: number): Ymd => {
  const d = new Date(t);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
};
export const intToYmd = (n: number): Ymd => ({ y: Math.floor(n / 10000), m: Math.floor(n / 100) % 100, d: n % 100 });
export const ymdToInt = (x: Ymd) => x.y * 10000 + x.m * 100 + x.d;
const addDays = (x: Ymd, n: number) => fromUtc(toUtc(x) + n * DAY);
const jsDay = (x: Ymd) => new Date(toUtc(x)).getUTCDay(); // 0 = CN
const ddmmyyyy = (x: Ymd) => `${String(x.d).padStart(2, '0')}/${String(x.m).padStart(2, '0')}/${x.y}`;
const parseDdmmyyyy = (s: string): Ymd => {
  const [d, m, y] = s.split('/').map(Number);
  return { y: y ?? 0, m: m ?? 0, d: d ?? 0 };
};

/** Tuần theo công thức $let mon/$dayOfYear trong các aggregate TCGF_XuatNhapTonCCQ → {year, week} */
export function mongoWeekKey(dateInt: number): { year: number; week: number } {
  const x = intToYmd(dateInt);
  const dow = jsDay(x) + 1; // $dayOfWeek 1 = CN
  const mon = addDays(x, -((dow + 5) % 7));
  const doy = Math.round((toUtc(mon) - Date.UTC(mon.y, 0, 1)) / DAY) + 1;
  const jan1Dow = jsDay({ y: mon.y, m: 1, d: 1 }) + 1;
  return { year: mon.y, week: Math.ceil((doy + (jan1Dow - 1)) / 7) };
}

/** = TimeUtil.getDateInfo(dd/mm/yyyy).week */
export function dateInfoWeek(s: string): { week: number; year: number } {
  const x = parseDdmmyyyy(s);
  const past = Math.round((toUtc(x) - Date.UTC(x.y, 0, 1)) / DAY);
  return { week: Math.ceil((past + jsDay({ y: x.y, m: 1, d: 1 }) + 1) / 7), year: x.y };
}

/** = TimeUtil.getWeekDates */
export function weekDates(dateInt: number) {
  const x = intToYmd(dateInt);
  const day = jsDay(x);
  const monday = addDays(x, day === 0 ? -6 : 1 - day);
  return {
    mondayLastWeek: ddmmyyyy(addDays(monday, -7)),
    fridayLastWeek: ddmmyyyy(addDays(monday, -3)),
    monday: ddmmyyyy(monday),
    friday: ddmmyyyy(addDays(monday, 4)),
  };
}

/** weekDates + countDate (từ 04/10/2024), thisWeek, lastWeek như getDataWeekReportTCGF */
export function weekDatesInfo(dateInt: number) {
  const w = weekDates(dateInt);
  const mon = parseDdmmyyyy(w.monday);
  const a = dateInfoWeek(w.monday);
  const b = dateInfoWeek(w.mondayLastWeek);
  return {
    ...w,
    countDate: Math.round((toUtc(mon) - Date.UTC(2024, 9, 4)) / DAY),
    thisWeek: `${a.week - 1}/${a.year}`,
    lastWeek: `${b.week - 1}/${b.year}`,
  };
}

/** = TimeUtil.getNearest5Weeks (6 tuần "w/yyyy", tăng dần) */
export function nearest5Weeks(dateInt: number): string[] {
  const x = intToYmd(dateInt);
  const day = jsDay(x);
  const monday = addDays(x, day === 0 ? -6 : 1 - day);
  const weeks: string[] = [];
  for (let i = 0; i < 6; i++) {
    const wd = addDays(monday, -7 * i);
    const days = Math.floor((toUtc(wd) - Date.UTC(wd.y, 0, 1)) / DAY);
    weeks.push(`${Math.ceil((days + jsDay({ y: wd.y, m: 1, d: 1 }) + 1) / 7)}/${wd.y}`);
  }
  return weeks.sort((p, q) => {
    const [wa, ya] = p.split('/').map(Number);
    const [wb, yb] = q.split('/').map(Number);
    return (ya ?? 0) - (yb ?? 0) || (wa ?? 0) - (wb ?? 0);
  });
}

/** = TimeUtil.getWednesdayOfWeek("w/yyyy") (theo tuần ISO) → dateInt */
export function wednesdayOfWeek(week: string): number {
  const [w, y] = week.split('/').map(Number);
  const jan4 = { y: y ?? 0, m: 1, d: 4 };
  const jd = jsDay(jan4) || 7;
  const mon1 = addDays(jan4, -(jd - 1));
  return ymdToInt(addDays(mon1, ((w ?? 1) - 1) * 7 + 2));
}

export const plusDaysInt = (dateInt: number, n: number) => ymdToInt(addDays(intToYmd(dateInt), n));

// ---------- aggregate ----------
type Row = Readonly<Record<string, unknown>>;
const Z = new Decimal(0);
/** $sum: chỉ cộng giá trị số */
const BSON_NUM = new Set(['Decimal128', 'Long', 'Int32', 'Double']);
const sumNum = (v: unknown): Decimal => {
  if (typeof v === 'number') return Number.isFinite(v) ? new Decimal(v) : Z;
  if (typeof v === 'bigint') return new Decimal(v.toString());
  if (v && typeof v === 'object' && BSON_NUM.has(String((v as { _bsontype?: unknown })._bsontype))) {
    const s = String(v);
    return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : Z;
  }
  return Z;
};
const numInt = (v: unknown) => Number(v ?? 0); // allow-number: dateInt

export const CCQ_FIELDS = [
  'Quantity1',
  'Amount1',
  'Quantity2',
  'Amount2',
  'Quantity3',
  'Amount3',
  'Quantity',
  'Amount',
] as const;
export type CcqField = (typeof CCQ_FIELDS)[number];
export interface WeekGroup {
  readonly year: number;
  readonly week: number;
  readonly dateInt: number;
  readonly sums: Readonly<Record<CcqField, Decimal>>;
  /** số dòng Amount2>0 || Amount3>0 (chỉ nhóm theo đại lý) */
  readonly countNDTJoin: Decimal;
}

export const WEEK_AGENTS: readonly { key: string; agentCode: string; label: string }[] = [
  { key: 'TCAM', agentCode: 'TCSC_DLPP', label: 'TCAM' },
  { key: 'Fmarket', agentCode: 'FINCORP', label: 'Fmarket' },
  { key: 'VNSC', agentCode: 'VNSC_DLPP', label: 'VNSC' },
  { key: 'TCBS', agentCode: 'TCBS_DLPP', label: 'TCBS' },
];

/** = aggregate $match dateInt [from, to] (+AgentCode) → $group {year, week}, $sort year, week */
export function groupCcqByWeek(
  rows: readonly Row[],
  from: number,
  to: number,
  opts: { toExclusive?: boolean; agentCode?: string } = {},
): WeekGroup[] {
  const map = new Map<
    string,
    { year: number; week: number; dateInt: number; sums: Record<CcqField, Decimal>; count: Decimal }
  >();
  for (const r of rows) {
    const di = numInt(r.dateInt);
    if (!(di >= from && (opts.toExclusive ? di < to : di <= to))) continue;
    if (opts.agentCode !== undefined && r.AgentCode !== opts.agentCode) continue;
    const k = mongoWeekKey(di);
    const id = `${k.year}-${k.week}`;
    let g = map.get(id);
    if (!g) {
      g = {
        ...k,
        dateInt: di,
        sums: Object.fromEntries(CCQ_FIELDS.map((f) => [f, Z])) as Record<CcqField, Decimal>,
        count: Z,
      };
      map.set(id, g);
    }
    for (const f of CCQ_FIELDS) g.sums[f] = g.sums[f].plus(sumNum(r[f]));
    const a2 = sumNum(r.Amount2);
    const a3 = sumNum(r.Amount3);
    if (a2.gt(0) || a3.gt(0)) g.count = g.count.plus(1);
  }
  return [...map.values()]
    .sort((a, b) => a.year - b.year || a.week - b.week)
    .map((g) => ({ year: g.year, week: g.week, dateInt: g.dateInt, sums: g.sums, countNDTJoin: g.count }));
}

/** = countNDTByThursday: chỉ ngày thứ 5, nhóm {year, week, dateInt}; CN* / TC* theo CustomerCode */
export function countNdtByThursday(rows: readonly Row[], from: number, to: number) {
  const map = new Map<
    number,
    {
      year: number;
      week: number;
      dateInt: number;
      countCaNhan: Decimal;
      countToChuc: Decimal;
      sumAmountCaNhan: Decimal;
      sumAmountToChuc: Decimal;
    }
  >();
  for (const r of rows) {
    const di = numInt(r.dateInt);
    if (di < from || di > to || jsDay(intToYmd(di)) !== 4) continue;
    let g = map.get(di);
    if (!g) {
      g = { ...mongoWeekKey(di), dateInt: di, countCaNhan: Z, countToChuc: Z, sumAmountCaNhan: Z, sumAmountToChuc: Z };
      map.set(di, g);
    }
    const code = typeof r.CustomerCode === 'string' ? r.CustomerCode : '';
    const q = sumNum(r.Quantity);
    if (code.startsWith('CN')) {
      g.countCaNhan = g.countCaNhan.plus(1);
      g.sumAmountCaNhan = g.sumAmountCaNhan.plus(q);
    }
    if (code.startsWith('TC')) {
      g.countToChuc = g.countToChuc.plus(1);
      g.sumAmountToChuc = g.sumAmountToChuc.plus(q);
    }
  }
  return [...map.values()].sort((a, b) => a.year - b.year || a.week - b.week || a.dateInt - b.dateInt);
}

/** date7WeeksAgo = date − 49 ngày */
export const sevenWeeksAgo = (dateInt: number) => plusDaysInt(dateInt, -49);
