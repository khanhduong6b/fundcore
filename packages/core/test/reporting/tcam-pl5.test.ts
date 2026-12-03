import { BusinessDate, Decimal } from '@fundcore/kernel';
import { describe, expect, it } from 'vitest';
import { TcamPl5Report } from '../../src/reporting/application/tcam/pl5.report';
import {
  jsRatio,
  pl5ContractName,
  pl5Portfolio,
  pl5TableI,
  pl5TableII,
  pl5TableIII,
  pl5TableIV,
} from '../../src/reporting/domain/tcam/pl5';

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
      findCustomer: async () => ({ customerName: 'NĐT A', bankAccountNo: '000-TEST' }),
      findTcamContractProductType: async () => 'PSX',
      findCbFactorDetailsByClient: async () => null,
      listBravoStockPortfolio: async (d: number) =>
        d === 20261113
          ? [
              {
                itemCode: 'AAA',
                itemName: 'A',
                closeInventory: '10',
                closeUnitCost: '5',
                itemGroupCode: 'CPNY',
                stockExchangeCode: 'HOSE',
              },
            ]
          : [],
      listFlexStockPortfolio: async () => [],
      listClosePrices: async () => [{ ticker: 'AAA', close: '20' }],
      listTcamCustomerCashBalances: async () => [
        { dateInt: 20261031, amount: '100' },
        { dateInt: 20261113, amount: '250' },
      ],
    };
    const wd = { recentOnOrBefore: async (d: BusinessDate) => d };
    const custodians = { findOne: () => ({ lean: async () => ({ productType: 'PSX', name: 'Lưu ký X' }) }) };
    const r = await new TcamPl5Report(bravo as never, fs as never, wd as never, custodians as never).run(
      { date: '2026-11-13', customerCode: 'KH-T', customerId: 'C1', clientId: 'X1', docNo: 'HD-001/PL2' },
      { clock: { today: BusinessDate.parse('2026-12-03') } } as never,
    );
    const row = (k: string, key: string) => r.tables.find((t) => t.key === k)?.rows.find((x) => x.key === key);
    expect(row('tableI', 'tienGuiKhongKyHan')).toMatchObject({ trong_ky: '250', ky_truoc: '100' });
    expect(row('tableI', 'coPhieu')).toMatchObject({ trong_ky: '200' });
    expect(row('tableIII', 'tongDMDauTu')).toMatchObject({ value: '450' });
    expect(row('info', 'bank')?.value).toBe('Lưu ký X');
    expect(row('info', 'investorName')?.value).toBe('NĐT A');
    expect(row('info', 'docNo')?.value).toBe('HD-001');
    expect(row('info', 'reportDate')?.value).toBe('13/11/2026');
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

describe('Q17 PL5 phần I/III', () => {
  const h = (itemCode: string, closeInventory: string, itemGroupCode = 'CPNY', stockExchangeCode = 'HOSE') => ({
    itemCode,
    itemName: itemCode,
    closeInventory,
    closeUnitCost: '1',
    itemGroupCode,
    stockExchangeCode,
  });
  const px = new Map([
    ['AAA', new Decimal(100)],
    ['UUU', new Decimal(10)],
    ['FFF', new Decimal(3)],
  ]);
  it('danh mục: Bravo + Flex CK + mã đã bán hết; CPCY ×10000', () => {
    const p = pl5Portfolio(
      [h('AAA', '10'), h('UUU', '5', 'CPNY', 'UPCOM'), h('CCC', '2', 'CPCY')],
      [
        { symbol: 'FFF', assetId: 'CK', volume: '4', costPrice: '2' },
        { symbol: 'ODX', assetId: 'OD', volume: '9', costPrice: '0' },
      ],
      [h('AAA', '7'), h('SOLD', '3')],
      [],
      px,
    );
    expect(p.map((x) => x.itemCode)).toEqual(['AAA', 'UUU', 'CCC', 'FFF', 'SOLD']);
    expect(p[0]?.openInventory?.toFixed()).toBe('7');
    expect(p[1]?.openInventory).toBeNull();
    expect(p[2]?.marketAmount.toFixed()).toBe('20000');
    expect(p[3]?.marketAmount.toFixed()).toBe('12');
    expect(p[4]).toMatchObject({ closeInventory: new Decimal(0) });
  });
  it('bảng I + III: tài sản, nợ, tỷ trọng', () => {
    const cur = pl5Portfolio([h('AAA', '10'), h('UUU', '5', 'CPNY', 'UPCOM')], [], [], [], px);
    const pre = pl5Portfolio([h('AAA', '8')], [], [], [], px);
    const cb = {
      phaiThuDetails: [{ expenseCatgCode: 'NB501', accountCode: '02313', amount: '50' }],
      phaiTraDetails: [
        { expenseCatgCode: 'NB607', accountCode: '02411', amount: '30' },
        { expenseCatgCode: 'NB301', accountCode: '02413', amount: '20' },
      ],
    };
    const empty = { phaiThuDetails: [], phaiTraDetails: [] };
    const cash = { trong_ky: new Decimal(100), ky_truoc: new Decimal(40) };
    const t1 = pl5TableI(cur, pre, cash, cb, empty);
    expect(t1.rows.coPhieu?.trong_ky.toFixed()).toBe('1050');
    expect(t1.rows.coPhieu?.ky_truoc.toFixed()).toBe('800');
    expect(t1.rows.tongTs?.trong_ky.toFixed()).toBe('1200');
    expect(t1.rows.tongNo?.trong_ky.toFixed()).toBe('50');
    expect(t1.rows.tongTsRong?.trong_ky.toFixed()).toBe('1150');
    expect(t1.rows.tongTsRong?.ky_truoc.toFixed()).toBe('840');
    const t3 = pl5TableIII(cur, t1.totalStockCurr, cash.trong_ky, cb, empty);
    expect(t3.total.toFixed()).toBe('1200');
    const get = (k: string) => t3.summary.find((x) => x.key === k);
    expect(get('ckNiemYet.cpNiemYet')?.value.toFixed()).toBe('1000');
    expect(get('ckNiemYet.coPhieuDKyGiaoDich')?.ratio).toBe(new Decimal(50).div(1200).toString());
    expect(get('taiSanKhac.cacKhoanPhaiThuTableIII')?.value.toFixed()).toBe('50');
    expect(t3.holdings.map((x) => x.group)).toEqual(['ckNiemYet.cpNiemYet', 'ckNiemYet.coPhieuDKyGiaoDich']);
  });
  it('jsRatio như JS (0/0 → 0, x/0 → Infinity)', () => {
    expect(jsRatio(new Decimal(0), new Decimal(0))).toBe('0');
    expect(jsRatio(new Decimal(5), new Decimal(0))).toBe('Infinity');
  });
});
