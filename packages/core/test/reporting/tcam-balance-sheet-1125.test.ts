import { Decimal } from '@fundcore/kernel';
import { describe, expect, it } from 'vitest';
import {
  balanceSheet1125,
  filterLatestByQuarter,
  filterLatestByYear,
  last4CompletedQuarters,
  lastWorkingDayOfQuarter,
  mapByQuarter,
  roaeRoaa,
  stackByQuarter,
  stackByYear,
} from '../../src/reporting/domain/tcam/balance-sheet-1125';
import type { KqhdkdMonth } from '../../src/reporting/domain/tcam/kqhdkd';

const r = (year: number, month: number, ItemNo: string, CloseAmount: number) => ({ year, month, ItemNo, CloseAmount });

describe('C7 CĐKT 1125 (getBalanceSheet1125)', () => {
  it('tháng mới nhất mỗi năm; năm hiện tại bỏ tháng ≥ tháng hiện tại', () => {
    const rows = [r(2025, 11, '110', 1), r(2025, 12, '110', 2), r(2026, 10, '110', 3), r(2026, 12, '110', 4)];
    expect(filterLatestByYear(rows, '2026-11-15').map((x) => x.CloseAmount)).toEqual([2, 3]);
  });
  it('ngày làm việc cuối quý', () => {
    expect(lastWorkingDayOfQuarter(2026, 1)).toBe('2026-03-31');
    expect(lastWorkingDayOfQuarter(2025, 2)).toBe('2025-06-30');
    expect(lastWorkingDayOfQuarter(2026, 4)).toBe('2026-12-31');
    expect(lastWorkingDayOfQuarter(2024, 3)).toBe('2024-09-30');
    expect(lastWorkingDayOfQuarter(2023, 4)).toBe('2023-12-29');
  });
  it('theo quý: ưu tiên tháng cuối quý, năm hiện tại chỉ quý đã kết thúc', () => {
    const rows = [
      r(2025, 2, '400', 1),
      r(2025, 3, '400', 2),
      r(2025, 4, '400', 3),
      r(2025, 5, '400', 4),
      r(2026, 9, '400', 5),
      r(2026, 11, '400', 6),
    ];
    expect(filterLatestByQuarter(rows, '2026-12-03').map((x) => x.CloseAmount)).toEqual([2, 4, 5]);
    const bs = balanceSheet1125([...rows, r(2026, 11, '999', 1)], '2026-12-03');
    expect(bs.dataNguonVon.map((x) => x.CloseAmount)).toEqual([4, 6]);
    expect(bs.dataTaiSan).toEqual([]);
  });
  it('4 quý đã kết thúc', () => {
    expect(last4CompletedQuarters(2026, 11)).toEqual([
      { year: 2025, quarter: 4 },
      { year: 2026, quarter: 1 },
      { year: 2026, quarter: 2 },
      { year: 2026, quarter: 3 },
    ]);
    expect(last4CompletedQuarters(2026, 2).at(-1)).toEqual({ year: 2025, quarter: 4 });
    expect(last4CompletedQuarters(2026, 6).at(-1)).toEqual({ year: 2026, quarter: 2 });
  });
  it('mapByQuarter: CloseAmount 0 → Amount (|| như finsupport)', () => {
    const m = mapByQuarter([{ year: 2026, month: 3, ItemNo: '270', CloseAmount: 0, Amount: 7 }], '270');
    expect(m.get('2026-Q1')?.toFixed()).toBe('7');
  });
  it('ROAE/ROAA: LNST quý / bình quân đầu–cuối quý', () => {
    const mk = (month: number, ln: number, thue: number): KqhdkdMonth => ({
      month,
      doanhThu: new Decimal(0),
      chiPhi: new Decimal(0),
      thue: new Decimal(thue),
      loiNhuanTT: new Decimal(ln),
      chiPhiDetail: {},
      doanhThuDetail: {},
    });
    const cur = [mk(1, 10, 1), mk(2, 10, 1), mk(3, 10, 1), mk(4, 5, 0)];
    const prev = [mk(12, 20, 0)];
    const scope = [r(2025, 12, '400', 100), r(2025, 12, '270', 200), r(2026, 3, '400', 140), r(2026, 3, '270', 300)];
    const { rows, nearest } = roaeRoaa(2026, 5, cur, prev, scope);
    expect(nearest).toEqual({ year: 2026, quarter: 1 });
    expect(rows.map((x) => x.label)).toEqual(['Q2/2025', 'Q3/2025', 'Q4/2025', 'Q1/2026']);
    const q4 = rows[2];
    // Q4/2025: quý trước thiếu số dư → đầu kỳ = cuối kỳ
    expect(q4?.roae.toFixed()).toBe('20');
    expect(q4?.roaa.toFixed()).toBe('10');
    const q1 = rows[3];
    expect(q1?.profit.toFixed()).toBe('27');
    expect(q1?.avgEquity.toFixed()).toBe('120');
    expect(q1?.roae.toFixed()).toBe('22.5');
    expect(q1?.roaa.toFixed()).toBe('10.8');
  });
});

describe('C4 quy mô TS/VCSH & cơ cấu TS/NV', () => {
  it('ToMonth: năm lớn nhất cắt đến tháng, năm khác giữ', () => {
    const rows = [r(2026, 9, '400', 1), r(2026, 10, '400', 2), r(2025, 12, '400', 3)];
    const bs = balanceSheet1125(rows, '2026-12-03', { years: [2026, 2025], month: 9 });
    expect(bs.dataNguonVon.map((x) => x.CloseAmount)).toEqual([1, 3]);
  });
  it('stackByQuarter: bỏ quý chưa đóng của kỳ báo cáo, 4 quý cuối', () => {
    const rows = [
      r(2025, 3, '400', 1),
      r(2025, 6, '400', 2),
      r(2025, 9, '400', 3),
      r(2025, 12, '400', 4),
      r(2026, 3, '400', 5),
      r(2026, 3, '270', 9),
      r(2026, 6, '400', 6),
    ];
    const c = stackByQuarter(rows, ['400', '270'], 2026, 5);
    expect(c.labels).toEqual(['2025 Q2', '2025 Q3', '2025 Q4', '2026 Q1']);
    expect(c.datasets[0]?.label).toBe('Vốn chủ sỡ hữu');
    expect(c.datasets[1]?.data.map((x) => x.toFixed())).toEqual(['0', '0', '0', '9']);
    expect(stackByQuarter(rows, ['400'], 2026, 6).labels.at(-1)).toBe('2026 Q2');
  });
  it('stackByYear: cộng theo năm, ItemName ưu tiên', () => {
    const c = stackByYear([{ ...r(2025, 12, '110', 2), ItemName: 'Tiền' }, r(2024, 12, '110', 1)], ['110', '120']);
    expect(c.labels).toEqual(['2024', '2025']);
    expect(c.datasets[0]?.label).toBe('Tiền');
    expect(c.datasets[1]?.data.map((x) => x.toFixed())).toEqual(['0', '0']);
  });
});
