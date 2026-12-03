import { Decimal } from '@fundcore/kernel';
import { describe, expect, it } from 'vitest';
import { ksnbGroup, ksnbTable1, ksnbTable2, ksnbTrades } from '../../src/reporting/domain/tcam/ksnb';

const D = (v: number) => new Decimal(v);

describe('C8 KSNB (getDataFileBCHD)', () => {
  it('bảng 1: TCIF D7/D27 + TCGF, giá DV mua lại = 337/33222 Nợ + Có', () => {
    const t = ksnbTable1({
      tcgfSoLuongCCQ: D(1000),
      tcgfTaiSanRong: D(2000),
      tcgfPhiQlQuy: D(30),
      tcgfPhiQlQuyLuyKe: D(90),
      bangKe: [
        { Account: '337', CrspAccount: '33222', DebitAmount: 5, CreditAmount: 2 },
        { Account: '337', CrspAccount: '111', DebitAmount: 100, CreditAmount: 0 },
      ],
      bangKeLuyKe: [{ Account: '337', CrspAccount: '33222', DebitAmount: 20, CreditAmount: 0 }],
      tcifD7: D(40),
      tcifD7Acc: D(400),
      tcifD27: D(60_000),
    });
    const v = (k: string) => t[k]?.toFixed();
    expect(v('giaDichVuMuaLai')).toBe('7');
    expect(v('tongGiaTriDVQL')).toBe('37');
    expect(v('totalVon')).toBe('50000001000');
    expect(v('totalTsRong')).toBe('62000');
    expect(v('totalGiaTriDV')).toBe('77');
    expect(v('giaDVLuyKe')).toBe('490');
    expect(v('tongGiaTriDVQLLuyKe')).toBe('510');
    const missing = ksnbTable1({
      tcgfSoLuongCCQ: null,
      tcgfTaiSanRong: null,
      tcgfPhiQlQuy: null,
      tcgfPhiQlQuyLuyKe: null,
      bangKe: null,
      bangKeLuyKe: null,
      tcifD7: D(1),
      tcifD7Acc: D(2),
      tcifD27: D(3),
    });
    expect(missing.giaDichVuMuaLai).toBeNull();
    expect(missing.totalGiaTriDV?.toFixed()).toBe('1');
  });

  it('bảng 2: nhóm CN/TC × vi/khác, HĐ đếm khách hoạt động duy nhất, phí theo công nợ 13221', () => {
    expect(ksnbGroup('CN-1', 'vi')).toBe('CN_TN');
    expect(ksnbGroup('TC-1', null)).toBe('TC_NN');
    expect(ksnbGroup('XX', 'vi')).toBeNull();
    const lang = new Map<string, string | null>([
      ['CN-1', 'vi'],
      ['TC-2', 'en'],
      ['CN-3', 'vi'],
    ]);
    const t = ksnbTable2({
      congNo: [
        { CustomerCode: 'CN-1', DebitAmount: 10 },
        { CustomerCode: 'TC-2', DebitAmount: 7 },
        { CustomerCode: 'ZZ', DebitAmount: 99 },
      ],
      congNoLuyKe: [{ CustomerCode: 'CN-1', DebitAmount: 30 }],
      languageByCode: lang,
      activeCustomers: [
        { code: 'CN-1', name: 'A' },
        { code: 'CN-1', name: 'A' },
        { code: 'CN-3', name: 'B' },
        { code: 'TC-2', name: 'C' },
      ],
      navs: [
        { customerCode: 'CN-1', nav: D(100) },
        { customerCode: 'CN-1', nav: D(5) },
        { customerCode: 'TC-2', nav: D(50) },
      ],
    });
    expect(t.contracts).toMatchObject({ CN_TN: 2, TC_NN: 1, TC_TN: 0 });
    expect(t.marketValue.CN_TN.toFixed()).toBe('105');
    expect(t.fee.TC_NN.toFixed()).toBe('7');
    expect(String(t.totals.fee)).toBe('17');
    expect(String(t.totals.feeLuyKe)).toBe('30');
    expect(t.totals.contracts).toBe(3);
    expect(String(t.totals.marketValue)).toBe('155');
  });

  it('bảng 3: mua theo XNT nhập, bán GT theo 1311 đối ứng 12111/5151', () => {
    const r = ksnbTrades({
      xnt: [{ ReceiptQuantity: 10, ReceiptAmount: 1000, DeliveryQuantity: 4 }],
      xntLuyKe: [
        { ReceiptQuantity: 10, ReceiptAmount: 1000, DeliveryQuantity: 4 },
        { ReceiptQuantity: 1, ReceiptAmount: 50, DeliveryQuantity: 0 },
      ],
      congNo1311: [
        { CrspAccount: '12111', DebitAmount: 300 },
        { CrspAccount: '5151', DebitAmount: 20 },
        { CrspAccount: '112', DebitAmount: 999 },
      ],
      congNo1311LuyKe: [{ CrspAccount: '12111', DebitAmount: 500 }],
    });
    expect(r.valueSell?.toFixed()).toBe('320');
    expect(r.quantityBuyLuyKe?.toFixed()).toBe('11');
    expect(r.valueSellLuyKe?.toFixed()).toBe('500');
    expect(r.quantitySell?.toFixed()).toBe('4');
  });
});
