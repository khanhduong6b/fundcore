import { BusinessDate } from '@fundcore/kernel';
import { describe, expect, it } from 'vitest';
import { TcamPl5Report } from '../../src/reporting/application/tcam/pl5.report';
import { pl5ContractName, pl5TableII, pl5TableIV } from '../../src/reporting/domain/tcam/pl5';

const nbRow = (Account: string, ExpenseCatgCode: string, v: Record<string, number>, DocNoSO = 'HD-001') => ({
  Account,
  ExpenseCatgCode,
  DocNoSO,
  ...v,
});

describe('Q17 PL5 phần II/IV', () => {
  it('tên HĐ bỏ hậu tố /PLx', () => {
    expect(pl5ContractName('HD-001/PL1')).toBe('HD-001');
    expect(pl5ContractName('HD-001')).toBe('HD-001');
  });
  it('bảng II: lọc theo HĐ, thu nhập − chi phí, lãi lỗ, thay đổi DM', () => {
    const t = pl5TableII({
      docNo: 'HD-001/PL1',
      nb: [
        nbRow('02311', 'NB503', { DebitAmount: 1000, DebitAmountAcum: 5000 }),
        nbRow('02112', 'NB502', { DebitAmount: 200 }),
        nbRow('02411', 'NB607', { DebitAmount: 300 }),
        nbRow('024195', 'NB609', { CreditAmount: 50, DebitAmount: 999 }),
        nbRow('02111', 'NB102', { DebitAmount: 10000 }),
        nbRow('02111', 'NB201', { CreditAmount: 4000 }),
        nbRow('02311', 'NB503', { DebitAmount: 77777 }, 'HD-OTHER'),
      ],
      nbPre: [nbRow('02311', 'NB503', { DebitAmount: 400 })],
      xnt: [{ InterestAmount: 500, HoleAmount: 100 }],
      xntPre: [],
      xntYtd: [{ InterestAmount: 900, HoleAmount: 0 }],
      dg: [{ ProfitAmount: 700 }],
      dgPre1: [{ ProfitAmount: 200 }],
      dgPre2: [{ ProfitAmount: 50 }],
      dgPreYear: [{ ProfitAmount: -100 }],
    });
    expect(t.thuNhapTuHDDauTu?.trong_ky.toFixed()).toBe('1200');
    expect(t.thuNhapTuHDDauTu?.ky_truoc.toFixed()).toBe('400');
    expect(t.thuNhapTuHDDauTu?.luy_ke.toFixed()).toBe('5000');
    expect(t.thueGTGT?.trong_ky.toFixed()).toBe('50');
    expect(t.chiPhi?.trong_ky.toFixed()).toBe('350');
    expect(t.thuNhapRongTuHD?.trong_ky.toFixed()).toBe('850');
    expect(t.laiLoDauTu?.trong_ky.toFixed()).toBe('400');
    expect(t.giaTriThayDoiCacKhoanDauTu?.trong_ky.toFixed()).toBe('500');
    expect(t.giaTriThayDoiCacKhoanDauTu?.ky_truoc.toFixed()).toBe('150');
    expect(t.giaTriThayDoiCacKhoanDauTu?.luy_ke.toFixed()).toBe('800');
    expect(t.thayDoiGiaTriDM?.trong_ky.toFixed()).toBe('6000');
    expect(t.totalThayDoiGiaTriDM?.trong_ky.toFixed()).toBe('7750');
  });
  it('bảng IV: chỉ Mua chứng khoán / Xuất bán ủy thác', () => {
    const r = pl5TableIV([
      [{ Description: 'Mua chứng khoán' }, { Description: 'Khác' }],
      [{ Description: 'Xuất bán ủy thác' }],
    ]);
    expect(r.map((x) => x.Type)).toEqual(['Mua', 'Bán']);
  });
  it('handler: gọi đúng kỳ, tiền gửi [1]=kỳ này', async () => {
    const calls: [string, Record<string, string>][] = [];
    const bravo = {
      runReport: async (n: string, p: Record<string, string>) => {
        calls.push([n, p]);
        return [];
      },
    };
    const fs = {
      listTcamCustomerCashBalances: async () => [
        { dateInt: 20261031, amount: '100' },
        { dateInt: 20261113, amount: '250' },
      ],
    };
    const wd = { recentOnOrBefore: async (d: BusinessDate) => d };
    const r = await new TcamPl5Report(bravo as never, fs as never, wd as never).run(
      { date: '2026-11-13', customerId: 'C1', clientId: 'X1', docNo: 'HD-001' },
      { clock: { today: BusinessDate.parse('2026-12-03') } } as never,
    );
    expect(r.tables.find((t) => t.key === 'cash')?.rows[0]).toMatchObject({ trong_ky: '250', ky_truoc: '100' });
    expect(calls.filter(([n]) => n === 'BangKeChungTu')).toHaveLength(13);
    expect(calls.filter(([n]) => n === 'InventoryReportByWarehouseCK').map(([, p]) => p.toDate)).toEqual([
      '2026-11-13',
      '2026-10-31',
      '2026-09-30',
      '2025-12-31',
    ]);
    expect(calls.find(([n, p]) => n === 'CanDoiTaiKhoanNgoaiBangRaw' && p.fromDate === '2026-10-01')?.[1].toDate).toBe(
      '2026-10-31',
    );
  });
});
