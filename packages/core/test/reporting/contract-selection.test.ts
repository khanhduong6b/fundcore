import { BusinessDate } from '@fundcore/kernel';
import { describe, expect, it } from 'vitest';
import type { LegacyContract, LegacyCustomer } from '../../src/integration';
import { ALL_CUSTOMERS, scopeOf } from '../../src/reporting';
import {
  feesNeedsCarryForward,
  selectContractForFees,
  selectContractForPresumed,
  selectContractForQldm,
} from '../../src/reporting/domain/tcam/contract-selection';
import { listCustomersAt } from '../../src/reporting/domain/tcam/customer-list';

const vn = (d: string) => new Date(`${d}T00:00:00+07:00`).toISOString();
const contract = (p: Partial<LegacyContract> & { start: string; end: string | null }): LegacyContract => ({
  depositAccountCode: p.depositAccountCode ?? 'ACC1',
  customerId: null,
  docNo: p.docNo ?? 'HD1',
  productType: 'PS2',
  startingDate: vn(p.start),
  endingDate: p.end ? vn(p.end) : null,
  finishedDate: p.finishedDate ?? null,
  effectiveDate: null,
  estimatedCompletionDate: null,
});
const clock = { tz: 'Asia/Ho_Chi_Minh', today: BusinessDate.parse('2026-12-03') };

describe('chọn hợp đồng như finsupport', () => {
  const c = contract({ start: '2026-01-15', end: '2026-12-31' });
  it('calculateFees so khoảng theo UTC: ngày cuối HĐ bị loại, ngày trước ngày bắt đầu lại được chọn', () => {
    expect(selectContractForFees([c], 20261231, clock)).toBeUndefined();
    expect(selectContractForFees([c], 20261230, clock)).toBe(c);
    expect(selectContractForFees([c], 20260114, clock)).toBe(c);
  });
  it('getDataFeeQLDM so theo ngày địa phương', () => {
    expect(selectContractForQldm([c], 20261231, clock)).toBe(c);
    expect(selectContractForQldm([c], 20260114, clock)).toBeUndefined();
  });
  it('calculatePresumedFees: HĐ chưa kết thúc chỉ chọn khi dateInt ≤ hôm nay', () => {
    expect(selectContractForPresumed([c], 20261203, clock)).toBe(c);
    expect(selectContractForPresumed([c], 20261204, clock)).toBeUndefined();
  });
  it('VonKyMoi: >1 HĐ đã bắt đầu, hoặc 1 HĐ còn hạn', () => {
    const c2 = contract({ start: '2027-01-01', end: '2027-12-31', docNo: 'HD2' });
    expect(feesNeedsCarryForward([c], 20260601, clock)).toBe(true);
    expect(feesNeedsCarryForward([c, c2], 20260601, clock)).toBe(true);
    expect(feesNeedsCarryForward([c], 20270105, clock)).toBe(false);
  });
});

describe('danh sách khách hàng + phạm vi truy cập', () => {
  const cust = (code: string, acc: string, isQldm = true): LegacyCustomer => ({
    customerCode: code,
    customerName: code,
    depositAccountCode: acc,
    customerId: null,
    status: 'Active',
    isQldm,
    bankAccountNo: null,
    email: null,
    language: 'vi',
    contracts: [contract({ start: '2026-01-15', end: '2026-12-31', depositAccountCode: acc })],
  });
  const customers = [cust('KH001', 'A1'), cust('KH002', 'A2', false)];
  it('admin xem tất cả; qldmOnly lọc isQldm', () => {
    expect(listCustomersAt(customers, 20260601, clock, { scope: ALL_CUSTOMERS, qldmOnly: false })).toHaveLength(2);
    expect(listCustomersAt(customers, 20260601, clock, { scope: ALL_CUSTOMERS, qldmOnly: true })).toHaveLength(1);
  });
  it('KHÁC BIỆT CÓ CHỦ ĐÍCH: danh sách quyền rỗng => không thấy khách nào (finsupport trả tất cả)', () => {
    expect(listCustomersAt(customers, 20260601, clock, { scope: scopeOf([]), qldmOnly: false })).toHaveLength(0);
    expect(
      listCustomersAt(customers, 20260601, clock, { scope: scopeOf(['A2']), qldmOnly: false }).map(
        (x) => x.customer.customerCode,
      ),
    ).toEqual(['KH002']);
  });
});
