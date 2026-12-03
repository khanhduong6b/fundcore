import { Decimal } from '@fundcore/kernel';
import { describe, expect, it } from 'vitest';
import {
  distributionByMonth,
  luyKeMonths,
  luyKeRow,
  performanceMonths,
  performanceRow,
} from '../../src/reporting/domain/tcif/performance';

describe('TCIF performance (getDataReportPerformenceTCIF / LuyKe)', () => {
  it('danh sách tháng', () => {
    expect(performanceMonths(2023, 2).map((x) => `${x.year}-${x.month}`)).toEqual(['2022-12', '2023-1', '2023-2']);
    expect(performanceMonths(2026, 1)).toHaveLength(13);
    expect(luyKeMonths(2025, 3)).toHaveLength(3);
  });
  it('NAV cố định ưu tiên, còn lại cân đối + phân phối 42141', () => {
    const fixed = new Map([['2022-12', new Decimal('50000000000')]]);
    const dist = distributionByMonth([
      {
        AccountNumber: '42141',
        CorrespondingAccountNumber: '11211',
        DebitAmount: '1000',
        PostedDate: '2026-01-15T00:00:00.000Z',
      },
      {
        AccountNumber: '42141',
        CorrespondingAccountNumber: '33352',
        DebitAmount: '500',
        PostedDate: new Date('2026-01-20T00:00:00Z'),
      },
      { AccountNumber: '42141', CorrespondingAccountNumber: '9999', DebitAmount: '7', PostedDate: '2026-01-20' },
    ]);
    expect(dist.get('2026-1')?.toFixed()).toBe('1500');
    const r = performanceRow(
      { year: 2026, month: 1 },
      fixed,
      { c411: new Decimal('50000000000'), c421: new Decimal('5000000000'), d421: new Decimal('0') },
      dist,
      new Decimal('1100'),
      new Decimal('1000'),
      new Decimal('50000000000'),
    );
    expect(r.nav.toFixed()).toBe('55000001500');
    expect(r.navCcq?.toFixed()).toBe('11000.0003');
    expect(r.percentVNIndex?.toFixed()).toBe('0.1');
    const base = performanceRow(
      { year: 2022, month: 12 },
      fixed,
      null,
      dist,
      new Decimal('0'),
      new Decimal('1007.09'),
      new Decimal('50000000000'),
    );
    expect(base.nav.toFixed()).toBe('50000000000');
    expect(base.percentVNIndex?.toFixed()).toBe('0');
  });
  it('lũy kế: NAV/CCQ theo 4111/10000', () => {
    const r = luyKeRow(
      { year: 2025, month: 1 },
      { c411: new Decimal('60000000000'), c421: new Decimal('0'), d421: new Decimal('0') },
      new Decimal('50000000000'),
      new Decimal('1258.83'),
      new Decimal('1007.1'),
      new Decimal('50000000000'),
    );
    expect(r.navCcq?.toFixed()).toBe('12000');
    expect(r.percentDM?.toFixed()).toBe('0.2');
  });
});
