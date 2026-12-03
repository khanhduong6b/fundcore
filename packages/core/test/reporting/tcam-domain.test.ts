import { BusinessDate, Money } from '@fundcore/kernel';
import { describe, expect, it } from 'vitest';
import type { BravoVsdTrade, LegacyCashFlow, LegacyContract, LegacyCustomer } from '../../src/integration';
import { computeDanhMucCapital } from '../../src/reporting/domain/tcam/capital';
import { contractOrigin, countByKey, largeTransactions, pcrtChanges } from '../../src/reporting/domain/tcam/pcrt';
import { aggregateTransValue } from '../../src/reporting/domain/tcam/transvalue';
import { enrichTwrWithIndex, twrSinceAnchor } from '../../src/reporting/domain/tcam/twr';

const clock = { tz: 'Asia/Ho_Chi_Minh', today: BusinessDate.parse('2026-12-03') };
const vn = (d: string) => new Date(`${d}T00:00:00+07:00`).toISOString();
const cf = (code: string, amount: string, d: string): LegacyCashFlow => ({
  clientId: 'TK',
  customerCode: 'KH',
  customerName: null,
  expenseCode: code,
  recordType: null,
  dateInt: Number(d.replaceAll('-', '')),
  docDate: vn(d),
  amount,
  extra: {},
});
const k = {} as LegacyContract;

describe('vốn danh mục (getDanhMucKhachHang)', () => {
  it('≤1 HĐ: HWM = NB101 đầu tiên nếu đúng ngày bắt đầu; vốn = Σ NB101/201/102', () => {
    const r = computeDanhMucCapital({
      customerCode: 'KH',
      contracts: [k],
      activeStartingDate: vn('2026-01-05'),
      allCashFlowsUpTo: [
        cf('NB101', '1000', '2026-01-05'),
        cf('NB607', '5', '2026-02-01'),
        cf('NB201', '-200', '2026-03-01'),
      ],
      lastNewNav: null,
      capitalFlowsSinceStart: [],
      clock,
    });
    expect(r.contractHWM.toString()).toBe('1000');
    expect(r.commitedCapital?.toString()).toBe('800');
  });
  it('>1 HĐ: dùng NAV mới làm vốn cam kết, cộng dòng vốn (làm tròn) từ đầu HĐ mới', () => {
    const nav = {
      clientId: 'TK',
      customerCode: 'KH',
      dateInt: 20260630,
      nav: '0',
      stockValue: '0',
      stockVolume: '0',
      cashValue: '0',
      newNav: '1000.6',
    };
    const r = computeDanhMucCapital({
      customerCode: 'KH',
      contracts: [k, k],
      activeStartingDate: vn('2026-07-01'),
      allCashFlowsUpTo: [],
      lastNewNav: nav,
      capitalFlowsSinceStart: [cf('NB102', '99.5', '2026-08-01')],
      clock,
    });
    expect(r.contractHWM.toString()).toBe('1001');
    expect(r.currentCapital?.toString()).toBe('1101');
    const special = computeDanhMucCapital({
      customerCode: 'CN-00017',
      contracts: [k, k],
      activeStartingDate: vn('2026-07-01'),
      allCashFlowsUpTo: [],
      lastNewNav: nav,
      capitalFlowsSinceStart: [cf('NB102', '99.5', '2026-08-01')],
      clock,
    });
    expect(special.currentCapital?.toString()).toBe('100');
    expect(special.contractHWM.toString()).toBe('100');
  });
});

describe('TWR', () => {
  it('enrich VNINDEX raw và prev', () => {
    const out = enrichTwrWithIndex(
      [
        { clientId: 'A', dateInt: 20260102, values: { twr: '1.01' } },
        { clientId: 'A', dateInt: 20260105, values: { twr: '1.02', vnindex: '0.01', prevVnindex: '1200' } },
      ],
      [
        { dateInt: 20260101, value: '1190' },
        { dateInt: 20260102, value: '1195' },
      ],
    );
    expect(out[0]?.values).toMatchObject({ vnindexRaw: '1195', prevVnindexRaw: '1190' });
    expect(out[1]?.values).toMatchObject({ vnindexRaw: '1212', prevVnindexRaw: '1200' });
  });
  it('TWR từ đầu HĐ', () => {
    expect(twrSinceAnchor('1.21', '1.1')).toBe('0.1');
    expect(twrSinceAnchor('1.2', undefined)).toBeNull();
  });
});

describe('thống kê GD theo CTCK', () => {
  const t = (sec: string, amt: string): BravoVsdTrade => ({
    transDate: '2026-01-02',
    paymentDate: '2026-01-06',
    itemCode: 'AAA',
    quantity: '1',
    unitCost: amt,
    amount: amt,
    paymentAmount: amt,
    securityCode: sec,
  });
  it('gom theo CTCK giữ thứ tự xuất hiện, cảnh báo vượt ngưỡng, TCSC = công ty liên quan', () => {
    const r = aggregateTransValue(
      [t('VND', '300'), t('TCSC', '600'), t('SSI', '100'), t('VND', '0')],
      [
        { securityCode: 'TCSC', threshold: '50' },
        { securityCode: 'VND', threshold: '30' },
      ],
    );
    expect(r.rows.map((x) => x.securityCode)).toEqual(['VND', 'TCSC', 'SSI']);
    expect(r.total.equals(Money.of('1000'))).toBe(true);
    expect(r.rows.map((x) => x.status)).toEqual(['-', 'CẢNH BÁO VƯỢT CTY CÓ LIÊN QUAN', '-']);
    expect(r.rows[0]?.ratio.toString()).toBe('0.3');
  });
});

describe('PCRT (Q10)', () => {
  const k = (docNo: string, start: string, finished: string | null): LegacyContract => ({
    depositAccountCode: 'TK',
    customerId: null,
    docNo,
    productType: 'PS2',
    startingDate: vn(start),
    endingDate: vn('2027-12-31'),
    finishedDate: finished ? vn(finished) : null,
    effectiveDate: null,
    estimatedCompletionDate: null,
  });
  const cust = (code: string, language: string | null, contracts: LegacyContract[]): LegacyCustomer => ({
    customerCode: code,
    customerName: code,
    depositAccountCode: 'TK',
    customerId: null,
    status: 'Active',
    isQldm: true,
    bankAccountNo: null,
    email: null,
    language,
    contracts,
  });
  it('HĐ gốc bỏ hậu tố /PL; phụ lục không tính tăng; giảm chỉ ở HĐ kết thúc muộn nhất', () => {
    expect(contractOrigin('HD01/PL02')).toBe('HD01');
    const c = cust('CN-1', 'VI', [k('HD01', '2026-02-01', '2026-03-01'), k('HD01/PL1', '2026-03-01', '2026-05-01')]);
    const r = pcrtChanges([c], 20260101, 20261231, clock);
    expect(r.increase.map((x) => x.contract.docNo)).toEqual(['HD01']);
    expect(r.decrease.map((x) => x.contract.docNo)).toEqual(['HD01/PL1']);
    expect(r.increaseStat.CN_TN).toBe(1); // D5: theo mã KH; tăng/giảm so language không phân biệt hoa thường
    expect(countByKey([c]).CN_NN).toBe(1); // còn đếm đầu/cuối kỳ: language === 'vi' đúng như finsupport
  });
  it('giao dịch lớn: |amount| > 400 triệu', () => {
    expect(
      largeTransactions([cf('NB102', '-400000000.01', '2026-01-02'), cf('NB101', '400000000', '2026-01-02')]),
    ).toHaveLength(1);
  });
});
