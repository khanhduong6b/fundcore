import { Decimal } from '@fundcore/kernel';
import { describe, expect, it } from 'vitest';
import { tcifPeriod } from '../../src/reporting/application/tcif/investment-activities.report';
import { investmentActivities, tcifCdtsValues } from '../../src/reporting/domain/tcif/investment-activities';

const b = (a: string, cd: number, cc = 0, od = 0, oc = 0) => ({
  AccountNumber: a,
  ClosingDebitAmount: cd,
  ClosingCreditAmount: cc,
  OpeningDebitAmount: od,
  OpeningCreditAmount: oc,
});
const j = (a: string, c: string, d: number, cr = 0, obj = '') => ({
  AccountNumber: a,
  CorrespondingAccountNumber: c,
  DebitAmount: d,
  CreditAmount: cr,
  AccountObjectCode: obj,
});

const canDoi = [
  b('112', 1000),
  b('1281', 500),
  b('121', 7000, 100),
  b('121114', 200),
  b('13182', 50),
  b('1311', 30),
  b('13181', 20),
  b('3311', 0, 40),
  b('3371', 0, 10),
  b('41111', 0, 8_000_000),
  b('411', 0, 0, 0, 8_000_000),
  b('421', 0, 0, 0, 300),
];

describe('F2 TCIF investment activities (getData)', () => {
  it('CĐTS D1–D29', () => {
    const v = tcifCdtsValues(canDoi);
    expect(v.get('D1')?.toFixed()).toBe('1500');
    expect(v.get('D6')?.toFixed()).toBe('6900'); // 7000 + 100 − 200
    expect(v.get('D4')?.toFixed()).toBe('7100');
    expect(v.get('D14')?.toFixed()).toBe('8700'); // 1500+7100+50+30+20
    expect(v.get('D18')?.toFixed()).toBe('10');
    expect(v.get('D26')?.toFixed()).toBe('50');
    expect(v.get('D27')?.toFixed()).toBe('8650');
    expect(v.get('D28')?.toFixed()).toBe('800');
    expect(v.get('D29')?.toFixed()).toBe('10.8125');
  });

  it('KQHĐ, danh mục, chỉ tiêu khác (tháng)', () => {
    const nhatKy = [
      j('5111', '9111', 100),
      j('51131', '9111', 40),
      j('9111', '51132', 5),
      j('63111', '9111', 0, 12),
      j('63121', '9111', 0, 6),
      j('9112', '4212', 25),
      j('42141', '11211', 3),
      j('121111', '3311', 1000, 0, 'VSD-BH'),
    ];
    const r = investmentActivities({
      reportType: 'month',
      canDoi,
      prevCanDoi: [b('411', 0, 0, 0, 7_000_000)],
      nhatKy,
      accNhatKy: [...nhatKy, j('5111', '9111', 50)],
      inventory: [
        { InventoryItemCode: 'AAA', InventoryItemName: 'Cty A', ExitsQuantity: 100 },
        { InventoryItemCode: 'BBB', InventoryItemName: 'Cty B', ExitsQuantity: 10 },
      ],
      prices: new Map([['AAA', new Decimal(20)]]),
      prevReport: { kqhd: { D31: { value: 8_000_000 }, D7: { value: 9 } }, other: { I1: { now: 0.5 } } },
      samePeriodLastYear: { cdts: { D27: { value: 4325 } } },
      endLastYear: { cdts: { D27: { value: 7_500_000 } } },
    });
    const k = new Map(r.kqhd.map((x) => [x.key, x]));
    expect(k.get('D4')?.value.toFixed()).toBe('35');
    expect(k.get('D1')?.value.toFixed()).toBe('135');
    expect(k.get('D1')?.accValue.toFixed()).toBe('185');
    expect(k.get('D6')?.value.toFixed()).toBe('18');
    expect(k.get('D21')?.value.toFixed()).toBe('117');
    expect(k.get('D25')?.value.toFixed()).toBe('142');
    expect(k.get('D29')?.value.toFixed()).toBe('-3');
    expect(k.get('D26')?.value.toFixed()).toBe('8000300');
    expect(k.get('D26')?.prevValue.toFixed()).toBe('7000000');
    expect(k.get('D26')?.accValue.toFixed()).toBe('7500000');
    expect(k.get('D31')?.value.toFixed()).toBe('8000439');
    expect(k.get('D7')?.prevValue.toFixed()).toBe('9');
    const c = new Map(r.cdts.map((x) => [x.key, x]));
    expect(c.get('D27')?.changePct?.toFixed()).toBe('200');
    expect(c.get('D1')?.changePct).toBeNull();
    expect(r.totalIII.toFixed()).toBe('3600'); // 2000 + 50 + 20 + 30 + 1500
    expect(r.missingPrices).toEqual(['BBB']);
    expect(r.portfolios[0]?.rate.toFixed(4)).toBe('0.5556');
    const o = new Map(r.other.map((x) => [x.key, x]));
    // tsRongTB = (8000439 + 8000000)/2 ; I1 = 12 / tb × 12
    expect(o.get('I1')?.now.toFixed(10)).toBe(new Decimal(12).div(8000219.5).times(12).toFixed(10));
    expect(o.get('I1')?.prev.toFixed()).toBe('0.5');
    expect(o.get('I9')?.now.toFixed(10)).toBe(new Decimal(1000).div(16000439).times(12).toFixed(10));
    expect(o.get('II32')?.now.toFixed()).toBe('800');
    expect(o.get('II4')?.now.toFixed()).toBe('100');
  });

  it('năm: D8–D11, D19/D20, D22–D24, D32/D33, I10, II7 (getData sau tái cấu trúc, tcam = main)', () => {
    const nhatKy = [
      j('5111', '9111', 100),
      j('63121', '9111', 0, 6),
      j('63122', '9111', 0, 4),
      j('63121', '33122', 2),
      j('5114', '9111', 70),
      j('9111', '63214', 20),
      j('9112', '4212', 25),
      j('4212', '9112', 5),
      j('63182', '9111', 0, 3),
      j('63183', '9111', 0, 2),
    ];
    const r = investmentActivities({
      reportType: 'year',
      canDoi,
      prevCanDoi: [],
      nhatKy,
      accNhatKy: nhatKy,
      inventory: [],
      prices: new Map(),
      prevReport: { kqhd: { D31: { value: 7_000_000 }, D26: { value: 999 } }, other: { II31: { now: 123 } } },
      samePeriodLastYear: null,
      endLastYear: null,
    });
    const k = new Map(r.kqhd.map((x) => [x.key, x]));
    const v = (key: string) => k.get(key)?.value.toFixed();
    expect([v('D8'), v('D9'), v('D11'), v('D10')]).toEqual(['10', '2', '4', '4']);
    expect([v('D20'), v('D19'), v('D6')]).toEqual(['5', '5', '15']);
    expect([v('D23'), v('D24'), v('D22'), v('D21'), v('D25'), v('D27')]).toEqual([
      '50',
      '20',
      '70',
      '85',
      '155',
      '155',
    ]);
    expect(v('D31')).toBe('8000455');
    // D26 kỳ trước lấy từ CanDoi kỳ trước, không lấy bản lưu
    expect(k.get('D26')?.prevValue.toFixed()).toBe('0');
    expect(k.get('D31')?.prevValue.toFixed()).toBe('7000000');
    expect(v('D32')).toBe('1000455');
    const avg = new Decimal(8_000_455).plus(7_000_000).div(2);
    expect(k.get('D33')?.value.toFixed(10)).toBe(new Decimal(100_045_500).div(avg).toFixed(10));
    const o = new Map(r.other.map((x) => [x.key, x]));
    expect(o.get('I10')?.now.toFixed(10)).toBe(new Decimal(170).div(avg).toFixed(10)); // mẫu số năm = 1
    expect(o.get('II7')?.now.toFixed()).toBe('10000.56875');
    expect(o.get('II31')?.prev.toFixed()).toBe('123');
    expect(o.get('II6')?.prev.toFixed()).toBe('0');
  });

  it('kỳ trước / cùng kỳ (getReportRangeWithPrevious)', () => {
    const m = tcifPeriod('month', 2026, 1, 0);
    expect(m.prevFilter).toEqual({ reportType: 'month', year: '2025', month: '12' });
    expect(m.prevToDate).toBe('2025-12-31');
    expect(m.endDate).toBe('2026-01-31');
    const q = tcifPeriod('quarter', 2026, 0, 1);
    expect(q.prevFilter).toEqual({ reportType: 'quarter', year: '2025', quarter: '4' });
    expect(q.prevFromDate).toBe('2025-10-01');
    expect(q.prevYearFilter.quarter).toBe('1');
    expect(tcifPeriod('year', 2026, 0, 0).prevFilter).toEqual({ reportType: 'year', year: '2025' });
  });
});
