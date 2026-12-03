import { BusinessDate } from '@fundcore/kernel';

/** = getLastWorkingDayOfQuarter (chỉ bỏ T7/CN, không tính lễ – như finsupport) */
export function lastWeekdayOfQuarter(year: number, quarter: number): BusinessDate {
  let d = new Date(Date.UTC(year, quarter * 3, 0));
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d = new Date(d.getTime() - 86400000);
  return BusinessDate.fromDateInt(d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate());
}

export interface YmRow {
  readonly year: number;
  readonly month: number;
}

/** = getAssetStructureData.filterLatestByQuarter: mỗi (năm, quý) giữ tháng cuối quý nếu có, không thì tháng lớn nhất; quý chưa kết thúc của năm hiện tại bị loại */
export function filterLatestByQuarter<T extends YmRow>(rows: readonly T[], today: BusinessDate): T[] {
  const curYear = Number(today.iso.slice(0, 4));
  const desired = new Map<string, number>();
  for (let q = 1; q <= 4; q++)
    if (today.compare(lastWeekdayOfQuarter(curYear, q)) >= 0) desired.set(`${curYear}-${q}`, q * 3);
  const maxM = new Map<string, number>();
  const hasDesired = new Set<string>();
  for (const r of rows) {
    if (!r.year || !r.month) continue;
    const q = Math.ceil(r.month / 3);
    const key = `${r.year}-${q}`;
    if (r.year === curYear) {
      if (!desired.has(key)) continue;
    } else desired.set(key, q * 3);
    if (r.month > q * 3) continue;
    if (desired.get(key) === r.month) hasDesired.add(key);
    if (!maxM.has(key) || r.month > (maxM.get(key) ?? 0)) maxM.set(key, r.month);
  }
  return rows.filter((r) => {
    if (!r.year || !r.month) return false;
    const key = `${r.year}-${Math.ceil(r.month / 3)}`;
    const d = desired.get(key);
    if (d) return hasDesired.has(key) ? r.month === d : maxM.get(key) === r.month;
    return maxM.get(key) === r.month;
  });
}

/** = getAssetScope: 4 quý kết thúc tại (year, quarter), tăng dần */
export function fourQuarterEnds(year: number, quarter: number): { year: number; quarter: number }[] {
  const out: { year: number; quarter: number }[] = [];
  let y = year;
  let q = quarter;
  for (let i = 0; i < 4; i++) {
    out.unshift({ year: y, quarter: q });
    q--;
    if (q === 0) {
      q = 4;
      y--;
    }
  }
  return out;
}

/** = getAssetScope.filterLatestByQuarter: chỉ giữ năm year/year−1, loại quý chưa kết thúc của năm hiện tại */
export function assetScopeKeep(rowYear: number, rowQuarter: number, year: number, today: BusinessDate): boolean {
  if (rowYear !== year && rowYear !== year - 1) return false;
  const curYear = Number(today.iso.slice(0, 4));
  if (rowYear === curYear && today.compare(lastWeekdayOfQuarter(curYear, rowQuarter)) < 0) return false;
  return true;
}
