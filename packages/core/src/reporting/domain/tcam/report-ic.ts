import { Decimal } from '@fundcore/kernel';

/** C4 – BC KQKD gửi IC (renderChartBCKQKDSendIC): phần quỹ TCIF/TCGF */
const Z = new Decimal(0);
const num = (v: unknown): Decimal => {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return Z;
  const s = String(v).trim();
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : Z;
};
const BILLION = new Decimal(1e9);

export interface FundNavGrowth {
  /** tỷ đồng */
  readonly nav: Decimal;
  /** |nav − gốc| / gốc × 100 */
  readonly growthPercent: Decimal;
  readonly trend: 'tăng trưởng' | 'giảm';
}

/** navTCIF / navTCGF: NAV tháng (đồng) → tỷ, so với NAV gốc (tỷ) */
export function fundNavGrowth(valueVnd: unknown, originBillion: Decimal): FundNavGrowth {
  const nav = num(valueVnd).div(BILLION);
  const diff = nav.minus(originBillion);
  return {
    nav,
    growthPercent: originBillion.isZero() ? Z : diff.abs().div(originBillion).times(100),
    trend: diff.gt(0) ? 'tăng trưởng' : 'giảm',
  };
}

/** = getTcgfTaiSanRongSeries: tháng 1..m, thiếu = 0 */
export function tcgfTaiSanRongSeries(
  rows: readonly Readonly<Record<string, unknown>>[],
  year: number, // allow-number: năm
  m: number, // allow-number: tháng
): { month: number; year: number; taiSanRongCuaQuy: Decimal }[] {
  const by = new Map<number, Decimal>();
  for (const r of rows) {
    const mm = Number(r.month);
    if (!Number.isInteger(mm) || mm < 1 || mm > m) continue;
    by.set(mm, num(r.TaiSanRongCuaQuy));
  }
  return Array.from({ length: m }, (_, i) => ({ month: i + 1, year, taiSanRongCuaQuy: by.get(i + 1) ?? Z }));
}

export interface SeriesPoint {
  readonly dateInt: number; // allow-number: ngày
  readonly value: Decimal;
}
export interface TcgfVsIndexRow {
  readonly dateInt: number; // allow-number: ngày
  readonly tcgfPct: Decimal;
  readonly vnindexPct: Decimal;
}

/** điểm cuối mỗi tháng (dãy đã sắp tăng theo ngày) */
const lastPerMonth = (xs: readonly SeriesPoint[]) => {
  const out = new Map<number, SeriesPoint>();
  for (const x of xs) out.set(Math.floor(x.dateInt / 100), x);
  return out;
};

/** renderChartHieuQuaDauTuTCGF: UnitNAV cuối tháng vs VN-Index cuối tháng, % so với tháng đầu */
export function tcgfVsIndexMonthly(nav: readonly SeriesPoint[], index: readonly SeriesPoint[]): TcgfVsIndexRow[] {
  const navM = [...lastPerMonth(nav).entries()];
  const idxM = lastPerMonth(index);
  const pairs = navM.flatMap(([k, n]) => {
    const i = idxM.get(k);
    return i ? [{ dateInt: i.dateInt, tcgf: n.value, vni: i.value }] : [];
  });
  const base = (v: Decimal | undefined) => (v && !v.isZero() ? v : new Decimal(1));
  const bT = base(pairs[0]?.tcgf);
  const bV = base(pairs[0]?.vni);
  return pairs.map((p) => ({
    dateInt: p.dateInt,
    tcgfPct: p.tcgf.div(bT).minus(1).times(100),
    vnindexPct: p.vni.div(bV).minus(1).times(100),
  }));
}
