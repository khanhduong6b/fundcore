import { BusinessDate, Money, toDecimal } from '@fundcore/kernel';
import { describe, expect, it } from 'vitest';
// @ts-expect-error oracle JS thuần (không có .d.ts)
import { legacyFees } from '../../../../tests/golden/legacy/tcam-fees.legacy.mjs';
import { computeFees } from '../../src/reporting';

const rates = {
  profitsHopeRate: toDecimal('0.08'),
  profitsManagementRate: toDecimal('0'),
  managementFeeRate: toDecimal('0.015'),
  resultsBonusRate: toDecimal('0.2'),
};
const d = BusinessDate.parse;

describe('computeFees (port calculateFees)', () => {
  it('tính đúng ví dụ tay: 1 tỷ, 181 ngày', () => {
    const r = computeFees({
      nav: Money.of('1250000000'),
      lines: [{ amount: Money.of('1000000000'), expenseCode: 'NB101', docDate: d('2026-01-05') }],
      rates,
      endDate: d('2026-07-04'),
      roundProfitHopePerLine: false,
    });
    // countDays = 180 + 1 = 181; profitHope = 1e9 × 181/365 × 0,08
    expect(r.lines[0]?.countDays).toBe(181);
    const hope = toDecimal('1000000000').times(181).dividedBy(365).times('0.08');
    expect(r.summary.profitHope.amount.equals(hope)).toBe(true);
    expect(r.summary.totalProfit.toString()).toBe('250000000');
    expect(r.summary.resultFee.amount.equals(toDecimal('250000000').minus(hope).times('0.2'))).toBe(true);
    expect(
      r.summary.managementFee.amount.equals(toDecimal('1000000000').times(181).dividedBy(365).times('0.015')),
    ).toBe(true);
  });
  it('lợi nhuận ≤ 80% kỳ vọng => phí QL = 0; LN vượt âm => phí hiệu suất = 0', () => {
    const r = computeFees({
      nav: Money.of('1010000000'),
      lines: [{ amount: Money.of('1000000000'), expenseCode: 'NB101', docDate: d('2026-01-01') }],
      rates,
      endDate: d('2026-12-31'),
      roundProfitHopePerLine: false,
    });
    expect(r.summary.managementFee.isZero()).toBe(true);
    expect(r.summary.resultFee.isZero()).toBe(true);
  });
  it('thiếu ngày => incomplete (finsupport ra NaN)', () => {
    const r = computeFees({
      nav: Money.of('1'),
      lines: [{ amount: Money.of('1'), expenseCode: 'NB101', docDate: d('2026-01-01') }],
      rates,
      endDate: null,
      roundProfitHopePerLine: true,
    });
    expect(r.incomplete).toBe(true);
  });
  it('khớp oracle float của finsupport (±1 VND) trên 300 bộ dữ liệu ngẫu nhiên', () => {
    let seed = 42;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let i = 0; i < 300; i++) {
      const n = 1 + Math.floor(rnd() * 4);
      const end = d('2026-12-31');
      const cf = Array.from({ length: n }, () => ({
        amount: Math.round((rnd() - 0.15) * 5e9),
        expense_code: rnd() < 0.5 ? 'NB101' : 'NB102',
        docdate: end.addDays(-Math.floor(rnd() * 700)).iso,
      }));
      const nav = Math.round(rnd() * 8e9);
      const r8 = { profitsHopeRate: 0.08, managementfeeRate: 0.015, resultsBonusRate: 0.2 };
      const round = rnd() < 0.5;
      const legacy = legacyFees({ nav, rates: r8, endDate: end.iso, roundProfitHopePerLine: round, cashflow: cf }).data;
      const port = computeFees({
        nav: Money.of(String(nav)),
        lines: cf.map((c) => ({
          amount: Money.of(String(c.amount)),
          expenseCode: c.expense_code,
          docDate: d(c.docdate),
        })),
        rates,
        endDate: end,
        roundProfitHopePerLine: round,
      }).summary;
      for (const k of ['profitHope', 'resultFee', 'managementFee', 'totalFee'] as const) {
        const diff = port[k].amount.minus(String(legacy[k])).abs();
        expect(diff.lessThanOrEqualTo(1), `${k} case ${i}`).toBe(true);
      }
    }
  });
});
