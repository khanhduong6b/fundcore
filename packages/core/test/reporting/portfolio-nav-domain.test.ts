import { Decimal } from '@fundcore/kernel';
import { describe, expect, it } from 'vitest';
import { buildPortfolioByMonth } from '../../src/reporting/domain/shared/portfolio-by-month';
import { buildTcgfNavReportRows } from '../../src/reporting/domain/tcgf/nav-daily-rows';

describe('buildPortfolioByMonth', () => {
  it('tính GT TT và lãi/lỗ', () => {
    const r = buildPortfolioByMonth(
      [{ ItemCode: 'AAA', ItemName: 'A', CloseInventory: '10', UnitCost: '1000.4', OriginalCloseAmount: '10000' }],
      [{ ticker: 'AAA', close: '1200' }],
      [{ symbol: 'AAA', branchLevel2: 'Ngân hàng', index: 'HOSE' }],
      { codeKey: 'ItemCode' },
    );
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]?.unitCost.toFixed()).toBe('1000');
    expect(r.rows[0]?.marketValue.toFixed()).toBe('12000');
    expect(r.rows[0]?.profitLoss.toFixed()).toBe('2000');
    expect(r.rows[0]?.branch).toBe('Ngân hàng');
    expect(r.summary.totalItems).toBe(1);
  });
});

describe('buildTcgfNavReportRows', () => {
  it('cộng tài sản / phải trả và chia UnitNAV', () => {
    const rows = buildTcgfNavReportRows(
      [
        { Account: '112111', DebitBal2: '1000000', CreditBal2: '0' },
        { Account: '1123', DebitBal2: '500000', CreditBal2: '0' },
        { Account: '336', DebitBal2: '0', CreditBal2: '100000' },
      ],
      {
        proTradeMarketValue: new Decimal('2000000'),
        manualInputs: { investorBuyCcqOffset: new Decimal('0') },
        dlppOutstandingQuantity: new Decimal('100'),
      },
    );
    const byKey = Object.fromEntries(rows.map((r) => [r.key, r]));
    expect(Number(byKey.activeAccount?.value)).toBe(1000000); // finsupport main: chỉ 112111 (không cộng 1123)
    expect(Number(byKey.securities?.value)).toBe(2000000);
    expect(Number(byKey.outstandingFundCertificates?.value)).toBe(100);
    expect(byKey.openFundNav?.value).toBeTruthy();
    expect(byKey.unitNavPerCertificate?.value).toBeTruthy();
  });
});
