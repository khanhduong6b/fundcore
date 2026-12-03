import { Decimal } from '@fundcore/kernel';
import { describe, expect, it } from 'vitest';
import {
  lastDayOfMonthInt,
  lastFourQuarters,
  roaRoaeQuarter,
  tcifKqhdkdMonth,
} from '../../src/reporting/domain/tcif/kqhdkd';

const j = (a: string, c: string, v: string) => ({ AccountNumber: a, CorrespondingAccountNumber: c, DebitAmount: v });

describe('TCIF KQHĐKD (getDataKqHdKd)', () => {
  it('tính 4 nhóm doanh thu và lợi nhuận', () => {
    const k = tcifKqhdkdMonth([
      j('5115', '9112', '100'),
      j('9112', '5115', '30'),
      j('5114', '9111', '50'),
      j('9111', '63214', '20'),
      j('5111', '9111', '7'),
      j('51131', '9111', '3'),
      j('51132', '9111', '2'),
      j('9111', '51132', '1'),
      j('9111', '4211', '40'),
      j('4211', '9111', '5'),
      j('9112', '4212', '10'),
      j('4212', '9112', '4'),
    ]);
    expect(k.dauTuCK.toFixed()).toBe('70');
    expect(k.doanhThuBanCK.toFixed()).toBe('30');
    expect(k.coTuc.toFixed()).toBe('7');
    expect(k.laiTienGui.toFixed()).toBe('4');
    expect(k.doanhThu.toFixed()).toBe('111');
    expect(k.loiNhuanTT.toFixed()).toBe('41');
  });
});

describe('TCIF ROAE/ROAA (getDataROAROAEQuy)', () => {
  it('4 quý lùi qua năm', () => {
    expect(lastFourQuarters(2026, 2).map((q) => `${q.year}Q${q.quarter}`)).toEqual([
      '2025Q3',
      '2025Q4',
      '2026Q1',
      '2026Q2',
    ]);
    expect(lastDayOfMonthInt(2026, 0)).toBe(20251231);
    expect(lastDayOfMonthInt(2024, 2)).toBe(20240229);
  });
  it('VCSH/Tổng TS bình quân', () => {
    const b = (dateInt: number, acc: string, d: string, c: string) => ({
      dateInt,
      accountNumber: acc,
      closingDebit: d,
      closingCredit: c,
    });
    const q = { year: 2026, quarter: 1, startMonth: 1, endMonth: 3 };
    const r = roaRoaeQuarter(
      q,
      new Decimal('10'),
      [
        b(20251231, '411', '0', '100'),
        b(20260331, '411', '0', '100'),
        b(20260331, '421', '5', '25'),
        b(20251231, '112', '200', '0'),
        b(20260331, '112', '150', '0'),
        b(20260331, '121', '60', '10'),
      ],
      20251231,
      20260331,
    );
    expect(r.vonChuSoHuuCK.toFixed()).toBe('120');
    expect(r.roae?.toFixed()).toBe(new Decimal(10).div(110).toFixed());
    expect(r.tongTaiSanCK.toFixed()).toBe('200');
    expect(r.roaa?.toFixed()).toBe('0.05');
  });
});
