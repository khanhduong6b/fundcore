import { Decimal } from '@fundcore/kernel';
import type { KqhdkdMonth } from './kqhdkd';

/** C7 – TCAMReportController.getBalanceSheet1125 (tcam_qlts_balance_sheets) + C4 renderChartROEAndROA */
const Z = new Decimal(0);
type Row = Readonly<Record<string, unknown>>;
const num = (v: unknown): Decimal => {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return Z;
  const s = String(v).trim();
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : Z;
};
const isoParts = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return { y: y as number, m: m as number, d: d as number };
};

export const BS_ASSET_ITEMS = ['110', '120', '130', '210', '220', '250'] as const;
export const BS_CAPITAL_ITEMS = ['300', '400'] as const;
export const BS_ASSET_SCOPE_ITEMS = ['400', '270'] as const;
export const BS_SPOTLIGHT_ITEMS = ['110', '120', '130', '210', '220', '250', '270', '300', '310', '400'] as const;

/** ngày làm việc cuối (T2–T6, không tính lễ) của quý → ISO */
export function lastWorkingDayOfQuarter(year: number, quarter: number): string {
  const d = new Date(Date.UTC(year, quarter * 3, 0));
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

const ym = (r: Row) => ({ y: String(r.year ?? ''), m: Number(r.month) });

/** Giữ mọi bản ghi của tháng lớn nhất mỗi năm; năm hiện tại bỏ tháng ≥ tháng hiện tại (khi tháng hiện tại > 1). */
export function filterLatestByYear<T extends Row>(rows: readonly T[], todayIso: string): T[] {
  const t = isoParts(todayIso);
  const curY = String(t.y);
  const max = new Map<string, number>();
  for (const r of rows) {
    const { y, m } = ym(r);
    if (!y || !m) continue;
    if (y === curY && t.m > 1 && m >= t.m) continue;
    if (!max.has(y) || m > (max.get(y) as number)) max.set(y, m);
  }
  return rows.filter((r) => {
    const { y, m } = ym(r);
    return !!y && !!m && max.get(y) === m;
  });
}

/** Giữ bản ghi ở tháng cuối quý (thiếu thì tháng lớn nhất trong quý); năm hiện tại chỉ các quý đã qua ngày làm việc cuối. */
export function filterLatestByQuarter<T extends Row>(rows: readonly T[], todayIso: string): T[] {
  const t = isoParts(todayIso);
  const curY = String(t.y);
  const maxM = new Map<string, number>();
  const desired = new Map<string, number>();
  const hasDesired = new Set<string>();
  for (let q = 1; q <= 4; q++) if (todayIso >= lastWorkingDayOfQuarter(t.y, q)) desired.set(`${curY}-${q}`, q * 3);
  for (const r of rows) {
    const { y, m } = ym(r);
    if (!y || !m) continue;
    const q = Math.ceil(m / 3);
    const key = `${y}-${q}`;
    const qEnd = q * 3;
    if (y === curY) {
      if (!desired.has(key)) continue;
    } else desired.set(key, qEnd);
    if (m > qEnd) continue;
    if (desired.get(key) === m) hasDesired.add(key);
    if (!maxM.has(key) || m > (maxM.get(key) as number)) maxM.set(key, m);
  }
  return rows.filter((r) => {
    const { y, m } = ym(r);
    if (!y || !m) return false;
    const key = `${y}-${Math.ceil(m / 3)}`;
    const dm = desired.get(key);
    if (dm) return hasDesired.has(key) ? m === dm : maxM.get(key) === m;
    return maxM.get(key) === m;
  });
}

export interface BalanceSheet1125 {
  readonly dataTaiSan: Row[];
  readonly dataNguonVon: Row[];
  readonly dataAssetScope: Row[];
  readonly dataFinancialSpotlight: Row[];
}

/**
 * toMonth = getBalanceSheet1125ToMonth (finsupport main 15bce0576): năm lớn nhất trong `years` chỉ giữ tháng ≤ toMonth,
 * các năm khác giữ nguyên; phần lọc còn lại giống getBalanceSheet1125.
 */
export function balanceSheet1125(
  rawAll: readonly Row[],
  todayIso: string,
  toMonth?: { years: readonly number[]; month: number },
): BalanceSheet1125 {
  const maxYear = toMonth ? Math.max(...toMonth.years) : 0;
  const raw = toMonth
    ? rawAll.filter((r) => {
        if (Number(r.year) !== maxYear) return true;
        const m = Number(r.month);
        return Number.isFinite(m) && m <= toMonth.month;
      })
    : rawAll;
  const pick = (items: readonly string[]) => raw.filter((r) => items.includes(String(r.ItemNo ?? '')));
  return {
    dataTaiSan: filterLatestByYear(pick(BS_ASSET_ITEMS), todayIso),
    dataNguonVon: filterLatestByYear(pick(BS_CAPITAL_ITEMS), todayIso),
    dataAssetScope: filterLatestByQuarter(pick(BS_ASSET_SCOPE_ITEMS), todayIso),
    dataFinancialSpotlight: filterLatestByYear(pick(BS_SPOTLIGHT_ITEMS), todayIso),
  };
}

/** "2026,2025, 2024" → [2026, 2025, 2024] */
export const parseYears = (v: unknown): number[] =>
  String(v ?? '')
    .split(',')
    .map((x) => Number(x))
    .filter((x) => Number.isInteger(x) && x > 0);

// ---- ROAE / ROAA (renderChartROEAndROA) ----

export interface YearQuarter {
  readonly year: number; // allow-number: năm
  readonly quarter: number; // allow-number: quý
}

/** 4 quý đã kết thúc gần nhất (tháng không chia hết 3 → bắt đầu từ quý trước) */
export function last4CompletedQuarters(year: number, month: number): YearQuarter[] {
  let q = month % 3 === 0 ? Math.ceil(month / 3) : Math.ceil(month / 3) - 1;
  let y = year;
  if (q <= 0) {
    q = 4;
    y = year - 1;
  }
  const out: YearQuarter[] = [];
  for (let i = 0; i < 4; i++) {
    out.unshift({ year: y, quarter: q });
    q--;
    if (q <= 0) {
      q = 4;
      y--;
    }
  }
  return out;
}

/** finsupport Number(r.CloseAmount || r.Amount || r.Value || 0): giá trị "truthy" đầu tiên */
const firstTruthy = (r: Row) => {
  for (const k of ['CloseAmount', 'Amount', 'Value']) {
    const v = num(r[k]);
    if (!v.isZero()) return v;
  }
  return Z;
};

/** = mapByQuarter: giá trị ItemNo theo quý, ưu tiên tháng cuối quý, không thì tháng lớn nhất */
export function mapByQuarter(rows: readonly Row[], itemNo: string): Map<string, Decimal> {
  const byQ = new Map<string, Decimal>();
  const maxM = new Map<string, number>();
  const hasEnd = new Set<string>();
  for (const r of rows) {
    if (String(r.ItemNo ?? '') !== itemNo) continue;
    const y = Number(r.year || r.Year || r.YEAR || 0);
    const m = Number(r.month || r.Month || r.MONTH || r.Period || 0);
    if (!m || !y) continue;
    const q = Math.ceil(m / 3);
    const key = `${y}-Q${q}`;
    const v = firstTruthy(r);
    if (m === q * 3) {
      hasEnd.add(key);
      byQ.set(key, v);
      maxM.set(key, m);
      continue;
    }
    if (hasEnd.has(key)) continue;
    if (!maxM.has(key) || m > (maxM.get(key) as number)) {
      maxM.set(key, m);
      byQ.set(key, v);
    }
  }
  return byQ;
}

export interface RoaeRoaaRow {
  readonly label: string;
  readonly year: number; // allow-number: năm
  readonly quarter: number; // allow-number: quý
  readonly profit: Decimal;
  readonly avgEquity: Decimal;
  readonly avgAsset: Decimal;
  /** % */
  readonly roae: Decimal;
  readonly roaa: Decimal;
}

/**
 * ROAE/ROAA 4 quý gần nhất: LN sau thuế quý (Σ loiNhuanTT − thue tháng) / bình quân VCSH (400) / tổng TS (270) đầu–cuối quý.
 * Quý đầu (hoặc quý trước thiếu số liệu) dùng chính số dư quý hiện tại làm số đầu kỳ, như finsupport.
 */
export function roaeRoaa(
  year: number, // allow-number: năm
  month: number, // allow-number: tháng
  curYearMonths: readonly KqhdkdMonth[],
  prevYearMonths: readonly KqhdkdMonth[],
  dataAssetScope: readonly Row[],
): { rows: RoaeRoaaRow[]; nearest: YearQuarter } {
  const quarters = last4CompletedQuarters(year, month);
  const inQ = (y: number, m: number) => quarters.some((x) => x.year === y && x.quarter === Math.ceil(m / 3));
  const profit = new Map<string, Decimal>();
  const add = (y: number, r: KqhdkdMonth) => {
    if (!r.month || !inQ(y, r.month)) return;
    const key = `${y}-Q${Math.ceil(r.month / 3)}`;
    profit.set(key, (profit.get(key) ?? Z).plus(r.loiNhuanTT.minus(r.thue)));
  };
  for (const r of curYearMonths) add(year, r);
  for (const r of prevYearMonths) add(year - 1, r);
  const eq = mapByQuarter(dataAssetScope, '400');
  const as = mapByQuarter(dataAssetScope, '270');
  const keys = quarters.map((x) => `${x.year}-Q${x.quarter}`);
  const nz = (v: Decimal | undefined) => (v && !v.isZero() ? v : undefined);
  const rows = quarters.map((x, i) => {
    const key = keys[i] as string;
    const prev = i > 0 ? (keys[i - 1] as string) : null;
    const p = profit.get(key) ?? Z;
    const curEq = eq.get(key) ?? Z;
    const prevEq = prev ? (nz(eq.get(prev)) ?? curEq) : curEq;
    const curA = as.get(key) ?? Z;
    const prevA = prev ? (nz(as.get(prev)) ?? curA) : curA;
    const avgEquity = curEq.plus(prevEq).div(2);
    const avgAsset = curA.plus(prevA).div(2);
    return {
      label: `Q${x.quarter}/${x.year}`,
      year: x.year,
      quarter: x.quarter,
      profit: p,
      avgEquity,
      avgAsset,
      roae: avgEquity.isZero() ? Z : p.div(avgEquity).times(100),
      roaa: avgAsset.isZero() ? Z : p.div(avgAsset).times(100),
    };
  });
  return { rows, nearest: quarters[quarters.length - 1] as YearQuarter };
}

// ---- Biểu đồ quy mô TS/VCSH (theo quý) & cơ cấu TS/NV (theo năm) ----

/** nameMap finsupport (nhãn mặc định khi bản ghi không có ItemName) */
export const BS_ITEM_NAMES: Readonly<Record<string, string>> = {
  '110': 'Tiền và tương đương tiền',
  '120': 'Các khoản đầu tư tài chính ngắn hạn',
  '130': 'Các khoản phải thu ngắn hạn',
  '210': 'Các khoản đầu tư tài chính dài hạn',
  '220': 'Các khoản phải thu dài hạn',
  '250': 'Tài sản cố định',
  '400': 'Vốn chủ sỡ hữu',
  '300': 'Tổng nợ',
  '270': 'Tổng tài sản',
};

export interface StackChart {
  readonly labels: string[];
  readonly datasets: { itemNo: string; label: string; data: Decimal[] }[];
}

const monthOfRow = (r: Row): number | null => {
  for (const k of ['month', 'Month', 'MONTH', 'Period']) if (r[k]) return Number(r[k]);
  if (typeof r.date === 'string') {
    const parts = r.date.split('/');
    if (parts.length === 3) return Number(parts[1]);
  }
  return null;
};
const closeAmount = (r: Row) => num(r.CloseAmount || 0);

/** = buildStackDataByQuarter: bỏ quý sau kỳ báo cáo (quý chưa đóng cũng bỏ), cộng CloseAmount theo ItemNo, lấy 4 quý cuối */
export function stackByQuarter(
  rows: readonly Row[],
  itemNos: readonly string[],
  reportYear: number, // allow-number: năm
  reportMonth: number, // allow-number: tháng
): StackChart {
  if (rows.length === 0) return { labels: [], datasets: [] };
  const rq = Math.ceil(reportMonth / 3);
  const closed = reportMonth % 3 === 0;
  const qm = new Map<string, { year: number; quarter: number; items: Map<string, Decimal> }>();
  const names = new Map<string, string>();
  for (const r of rows) {
    const y = Number(r.year);
    const m = monthOfRow(r);
    if (!y || !m) continue;
    const q = Math.ceil(m / 3);
    if (y > reportYear || (y === reportYear && (closed ? q > rq : q >= rq))) continue;
    const key = `${y} Q${q}`;
    const e = qm.get(key) ?? { year: y, quarter: q, items: new Map<string, Decimal>() };
    qm.set(key, e);
    const it = String(r.ItemNo ?? '');
    e.items.set(it, (e.items.get(it) ?? Z).plus(closeAmount(r)));
    if (r.ItemNo && r.ItemName) names.set(it, String(r.ItemName));
  }
  const last4 = [...qm.entries()]
    .map(([key, v]) => ({ key, ...v }))
    .sort((a, b) => a.year * 10 + a.quarter - (b.year * 10 + b.quarter))
    .slice(-4);
  return {
    labels: last4.map((x) => x.key),
    datasets: itemNos.map((itemNo) => ({
      itemNo,
      label: names.get(itemNo) || BS_ITEM_NAMES[itemNo] || '',
      data: last4.map((q) => q.items.get(itemNo) ?? Z),
    })),
  };
}

/** = buildStackData (renderChartCoCauTSVaCoCauNguonVon): cộng CloseAmount theo năm × ItemNo, nhãn năm sắp tăng */
export function stackByYear(rows: readonly Row[], itemNos: readonly string[]): StackChart {
  if (rows.length === 0) return { labels: [], datasets: [] };
  const ym2 = new Map<string, Map<string, Decimal>>();
  const names = new Map<string, string>();
  for (const r of rows) {
    const y = String(r.year ?? '') || 'N/A';
    const e = ym2.get(y) ?? new Map<string, Decimal>();
    ym2.set(y, e);
    const it = String(r.ItemNo ?? '');
    e.set(it, (e.get(it) ?? Z).plus(closeAmount(r)));
    if (r.ItemNo && r.ItemName) names.set(it, String(r.ItemName));
  }
  const labels = [...ym2.keys()].sort();
  return {
    labels,
    datasets: itemNos.map((itemNo) => ({
      itemNo,
      label: names.get(itemNo) || BS_ITEM_NAMES[itemNo] || '',
      data: labels.map((y) => ym2.get(y)?.get(itemNo) ?? Z),
    })),
  };
}
