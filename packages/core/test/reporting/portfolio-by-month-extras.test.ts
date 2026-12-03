import { BusinessDate } from '@fundcore/kernel';
import { describe, expect, it } from 'vitest';
import { TcamPortfolioByMonthReport } from '../../src/reporting/application/shared/portfolio-by-month.report';
import { misaRealizedPl } from '../../src/reporting/domain/shared/portfolio-by-month';

describe('Q24/F8 portfolioByMonth extras', () => {
  it('F8 lãi lỗ thực hiện Misa: bỏ 9111/63181, Debit || Credit', () => {
    const v = misaRealizedPl([
      { AccountNumber: '5114', CorrespondingAccountNumber: '9111', DebitAmount: 0, CreditAmount: 500 },
      { AccountNumber: '9111', CorrespondingAccountNumber: '63214', DebitAmount: 120 },
      { AccountNumber: '9111', CorrespondingAccountNumber: '63181', DebitAmount: 999 },
      { AccountNumber: '5111', CorrespondingAccountNumber: '9111', DebitAmount: '30' },
      { AccountNumber: '1111', CorrespondingAccountNumber: '9111', DebitAmount: 7 },
    ]);
    expect(v.toFixed()).toBe('410');
  });

  it('Q24 TCAM: lãi lỗ YTD/tháng từ TransactionListing + VN-Index ≤ ngày cuối', async () => {
    const calls: Record<string, string>[] = [];
    const bravo = {
      runReport: async (name: string, p: Record<string, string>) => {
        if (name === 'TongHopNhapXuatTon') return [];
        calls.push(p);
        const amt = p.fromDate === '2026-01-01' ? 100 : 10;
        return [{ Amount: p.debitAccounts === '6351' ? amt / 2 : amt }];
      },
    };
    const fs = {
      findIndexOnOrBefore: async (_s: string, d: number) => ({ dateInt: d, value: '1250.5' }),
    };
    const wd = {
      recentOnOrBefore: async () => BusinessDate.parse('2026-12-01'),
      lastBefore: async () => BusinessDate.parse('2026-11-30'),
    };
    const ctx = { clock: { today: BusinessDate.parse('2026-12-03') } } as never;
    const r = await new TcamPortfolioByMonthReport(bravo as never, fs as never, wd as never).run(
      { month: '11', year: '2026' },
      ctx,
    );
    const extras = r.tables.find((t) => t.key === 'extras')?.rows ?? [];
    expect(extras.map((x) => x.value)).toEqual(['150', '15', '1250.5']);
    expect(calls.filter((c) => c.fromDate === '2026-11-01')).toHaveLength(3);
    expect(calls.every((c) => c.toDate === '2026-11-30')).toBe(true);
  });
});
