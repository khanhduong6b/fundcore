import { Decimal } from '@fundcore/kernel';
import { describe, expect, it } from 'vitest';
import {
  computeTcifNavDaily,
  EMPTY_PRO_TRADE_SUMMARY,
  journalFromDateIso,
} from '../../src/reporting/domain/tcif/nav-daily';

describe('TCIF nav-daily domain', () => {
  it('D16: journal from-date (finsupport: 6 tháng trước theo Date local; nếu ≤20251231 thì cố định 2025-12-31)', () => {
    expect(journalFromDateIso('2026-09-30')).toBe('2026-03-31');
    expect(journalFromDateIso('2026-03-15')).toBe('2025-12-31');
    expect(journalFromDateIso('2027-08-15')).toBe('2027-02-28');
  });
  it('cộng dư nợ/có và ProTrade T/T-1', () => {
    const cdps = [
      { AccountNumber: '112', ClosingDebitAmount: 100 },
      { AccountNumber: '1281', ClosingDebitAmount: 50 },
      { AccountNumber: '121114', ClosingDebitAmount: 10 },
      { AccountNumber: '3371', ClosingCreditAmount: 5 },
    ];
    const journal = [
      { AccountNumber: '13182', CorrespondingAccountNumber: '5111', JournalMemo: 'xxx AAA', DebitAmount: 20 },
      { AccountNumber: '11211', CorrespondingAccountNumber: '13182', JournalMemo: 'yyy AAA', DebitAmount: 8 },
    ];
    const proT = { ...EMPTY_PRO_TRADE_SUMMARY, totalEndingCost: new Decimal(200), totalUnrealizedPnL: new Decimal(30) };
    const nav = computeTcifNavDaily(cdps, journal, proT, EMPTY_PRO_TRADE_SUMMARY);
    expect(nav.phaiThuCoTuc.toFixed()).toBe('12'); // 20-8
    expect(nav.phaiTraPhiHD.toFixed()).toBe('-5');
    expect(nav.chungKhoan.toFixed()).toBe('230');
    expect(nav.soDuNo112.toFixed()).toBe('100');
  });
});
