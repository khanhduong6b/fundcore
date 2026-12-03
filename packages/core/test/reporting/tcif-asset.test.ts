import { BusinessDate } from '@fundcore/kernel';
import { describe, expect, it } from 'vitest';
import {
  assetScopeKeep,
  filterLatestByQuarter,
  fourQuarterEnds,
  lastWeekdayOfQuarter,
} from '../../src/reporting/domain/tcif/asset-structure';

describe('TCIF asset structure / scope', () => {
  it('ngày T2–T6 cuối quý', () => {
    expect(lastWeekdayOfQuarter(2026, 1).iso).toBe('2026-03-31');
    expect(lastWeekdayOfQuarter(2025, 3).iso).toBe('2025-09-30');
    expect(lastWeekdayOfQuarter(2026, 2).iso).toBe('2026-06-30');
    expect(lastWeekdayOfQuarter(2024, 3).iso).toBe('2024-09-30');
    expect(lastWeekdayOfQuarter(2023, 4).iso).toBe('2023-12-29');
  });
  it('lọc tháng cuối quý / tháng lớn nhất, bỏ quý chưa xong năm hiện tại', () => {
    const today = BusinessDate.parse('2026-05-10');
    const rows = [
      { year: 2025, month: 10 },
      { year: 2025, month: 11 },
      { year: 2026, month: 2 },
      { year: 2026, month: 3 },
      { year: 2026, month: 4 },
    ];
    expect(filterLatestByQuarter(rows, today)).toEqual([
      { year: 2025, month: 11 },
      { year: 2026, month: 3 },
    ]);
  });
  it('4 quý + giữ/bỏ', () => {
    expect(fourQuarterEnds(2026, 1).map((q) => `${q.year}Q${q.quarter}`)).toEqual([
      '2025Q2',
      '2025Q3',
      '2025Q4',
      '2026Q1',
    ]);
    const today = BusinessDate.parse('2026-03-15');
    expect(assetScopeKeep(2026, 1, 2026, today)).toBe(false);
    expect(assetScopeKeep(2025, 4, 2026, today)).toBe(true);
  });
});
