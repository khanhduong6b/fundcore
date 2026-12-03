import { Decimal } from '@fundcore/kernel';
import { describe, expect, it } from 'vitest';
import { OPEX_R1, opexByDept, opexManagement, opexMonthly } from '../../src/reporting/domain/tcam/opex';

const line = (k: string) => OPEX_R1.find((l) => l.key === k);
const settings = { codeMapping: { 'PB05.4': 'PB03', 'PB04.1': 'PB100' }, nameMapping: { PB03: 'PCT' } };

describe('C2 OPEX', () => {
  it('R1 theo tháng: cộng Nợ theo TK đối ứng; 6352 Nợ=0 → −Có; tháng mặc định 1', () => {
    const data = [
      { CrspAccount: '63711', DebitAmount: 100, month: 2 },
      { CrspAccount: '64211', DebitAmount: 50, Month: 2 },
      { CrspAccount: '6352', DebitAmount: 0, CreditAmount: 30, month: 3 },
      { CrspAccount: '6352', DebitAmount: 10, CreditAmount: 99, month: 3 },
      { CrspAccount: '6425', DebitAmount: 7 },
    ];
    expect(opexMonthly(data, line('CP1_1')!)[1]?.toFixed()).toBe('150');
    expect(opexMonthly(data, line('CP2_1')!)[2]?.toFixed()).toBe('-20');
    expect(opexMonthly(data, line('CP1_4')!)[0]?.toFixed()).toBe('7');
    expect(opexMonthly(data, line('CP1')!).every((v) => v.isZero())).toBe(true);
  });
  it('theo phòng + quản trị', () => {
    const by = opexByDept(
      [
        { DeptCode: ' PB05.4 ', ExpenseCatgCode: 'B2', Amount: 100 },
        { DeptCode: 'PB04.1', ExpenseCatgCode: 'A1', Amount: '40' },
        { DeptCode: 'PB09', ExpenseCatgCode: 'A1', Amount: 5 },
        { DeptCode: '', ExpenseCatgCode: 'A1', Amount: 999 },
      ],
      [{ Code: 'A1', Name: 'Khoản A' }],
      settings,
    );
    expect(by.rows.map((r) => r.expenseCatgCode)).toEqual(['A1', 'B2']);
    expect(by.rows[0]?.expenseCatgName).toBe('Khoản A');
    expect(by.rows[1]?.expenseCatgName).toBe('B2');
    expect(by.deptColumns).toEqual([
      { code: 'PB03', name: 'PCT' },
      { code: 'PB09', name: 'PB09' },
      { code: 'PB100', name: 'PB100' },
    ]);
    expect(by.grandTotal.toFixed()).toBe('145');
    const m = opexManagement(by, [
      { CrspAccount: '8119', DebitAmount: 3 },
      { CrspAccount: '8112', DebitAmount: 4 },
    ]);
    expect(m[0]?.qlchung.toFixed()).toBe('100');
    expect(m[1]?.tudoanh.toFixed()).toBe('40');
    expect(m[2]?.qlchung.toFixed()).toBe('5');
    expect(m[3]).toMatchObject({ qldm: new Decimal(3), qlchung: new Decimal(4) });
  });
});
