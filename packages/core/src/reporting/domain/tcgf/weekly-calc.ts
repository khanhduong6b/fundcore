import { Decimal } from '@fundcore/kernel';
import { intToYmd, plusDaysInt, wednesdayOfWeek } from './weekly';

/**
 * G2 phần 2 – getDataWeekReportTCGF (phần sau Promise.all) + processWeekDataCalculations.
 * Số học Decimal; các phép chia 0 của JS (NaN/Infinity) được giữ ở dạng chuỗi hiển thị, còn giá trị số trả null.
 */
type Row = Readonly<Record<string, unknown>>;
const Z = new Decimal(0);
const BSON_NUM = new Set(['Decimal128', 'Long', 'Int32', 'Double']);
/** giá trị số của trường (thiếu/không phải số → 0) */
export const n = (v: unknown): Decimal => {
  if (typeof v === 'number') return Number.isFinite(v) ? new Decimal(v) : Z;
  if (
    typeof v === 'string' ||
    (v && typeof v === 'object' && BSON_NUM.has(String((v as { _bsontype?: unknown })._bsontype)))
  ) {
    const s = String(v).trim();
    return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : Z;
  }
  return Z;
};
/** JS `v != 0` (so sánh lỏng): undefined/null ≠ 0 là true; '' / '0' / false == 0 */
export const looseNe0 = (v: unknown): boolean => {
  if (v === null || v === undefined) return true;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') return v.trim() !== '' && !n(v).isZero();
  return !n(v).isZero();
};
const di = (r: Row) => Number(r.dateInt ?? 0); // allow-number: dateInt
const code = (r: Row) => (typeof r.CustomerCode === 'string' ? r.CustomerCode : '');
const sum = (rows: readonly Row[], f: (r: Row) => Decimal) => rows.reduce((s, r) => s.plus(f(r)), Z);

/** = Number.prototype.toFixed(2) với NaN/Infinity của JS */
export function jsFixed2(x: Decimal | 'NaN' | 'Infinity' | '-Infinity'): string {
  return typeof x === 'string' ? x : x.toFixed(2, Decimal.ROUND_HALF_UP);
}
/** a/b như JS (0/0 = NaN, x/0 = ±Infinity) */
function jsDiv(a: Decimal, b: Decimal): Decimal | 'NaN' | 'Infinity' | '-Infinity' {
  if (!b.isZero()) return a.div(b);
  if (a.isZero()) return 'NaN';
  return a.gt(0) ? 'Infinity' : '-Infinity';
}
const map = (x: Decimal | 'NaN' | 'Infinity' | '-Infinity', f: (d: Decimal) => Decimal) =>
  typeof x === 'string'
    ? x === 'NaN'
      ? 'NaN'
      : f(new Decimal(x === 'Infinity' ? '1e60' : '-1e60')).gt(0)
        ? 'Infinity'
        : '-Infinity'
    : f(x);
const gt0 = (x: Decimal | 'NaN' | 'Infinity' | '-Infinity') => (typeof x === 'string' ? x === 'Infinity' : x.gt(0));
const abs = (x: Decimal | 'NaN' | 'Infinity' | '-Infinity') =>
  typeof x === 'string' ? (x === 'NaN' ? 'NaN' : 'Infinity') : x.abs();

