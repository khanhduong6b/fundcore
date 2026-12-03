import { describe, expect, it } from 'vitest';
import { TcgfLimitedIndicatorsReport } from '../../src/reporting/application/tcgf/commission.report';
import {
  ctvCommission,
  ctvCommissionDetail,
  daysDiff,
  isWholeMonth,
  resolveCtvSettings,
} from '../../src/reporting/domain/tcgf/commission';

const DEFAULTS = {
  interest: '0.015',
  taxRate: '0.1',
  commissionFeeThreshold: '1000000',
  contractRate: '30',
  commissionRateRanges: [
    { lowerBound: null, upperBound: '10000000000', rate: '30' },
    { lowerBound: '10000000000', upperBound: '20000000000', rate: '40' },
    { lowerBound: '20000000000', upperBound: null, rate: '50' },
  ],
};
const sources = [
  { source: 'CTV1', investor: 'INV-A' },
  { source: 'CTV1', investor: 'INV-B' },
  { source: 'CTV2', investor: 'INV-C' },
];
const ndt = [
  ...Array.from({ length: 10 }, (_, i) => ({ InvestorAccount: 'INV-A', NAV: 10_000_000_000, dateInt: 20261101 + i })),
  { InvestorAccount: 'INV-C', NAV: 1_000_000, dateInt: 20261101 },
  { InvestorAccount: 'INV-X', NAV: 999, dateInt: 20261101 },
];
const trans = [{ InvestorAccount: 'INV-A', S_ManagementFee: 1_000_000, dateInt: 20261102 }];

describe('G7 TCGF hoa hồng CTV', () => {
  it('daysDiff / isWholeMonth như finsupport', () => {
    expect(daysDiff('2026-11-01', '2026-11-10')).toBe(10);
    expect(daysDiff('2026-10-25', '2026-11-05')).toBe(-19);
    expect(isWholeMonth('2026-02-01', '2026-02-28')).toBe(true);
    expect(isWholeMonth('2026-02-01', '2026-02-27')).toBe(false);
  });
  it('tính theo CTV: bậc AUM/12, ngưỡng, thuế, phần còn lại', () => {
    const st = resolveCtvSettings(null, DEFAULTS);
    const [c1, c2] = ctvCommission(sources, ndt, trans, st, 10);
    expect(c1?.ctv).toBe('CTV1');
    expect(c1?.aum.toFixed()).toBe('10000000000');
    expect(c1?.commissionRate.toFixed()).toBe('50');
    expect(c1?.mngtFee.toFixed(4)).toBe('4109589.0411');
    expect(c1?.commissionFee.toFixed(4)).toBe('2554794.5205');
    expect(c1?.isPayable).toBe(true);
    expect(c1?.monthLyPayAmount.toFixed(4)).toBe('766438.3562');
    expect(c1?.tax.toFixed(4)).toBe('76643.8356');
    expect(c1?.earnAmount.toFixed(4)).toBe('689794.5205');
    expect(c1?.commissionFeeLeft.toFixed(4)).toBe('1788356.1644');
    expect(c2?.commissionRate.toFixed()).toBe('30');
    expect(c2?.isPayable).toBe(false);
    expect(c2?.monthLyPayAmount.toFixed()).toBe('0');
    expect(c2?.commissionFeeLeft.toFixed()).toBe('0');
  });
  it('setting theo CTV ghi đè mặc định; 0 → mặc định', () => {
    const st = resolveCtvSettings(
      {
        interest: 0,
        taxRate: 0.05,
        contractRateByCtv: [
          {
            ctvCode: 'CTV2',
            commissionFeeThreshold: 0,
            contractRate: 100,
            commissionRateRanges: [{ lowerBound: null, upperBound: 1e12, rate: 10 }],
          },
        ],
      },
      DEFAULTS,
    );
    expect(st.interest.toFixed()).toBe('0.015');
    expect(st.taxRate.toFixed()).toBe('0.05');
    const c2 = ctvCommission(sources, ndt, trans, st, 10)[1];
    expect(c2?.commissionRate.toFixed()).toBe('10');
    expect(c2?.isPayable).toBe(true);
    expect(c2?.monthLyPayAmount.eq(c2.commissionFee)).toBe(true);
  });
  it('chi tiết NĐT: sellFee rỗng khi không có giao dịch', () => {
    const d = ctvCommissionDetail(sources, ndt, trans, resolveCtvSettings(null, DEFAULTS).interest, 10);
    expect(d[0]?.sellFee?.toFixed()).toBe('1000000');
    expect(d[0]?.navByDate).toHaveLength(10);
    expect(d[1]?.sellFee).toBeNull();
    expect(d[1]?.aum.toFixed()).toBe('0');
  });
});

describe('G8 TCGF chỉ tiêu giới hạn', () => {
  const ctx = { clock: { today: '2026-11-10' } } as never;
  it('tách tiêu chí + mã; ngày DD/MM/YYYY', async () => {
    const fs = {
      findTcgfLimitedIndicators: async () => ({
        dateInt: 20261110,
        monthEndInt: 20261031,
        criteria: {
          3: { limit: 200, stocks: [{ symbol: 'AAA', actual: 250, isExceed: true }] },
          4: { limit: 300, actual: 10, isExceed: false },
          5: {},
        },
      }),
    };
    const r = await new TcgfLimitedIndicatorsReport(fs as never).run({ date: '2026-11-10' }, ctx);
    expect(r.params).toMatchObject({ reportDateStr: '10/11/2026', monthEndStr: '31/10/2026' });
    expect(r.tables[0]?.rows).toHaveLength(3);
    expect(r.tables[1]?.rows[0]).toMatchObject({ criterion: '3', symbol: 'AAA', isExceed: 'true' });
  });
  it('không có dữ liệu → cảnh báo', async () => {
    const r = await new TcgfLimitedIndicatorsReport({ findTcgfLimitedIndicators: async () => null } as never).run(
      { date: '2026-11-10' },
      ctx,
    );
    expect(r.warnings).toContain('Not found data');
  });
});
