// Sinh fixture golden phí TCAM-QLDM bằng ORACLE finsupport (float) cho dữ liệu tổng hợp ẩn danh.
// Chạy: node tests/golden/legacy/gen-fee-fixtures.mjs
// Khi có dữ liệu thật: xuất từ tcam_qlts_customer_fee (đã ẩn danh) theo cùng định dạng.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { legacyFees } from './tcam-fees.legacy.mjs';

const out = join(import.meta.dirname, '..', 'fees');
const rates = (h, m, b) => ({ profitsHopeRate: h, managementfeeRate: m, resultsBonusRate: b });

const cases = [
  {
    id: 'KH001-2026-06-30',
    title: 'một khoản nạp, lãi vượt kỳ vọng',
    nav: 1_250_000_000,
    r: rates(0.08, 0.015, 0.2),
    endDate: '2026-06-30',
    round: false,
    cf: [{ amount: 1_000_000_000, expense_code: 'NB101', docdate: '2026-01-05' }],
  },
  {
    id: 'KH002-2026-09-15',
    title: 'nạp thêm và rút vốn',
    nav: 3_412_345_678.9,
    r: rates(0.1, 0.02, 0.25),
    endDate: '2026-09-15',
    round: false,
    cf: [
      { amount: 2_000_000_000, expense_code: 'NB101', docdate: '2026-02-02' },
      { amount: 1_500_000_000, expense_code: 'NB102', docdate: '2026-04-15' },
      { amount: -300_000_000, expense_code: 'NB201', docdate: '2026-07-01' },
    ],
  },
  {
    id: 'KH003-2026-08-31',
    title: 'lỗ: không thu phí QL và phí hiệu suất',
    nav: 880_000_000,
    r: rates(0.08, 0.015, 0.2),
    endDate: '2026-08-31',
    round: false,
    cf: [{ amount: 1_000_000_000, expense_code: 'NB101', docdate: '2026-03-10' }],
  },
  {
    id: 'KH004-2026-11-30',
    title: 'có dòng VonKyMoi sau chốt sổ',
    nav: 5_600_000_000,
    r: rates(0.09, 0.018, 0.3),
    endDate: '2026-11-30',
    round: false,
    cf: [
      { amount: 200_000_000, expense_code: 'NB102', docdate: '2026-10-20' },
      { amount: 5_123_456_789, expense_code: 'VonKyMoi', docdate: '2026-07-01' },
    ],
  },
  {
    id: 'KH005-2026-05-29-presumed',
    title: 'phí giả định đến ngày dự kiến kết thúc HĐ (làm tròn từng dòng)',
    nav: 2_100_000_000,
    r: rates(0.08, 0.015, 0.2),
    endDate: '2027-01-04',
    round: true,
    cf: [
      { amount: 1_800_000_000, expense_code: 'NB101', docdate: '2026-01-05' },
      { amount: 150_000_000, expense_code: 'NB102', docdate: '2026-03-18' },
    ],
  },
  {
    id: 'KH006-2026-12-01-qldm',
    title: 'chốt sổ: NB101 tổng hợp từ NAV mới lần trước',
    nav: 4_050_000_000,
    r: rates(0.08, 0.015, 0.2),
    endDate: '2026-12-01',
    round: false,
    cf: [
      { amount: 3_700_000_000, expense_code: 'NB101', docdate: '2026-06-02' },
      { amount: 100_000_000, expense_code: 'NB102', docdate: '2026-09-09' },
    ],
  },
];

for (const c of cases) {
  const { data } = legacyFees({
    nav: c.nav,
    rates: c.r,
    endDate: c.endDate,
    roundProfitHopePerLine: c.round,
    cashflow: c.cf,
  });
  const fx = {
    name: `TCAM-QLDM ${c.id}: ${c.title}`,
    calculator: 'tcam.fees',
    businessDate: c.endDate,
    source: {
      system: 'finsupport-oracle',
      note: 'dữ liệu tổng hợp ẩn danh; expected = công thức float finsupport, Math.round',
    },
    rounding: 'VND',
    input: {
      nav: String(c.nav),
      rates: {
        profitsHopeRate: String(c.r.profitsHopeRate),
        managementFeeRate: String(c.r.managementfeeRate),
        resultsBonusRate: String(c.r.resultsBonusRate),
      },
      endDate: c.endDate,
      roundProfitHopePerLine: c.round,
      lines: c.cf.map((l) => ({ amount: String(l.amount), expenseCode: l.expense_code, docDate: l.docdate })),
    },
    expected: Object.fromEntries(
      ['totalDeposit', 'totalProfit', 'profitHope', 'excessProfit', 'resultFee', 'managementFee', 'totalFee'].map(
        (k) => [k, String(Math.round(data[k]))],
      ),
    ),
  };
  writeFileSync(join(out, `${c.id}.json`), `${JSON.stringify(fx, null, 2)}\n`);
}
console.log(`đã ghi ${cases.length} fixture vào ${out}`);
