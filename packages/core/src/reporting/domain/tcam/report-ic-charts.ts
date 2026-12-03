import { Decimal } from '@fundcore/kernel';
import type { LegacyNav } from '../../../integration';
import type { PortfolioByMonthResult, PortfolioByMonthRow } from '../shared/portfolio-by-month';
import type { KqhdkdData } from './kqhdkd';
import { revenueBreakdown } from './report-ic-kqhdkd';

const Z = new Decimal(0);
const BILLION = new Decimal(1e9);
const toBillion = (v: Decimal) => v.div(BILLION);

export interface RevenueCompareRow {
  readonly label: string;
  /** tỷ đồng, tháng báo cáo */
  readonly cur: Decimal;
  /** tỷ đồng, cùng tháng năm trước */
  readonly prev: Decimal;
}

/** = renderChartDoanhThuKD: nhãn theo thứ tự (giảm dần) của tháng hiện tại, ghép giá trị cùng kỳ năm trước theo nhãn */
export function doanhThuKdCompare(cur: KqhdkdData['doanhThu'], prev: KqhdkdData['doanhThu']): RevenueCompareRow[] {
  const c = revenueBreakdown(cur);
  const pMap = new Map(revenueBreakdown(prev).map((x) => [x.label, x.value]));
  return c.map((x) => ({ label: x.label, cur: x.value, prev: pMap.get(x.label) ?? Z }));
}

/** = renderChartDanhMucDauTuChungKhoan (donut): mã + GTTT danh mục tự doanh ngày cuối tháng; tổng (tỷ) làm nhãn giữa */
export function portfolioDonut(rows: readonly PortfolioByMonthRow[]): {
  slices: { symbol: string; marketValue: Decimal }[];
  totalBillion: Decimal;
} {
  const slices = rows.map((r) => ({ symbol: r.itemCode, marketValue: r.marketValue }));
  const total = slices.reduce((a, s) => a.plus(s.marketValue), Z);
  return { slices, totalBillion: toBillion(total) };
}

export interface BookFairRow {
  readonly month: number;
  readonly label: string;
  readonly bookValue: Decimal;
  readonly fairValue: Decimal;
}

/** = GTHL so với GTSS: tháng 1..month, bỏ tháng tổng vốn và GTTT cùng = 0; đơn vị tỷ */
export function bookVsFair(
  results: readonly { month: number; summary: PortfolioByMonthResult['summary'] }[],
): BookFairRow[] {
  return [...results]
    .sort((a, b) => a.month - b.month)
    .filter((r) => !(r.summary.totalCost.isZero() && r.summary.totalMarketValue.isZero()))
    .map((r) => ({
      month: r.month,
      label: `T${r.month}`,
      bookValue: toBillion(r.summary.totalCost),
      fairValue: toBillion(r.summary.totalMarketValue),
    }));
}

/** Các tháng (thuộc `year`) có bản ghi TWR của TCAM – trục tháng của biểu đồ so với VN-Index */
export function twrMonths(dateInts: readonly number[], year: number): number[] {
  const s = new Set<number>();
  for (const d of dateInts) if (Math.floor(d / 10000) === year) s.add(Math.floor(d / 100) % 100);
  return [...s].sort((a, b) => a - b);
}

export interface VsIndexRow {
  readonly month: number;
  readonly label: string;
  /** % thay đổi GTTT danh mục so với tháng trước (tháng đầu so với T12 năm trước) */
  readonly tcam: Decimal;
  readonly vnindex: Decimal;
}

/** = renderChartHieuQuaDanhMucDauTuSoVoiVnIndex: % thay đổi so với tháng trước; mẫu = 0 → 0 */
export function tcamVsVnindex(
  months: readonly number[],
  byMonth: ReadonlyMap<number, { fair: Decimal; vnindex: Decimal }>,
  decPrev: { fair: Decimal; vnindex: Decimal },
): VsIndexRow[] {
  const pct = (c: Decimal, p: Decimal) => (p.isZero() ? Z : c.div(p).minus(1).times(100));
  return months.map((m, i) => {
    const cur = byMonth.get(m) ?? { fair: Z, vnindex: Z };
    const prev = i === 0 ? decPrev : (byMonth.get(months[i - 1] as number) ?? { fair: Z, vnindex: Z });
    return { month: m, label: `T${m}`, tcam: pct(cur.fair, prev.fair), vnindex: pct(cur.vnindex, prev.vnindex) };
  });
}

export interface AumRow {
  readonly month: number;
  readonly label: string;
  readonly tc: Decimal;
  readonly cn: Decimal;
  readonly total: Decimal;
}

/** = renderChartAUM (getNavs): tổng NAV khách mã 'TC…' (tổ chức) và 'CN…' (cá nhân) theo tháng ≤ month; bỏ tháng tổng = 0; tỷ */
export function aumByMonth(
  navs: readonly { month: number; data: readonly LegacyNav[] }[],
  month: number,
  year: number,
): AumRow[] {
  const out: AumRow[] = [];
  for (const r of [...navs].filter((x) => x.month <= month).sort((a, b) => a.month - b.month)) {
    if (!r.data.length) continue;
    const sum = (prefix: string) =>
      r.data
        .filter((x) => (x.customerCode || '').toUpperCase().startsWith(prefix))
        .reduce((a, x) => a.plus(new Decimal(x.nav || '0')), Z);
    const tc = sum('TC');
    const cn = sum('CN');
    const total = tc.plus(cn);
    if (total.isZero()) continue;
    out.push({
      month: r.month,
      label: `T${r.month}/${year}`,
      tc: toBillion(tc),
      cn: toBillion(cn),
      total: toBillion(total),
    });
  }
  return out;
}

/** getNavs: số tháng cần lấy (năm hiện tại → đến tháng trước) */
export function navsMaxMonth(year: number, todayIso: string): number {
  const cy = Number(todayIso.slice(0, 4));
  const cm = Number(todayIso.slice(5, 7));
  return year === cy ? cm - 1 : 12;
}
