import { Decimal } from '@fundcore/kernel';
import type { JournalRow } from './kqhdkd';

const Z = new Decimal(0);
const dec = (v: unknown): Decimal => {
  if (v === null || v === undefined || v === '') return Z;
  const s = String(v).trim();
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : Z;
};

export interface YM {
  readonly year: number;
  readonly month: number;
}
export const ymKey = (x: YM): string => `${x.year}-${x.month}`;

/** = getDataReportPerformenceTCIF.listMonths */
export function performanceMonths(y: number, m: number): YM[] {
  const out: YM[] = [];
  if (y === 2023 || y === 2022) {
    out.push({ year: 2022, month: 12 });
    if (y !== 2022) for (let i = 1; i <= m; i++) out.push({ year: y, month: i });
  } else {
    for (let i = 1; i <= 12; i++) out.push({ year: y - 1, month: i });
    for (let i = 1; i <= m; i++) out.push({ year: y, month: i });
  }
  return out;
}

/** = getDataReportPerformanceLuyKe.listMonths (từ 01/2025) */
export function luyKeMonths(y: number, m: number): YM[] {
  const out: YM[] = [];
  let sy = 2025;
  let sm = 1;
  while (sy < y || (sy === y && sm <= m)) {
    out.push({ year: sy, month: sm });
    if (sm === 12) {
      sy++;
      sm = 1;
    } else sm++;
  }
  return out;
}

/** Tổng DebitAmount 42141/11211 + 42141/33352 theo tháng PostedDate ('YYYY-M') */
export function distributionByMonth(rows: readonly JournalRow[]): Map<string, Decimal> {
  const out = new Map<string, Decimal>();
  for (const r of rows) {
    const a = String(r.AccountNumber ?? '');
    const c = String(r.CorrespondingAccountNumber ?? '');
    if (a !== '42141' || (c !== '11211' && c !== '33352')) continue;
    const p = r.PostedDate;
    if (!p) continue;
    const iso = p instanceof Date ? p.toISOString() : String(p);
    const m = /^(\d{4})-(\d{2})/.exec(iso);
    if (!m) continue;
    const key = `${Number(m[1])}-${Number(m[2])}`;
    out.set(key, (out.get(key) ?? Z).plus(dec(r.DebitAmount)));
  }
  return out;
}

export interface EquityBalance {
  readonly c411: Decimal;
  readonly c421: Decimal;
  readonly d421: Decimal;
}

export interface PerformanceRow {
  readonly year: number;
  readonly month: number;
  readonly nav: Decimal;
  readonly navCcq: Decimal | null;
  readonly vnindexValue: Decimal;
  readonly percentVNIndex: Decimal | null;
  readonly percentDM: Decimal | null;
}

const pct = (v: Decimal, base: Decimal): Decimal | null => (base.isZero() ? null : v.minus(base).div(base));

/** = getDataReportPerformenceTCIF: NAV cố định (cấu hình) ?? 411C + 421C − 421D + phân phối 42141 trong tháng; NAV/CCQ = NAV / 5.000.000 */
export function performanceRow(
  x: YM,
  navFixed: ReadonlyMap<string, Decimal>,
  equity: EquityBalance | null,
  distribution: ReadonlyMap<string, Decimal>,
  vnindex: Decimal,
  vnindexBase: Decimal,
  navBase: Decimal,
): PerformanceRow {
  const key = ymKey(x);
  const nav =
    navFixed.get(key) ??
    (equity ? equity.c411.plus(equity.c421).minus(equity.d421) : Z).plus(distribution.get(key) ?? Z);
  return {
    year: x.year,
    month: x.month,
    nav,
    navCcq: nav.div(5000000),
    vnindexValue: vnindex,
    percentVNIndex: key === '2022-12' ? Z : pct(vnindex, vnindexBase),
    percentDM: pct(nav, navBase),
  };
}

/** = getDataReportPerformanceLuyKe (tháng ≥ 2025): NAV = 411C + 421C − 421D; NAV/CCQ = NAV / (4111C / 10000) */
export function luyKeRow(
  x: YM,
  equity: EquityBalance | null,
  c4111: Decimal | null,
  vnindex: Decimal,
  vnindexStart: Decimal,
  navStart: Decimal,
): PerformanceRow {
  const nav = equity ? equity.c411.plus(equity.c421).minus(equity.d421) : Z;
  const units = c4111 ? c4111.div(10000) : Z;
  return {
    year: x.year,
    month: x.month,
    nav,
    navCcq: units.isZero() ? null : nav.div(units),
    vnindexValue: vnindex,
    percentVNIndex: pct(vnindex, vnindexStart),
    percentDM: pct(nav, navStart),
  };
}