/** = Number.prototype.toLocaleString() (en-US: nhóm nghìn, tối đa 3 số lẻ) */
export function jsLocale(x: Decimal): string {
  const s = x.toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toFixed();
  const neg = s.startsWith('-');
  const [i, f] = (neg ? s.slice(1) : s).split('.');
  const g = (i ?? '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${neg ? '-' : ''}${g}${f ? `.${f.replace(/0+$/, '')}` : ''}`.replace(/\.$/, '');
}
const changeQty = (cur: Decimal, last: Decimal) =>
  cur.minus(last).gt(0) ? `tăng ${jsLocale(cur.minus(last))}` : `giảm ${jsLocale(last.minus(cur))}`;

export interface AgentWeek {
  readonly key: string;
  readonly countNdt: number; // allow-number: đếm
  readonly countNdtLastWeek: number; // allow-number: đếm
  readonly ndtChange: Decimal | null;
  readonly ndtChangeShow: string;
  readonly ccqIssuance: Decimal;
  readonly ccqIssuanceLastWeek: Decimal;
  readonly ccqIssuanceValue: Decimal;
  readonly ccqRedemption: Decimal;
  readonly ccqRedemptionLastWeek: Decimal;
  readonly ccqRedemptionValue: Decimal;
  readonly ccqIssuanceChange: string;
  readonly ccqRedemptionChange: string;
}

/** Đại lý trong processWeekDataCalculations; guarded = nhánh TCBS/MAS (kiểm tra tuần trước > 0) */
export const CALC_AGENTS: readonly { key: string; agentCode: string; guarded: boolean }[] = [
  { key: 'tcam', agentCode: 'TCSC_DLPP', guarded: false },
  { key: 'fmarket', agentCode: 'FINCORP', guarded: false },
  { key: 'vnsc', agentCode: 'VNSC_DLPP', guarded: false },
  { key: 'tcbs', agentCode: 'TCBS_DLPP', guarded: true },
  { key: 'mas', agentCode: 'MAS_DLPP', guarded: true },
];

function agentWeek(a: (typeof CALC_AGENTS)[number], join: readonly Row[], joinLast: readonly Row[]): AgentWeek {
  const cur = join.filter((r) => r.AgentCode === a.agentCode);
  const last = joinLast.filter((r) => r.AgentCode === a.agentCode);
  let ndtChange: Decimal | null = null;
  let ndtChangeShow = '';
  if (!a.guarded || last.length > 0) {
    const ch = map(jsDiv(new Decimal(cur.length - last.length), new Decimal(last.length)), (d) => d.times(100));
    ndtChange = typeof ch === 'string' ? null : ch;
    ndtChangeShow = gt0(ch) ? `tăng ${jsFixed2(ch)}%` : `giảm ${jsFixed2(abs(ch))}%`;
  }
  const iss = (rs: readonly Row[]) =>
    sum(
      rs.filter((r) => looseNe0(r.Amount2)),
      (r) => n(r.Quantity2),
    );
  const red = (rs: readonly Row[]) =>
    sum(
      rs.filter((r) => looseNe0(r.Amount3)),
      (r) => n(r.Quantity3),
    );
  const ccqIssuance = iss(cur);
  const ccqIssuanceLastWeek = iss(last);
  const ccqRedemption = red(cur);
  const ccqRedemptionLastWeek = red(last);
  const guardOk = (c: Decimal, l: Decimal) => !a.guarded || l.gt(0) || c.isZero();
  return {
    key: a.key,
    countNdt: cur.length,
    countNdtLastWeek: last.length,
    ndtChange,
    ndtChangeShow,
    ccqIssuance,
    ccqIssuanceLastWeek,
    ccqIssuanceValue: sum(
      cur.filter((r) => looseNe0(r.Amount2)),
      (r) => n(r.Quantity2).times(n(r.Amount2)),
    ),
    ccqRedemption,
    ccqRedemptionLastWeek,
    ccqRedemptionValue: sum(
      cur.filter((r) => looseNe0(r.Amount3)),
      (r) => n(r.Quantity3).times(n(r.Amount3)),
    ),
    ccqIssuanceChange: guardOk(ccqIssuance, ccqIssuanceLastWeek) ? changeQty(ccqIssuance, ccqIssuanceLastWeek) : '',
    ccqRedemptionChange: guardOk(ccqRedemption, ccqRedemptionLastWeek)
      ? changeQty(ccqRedemption, ccqRedemptionLastWeek)
      : '',
  };
}

const pctChangeStr = (cur: Decimal, last: Decimal) => {
  const r = jsDiv(cur, last);
  return cur.minus(last).gt(0)
    ? `tăng ${jsFixed2(map(r, (d) => d.minus(1).times(100)))}%`
    : `giảm ${jsFixed2(map(r, (d) => d.minus(1).times(-100)))}%`;
};

export const NAV_BUCKETS: readonly { key: string; min: Decimal | null; max: Decimal | null }[] = [
  { key: 'lessThan1', min: null, max: new Decimal(1_000_000) },
  { key: 'lessThan5', min: new Decimal(1_000_000), max: new Decimal(5_000_000) },
  { key: 'lessThan10', min: new Decimal(5_000_000), max: new Decimal(10_000_000) },
  { key: 'lessThan20', min: new Decimal(10_000_000), max: new Decimal(20_000_000) },
  { key: 'lessThan100', min: new Decimal(20_000_000), max: new Decimal(100_000_000) },
  { key: 'lessThan299', min: new Decimal(100_000_000), max: new Decimal(299_000_000) },
  { key: 'moreThan299', min: new Decimal(299_000_000), max: null },
];

export interface WeekCalcInput {
  /** tcsc_fin_tcgf_xuatnhaptonccqs [date−49, date] */
  readonly ccqRows: readonly Row[];
  readonly lastWeek: {
    readonly monday: number;
    readonly friday: number;
    readonly mondayLastWeek: number;
    readonly fridayLastWeek: number;
  };
  /** 6 thứ 4 (dateInt) của nearest5Weeks */
  readonly wednesdays: readonly number[];
  /** NAV CCQ sort dateInt desc (unitNav) */
  readonly navs: readonly { readonly dateInt: number; readonly unitNav: string | null }[];
}

/** = getDataWeekReportTCGF (lọc tuần, dataByWeeks) + processWeekDataCalculations */
export interface WeekCalcResult {
  readonly totals: {
    readonly countNDTJoin: number; // allow-number: đếm
    readonly countNDTJoinLastWeek: number; // allow-number: đếm
    readonly countNDTBuy: number; // allow-number: đếm
    readonly countNDTSell: number; // allow-number: đếm
    readonly ccqIssuance: Decimal;
    readonly ccqIssuanceLastWeek: Decimal;
    readonly ccqIssuanceValue: Decimal;
    readonly ccqRedemption: Decimal;
    readonly ccqRedemptionLastWeek: Decimal;
    readonly ccqRedemptionValue: Decimal;
    readonly ccqIssuanceChange: string;
    readonly ccqRedemptionChange: string;
  };
  readonly agents: readonly AgentWeek[];
  readonly weeks: readonly {
    readonly week: string;
    readonly agents: readonly {
      readonly agent: string;
      readonly countNDT: number; // allow-number: đếm
      readonly ccq: Decimal;
      readonly aum: Decimal | null;
      readonly aumChange: Decimal | null;
    }[];
  }[];
  readonly byWeeks: readonly (readonly Row[])[];
  readonly cocaundt: Readonly<Record<string, number | Decimal>>; // allow-number: đếm
  readonly friday: number | null; // allow-number: dateInt
  readonly topndt: readonly Row[];
  readonly topndtTotal: Decimal;
  readonly buckets: readonly {
    readonly key: string;
    readonly rows: readonly Row[];
    readonly countNDT: number; // allow-number: đếm
    readonly tyTrong: Decimal | null;
    readonly navTrungBinh: Decimal;
  }[];
  readonly bucketTotal: number; // allow-number: đếm
  readonly week: readonly Row[];
}

export function weekCalc(i: WeekCalcInput): WeekCalcResult {
  const rows = i.ccqRows;
  const inRange = (a: number, b: number) => rows.filter((r) => di(r) >= a && di(r) <= b);
  const week = inRange(i.lastWeek.monday, i.lastWeek.friday);
  const lastWeek = inRange(i.lastWeek.mondayLastWeek, i.lastWeek.fridayLastWeek);
  const joined = (rs: readonly Row[]) => rs.filter((r) => looseNe0(r.Amount2) || looseNe0(r.Amount3));
  const join = joined(week);
  const joinLast = joined(lastWeek);
  const iss = (rs: readonly Row[]) =>
    sum(
      rs.filter((r) => looseNe0(r.Amount2)),
      (r) => n(r.Quantity2),
    );
  const red = (rs: readonly Row[]) =>
    sum(
      rs.filter((r) => looseNe0(r.Amount3)),
      (r) => n(r.Quantity3),
    );
  const ccqIssuance = iss(join);
  const ccqIssuanceLastWeek = iss(joinLast);
  const ccqRedemption = red(join);
  const ccqRedemptionLastWeek = red(joinLast);
  const totals = {
    countNDTJoin: join.length,
    countNDTJoinLastWeek: joinLast.length,
    countNDTBuy: join.filter((r) => looseNe0(r.Amount2)).length,
    countNDTSell: join.filter((r) => looseNe0(r.Amount3)).length,
    ccqIssuance,
    ccqIssuanceLastWeek,
    ccqIssuanceValue: sum(
      join.filter((r) => looseNe0(r.Amount2)),
      (r) => n(r.Amount2),
    ),
    ccqRedemption,
    ccqRedemptionLastWeek,
    ccqRedemptionValue: sum(
      join.filter((r) => looseNe0(r.Amount3)),
      (r) => n(r.Amount3),
    ),
    ccqIssuanceChange: pctChangeStr(ccqIssuance, ccqIssuanceLastWeek),
    ccqRedemptionChange: pctChangeStr(ccqRedemption, ccqRedemptionLastWeek),
  };
  const agents = CALC_AGENTS.map((a) => agentWeek(a, join, joinLast));

  // dataByWeeks: dòng ngày thứ 6 (thứ 4 + 2) của từng tuần
  const byWeeks = i.wednesdays.map((w) => rows.filter((r) => di(r) === plusDaysInt(w, 2)));
  const navAt = (d: number) => {
    const x = i.navs.find((v) => v.dateInt === d)?.unitNav;
    return x === null || x === undefined ? null : new Decimal(x);
  };
  const BILLION = new Decimal(1_000_000_000);
  let prev: Map<string, Decimal | null> | null = null;
  const weeks = byWeeks.map((rs, idx) => {
    const nav = navAt(i.wednesdays[idx] ?? 0);
    const cur = new Map<string, Decimal | null>();
    const out = CALC_AGENTS.map((a) => {
      const d = rs.filter((r) => r.AgentCode === a.agentCode);
      const ccq = sum(d, (r) => n(r.Quantity));
      const aum = nav ? ccq.times(nav).div(BILLION) : null;
      cur.set(a.key, aum);
      const p = prev?.get(a.key);
      const aumChange = prev && aum && p && !p.isZero() ? aum.div(p).minus(1).times(100) : null;
      return { agent: a.key, countNDT: d.length, ccq, aum, aumChange };
    });
    prev = cur;
    return { week: `week${idx + 1}`, agents: out };
  });

  const w6 = byWeeks[5] ?? [];
  const w5 = byWeeks[4] ?? [];
  const cn = (rs: readonly Row[]) => rs.filter((r) => code(r).startsWith('CN'));
  const tc = (rs: readonly Row[]) => rs.filter((r) => code(r).startsWith('TC'));
  const q = (rs: readonly Row[]) => sum(rs, (r) => n(r.Quantity));
  const cocaundt = {
    countNDT: w6.length,
    countNDT_Personal: cn(w6).length,
    countNDT_Personal_LastWeek: cn(w5).length,
    countNDT_Organization: tc(w6).length,
    countNDT_Organization_LastWeek: tc(w5).length,
    ccq: q(w6),
    ccq_Personal: q(cn(w6)),
    ccq_Personal_LastWeek: q(cn(w5)),
    ccq_Organization: q(tc(w6)),
    ccq_LastWeek: q(w5),
    ccq_LastWeek_Personal: q(cn(w5)),
    ccq_LastWeek_Organization: q(tc(w5)),
  };

  const friday = week.length ? Math.max(...week.map(di)) : null;
  const fridayCn = friday === null ? [] : cn(week.filter((r) => di(r) === friday));
  const byQtyDesc = (a: Row, b: Row) => n(b.Quantity).comparedTo(n(a.Quantity));
  const topndt = [...fridayCn]
    .sort(byQtyDesc)
    .slice(0, 10)
    .map((r) => ({ ...r, InvestorAccount: (r.InvestorAccount as string | undefined) || code(r) }));
  const currentNav = i.navs[0]?.unitNav ? new Decimal(i.navs[0].unitNav) : Z;
  const buckets = NAV_BUCKETS.map((b) => {
    const list = fridayCn
      .filter((r) => {
        const v = n(r.Quantity).times(currentNav);
        return (b.min === null || v.gte(b.min)) && (b.max === null || v.lt(b.max));
      })
      .sort(byQtyDesc);
    const navSum = sum(list, (r) => n(r.Quantity).times(currentNav));
    return {
      key: b.key,
      rows: list,
      countNDT: list.length,
      tyTrong: cocaundt.countNDT ? new Decimal(list.length).div(cocaundt.countNDT).times(100) : null,
      navTrungBinh: list.length ? navSum.div(list.length) : Z,
    };
  });
  return {
    totals,
    agents,
    weeks,
    byWeeks,
    cocaundt,
    friday,
    topndt,
    topndtTotal: q(topndt),
    buckets,
    bucketTotal: buckets.reduce((s, b) => s + b.countNDT, 0),
    week,
  };
}

/** Top 10 NĐT cá nhân theo Amount ngày thứ 4 tuần cuối (dataTop10) */
export function top10Codes(weekRows: readonly Row[], wednesday: number): string[] {
  return weekRows
    .filter((r) => di(r) === wednesday && code(r).startsWith('CN'))
    .sort((a, b) => n(b.Amount).comparedTo(n(a.Amount)))
    .slice(0, 10)
    .map(code);
}

/** = aggregate Top10/Top10WBW: mỗi (năm, tháng, KH) lấy bản ghi dateInt lớn nhất; nhóm theo KH */
export function latestPerMonthByCustomer(rows: readonly Row[]) {
  const best = new Map<string, Row>();
  for (const r of [...rows].sort((a, b) => di(b) - di(a))) {
    const x = intToYmd(di(r));
    const k = `${x.y}|${x.m}|${code(r)}`;
    if (!best.has(k)) best.set(k, r);
  }
  const docs = [...best.entries()]
    .map(([k, r]) => {
      const [y, m] = k.split('|').map(Number);
      return { year: y ?? 0, month: m ?? 0, CustomerCode: code(r), CustomerName: r.CustomerName, maxDateInt: di(r), r };
    })
    .sort(
      (a, b) =>
        a.year - b.year ||
        a.month - b.month ||
        a.CustomerCode.localeCompare(b.CustomerCode) ||
        n(a.r.Quantity).comparedTo(n(b.r.Quantity)) ||
        n(a.r.Amount).comparedTo(n(b.r.Amount)),
    );
  const out = new Map<string, { CustomerCode: string; CustomerName: unknown; documents: typeof docs }>();
  for (const d of docs) {
    const g = out.get(d.CustomerCode) ?? { CustomerCode: d.CustomerCode, CustomerName: d.CustomerName, documents: [] };
    g.documents.push(d);
    out.set(d.CustomerCode, g);
  }
  return [...out.values()].sort((a, b) => a.CustomerCode.localeCompare(b.CustomerCode));
}

/** chartWeekRanges: tuần "w/yyyy" → thứ 4 ISO, [thứ 2, CN] */
export function chartWeekRanges(weeks: readonly string[]) {
  return weeks.map((w) => {
    const wed = wednesdayOfWeek(w);
    return { week: w, wed, from: plusDaysInt(wed, -2), to: plusDaysInt(wed, 4) };
  });
}

/** CĐKT: bản ghi mới nhất mỗi tuần; thứ 4 hiển thị = dateInt bản ghi hoặc thứ 4 tuần */
export function pickCdktPerWeek(ranges: ReturnType<typeof chartWeekRanges>, cdkt: readonly Row[]) {
  const sorted = [...cdkt].sort((a, b) => di(a) - di(b));
  const picked: Row[] = [];
  const wednesdays: string[] = [];
  for (const r of ranges) {
    const inWeek = sorted.filter((c) => di(c) >= r.from && di(c) <= r.to);
    const latest = inWeek[inWeek.length - 1];
    if (latest) {
      picked.push(latest);
      wednesdays.push(String(di(latest)));
    } else wednesdays.push(String(r.wed));
  }
  return { picked, wednesdays };
}
