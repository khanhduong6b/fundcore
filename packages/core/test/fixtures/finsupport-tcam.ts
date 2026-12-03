import type mongoose from 'mongoose';
import { FINSUPPORT_COLLECTIONS as C } from '../../src/integration';

/**
 * Dữ liệu finsupport TỔNG HỢP, ẨN DANH (không có khách hàng thật), đúng hình dạng document của
 * các collection tcam_qlts_* để chạy FinsupportMongoAdapter thật trên mongodb-memory-server.
 */
const vn = (d: string) => new Date(`${d}T00:00:00+07:00`);
const di = (d: string) => Number(d.replaceAll('-', ''));

export const FIXTURE_USER_ID = '665f00000000000000000001';

export async function seedFinsupportTcam(db: mongoose.mongo.Db): Promise<void> {
  await db.collection(C.customer).insertMany([
    {
      customer_code: 'KH001',
      customerName: 'Khách hàng Một',
      depositAccountCode: 'TK001',
      status: 'Active',
      isQldm: true,
      listContracts: [
        {
          depositAccountCode: 'TK001',
          docNo: 'HD001',
          product_type: 'PS2',
          startingDate: vn('2026-01-05'),
          endingDate: vn('2026-12-31'),
          finishedDate: null,
        },
      ],
    },
    {
      customer_code: 'KH002',
      customerName: 'Khách hàng Hai',
      depositAccountCode: 'TK002',
      status: 'Active',
      isQldm: true,
      listContracts: [
        {
          depositAccountCode: 'TK002',
          docNo: 'HD002A',
          product_type: 'PS2',
          startingDate: vn('2025-07-01'),
          endingDate: vn('2026-06-30'),
          finishedDate: vn('2026-06-30'),
        },
        {
          depositAccountCode: 'TK002',
          docNo: 'HD002B',
          product_type: 'PS2',
          startingDate: vn('2026-07-01'),
          endingDate: vn('2027-06-30'),
          finishedDate: null,
        },
      ],
    },
    { customer_code: 'KH009', customerName: 'Khách đã nghỉ', status: 'Deactivate', listContracts: [] },
  ]);
  await db.collection(C.b30BizDoc).insertMany([
    {
      docNo: 'HD001',
      profitsHopeRate: 0.08,
      managementfeeRate: 0.015,
      resultsBonusRate: 0.2,
      profitsManagementRate: 0,
      effectiveDate: vn('2026-01-05'),
      estimatedCompletionDate: vn('2026-12-31'),
    },
    {
      docNo: 'HD002B',
      profitsHopeRate: 0.1,
      managementfeeRate: 0.02,
      resultsBonusRate: 0.25,
      profitsManagementRate: 0,
      effectiveDate: vn('2026-07-01'),
      estimatedCompletionDate: vn('2027-06-30'),
    },
  ]);
  await db.collection(C.nav).insertMany([
    {
      client_id: 'TK001',
      customer_code: 'KH001',
      dateInt: di('2026-06-30'),
      nav: 1_250_000_000,
      stockValue: 1_000_000_000,
      cashValue: 250_000_000,
    },
    {
      client_id: 'TK002',
      customer_code: 'KH002',
      dateInt: di('2026-06-30'),
      nav: 1_100_000_000.4,
      newNav: 1_100_000_000.4,
      stockValue: 0,
      cashValue: 0,
    },
    {
      client_id: 'TK002',
      customer_code: 'KH002',
      dateInt: di('2026-09-30'),
      nav: 1_180_000_000,
      stockValue: 900_000_000,
      cashValue: 280_000_000,
    },
  ]);
  await db.collection(C.cashflow).insertMany([
    {
      client_id: 'TK001',
      customer_code: 'KH001',
      expense_code: 'NB101',
      amount: 1_000_000_000,
      docdate: vn('2026-01-05'),
      dateInt: di('2026-01-05'),
    },
    {
      client_id: 'TK002',
      customer_code: 'KH002',
      expense_code: 'NB101',
      amount: 1_000_000_000,
      docdate: vn('2025-07-01'),
      dateInt: di('2025-07-01'),
    },
    {
      client_id: 'TK002',
      customer_code: 'KH002',
      expense_code: 'NB102',
      amount: 50_000_000,
      docdate: vn('2026-08-15'),
      dateInt: di('2026-08-15'),
    },
    {
      client_id: 'TK002',
      customer_code: 'KH002',
      expense_code: 'NB607',
      amount: 1_000,
      docdate: vn('2026-08-15'),
      dateInt: di('2026-08-15'),
    },
  ]);
  await db.collection(C.cbFactors).insertOne({
    customer_code: 'KH002',
    client_id: 'TK002',
    dateInt: di('2026-09-30'),
    phaiThu: 0,
    phaiTra: 2_000_000,
    phaiTraDetails: [{ ExpenseCatgCode: 'NB607', description: 'Phí lưu ký', amount: 2_000_000 }],
  });
  await db.collection(C.customerFee).insertOne({
    customerCode: 'KH001',
    client_id: 'TK001',
    dateInt: di('2026-06-30'),
    // số job finsupport đã lưu (float) – xem tests/golden/fees/KH001-2026-06-30.json
    totalFee: 49_515_068.49315068,
    listFees: [{ expense_code: 'NB101', amount: 1_000_000_000, docdate: vn('2026-01-05') }],
  });
  await db.collection('users').insertOne({ _id: FIXTURE_USER_ID as never, email: 'nv1@example.test' });
  await db
    .collection(C.groupAccess)
    .insertOne({ name: 'Nhóm A', status: 'Active', staffs: [FIXTURE_USER_ID], customers: ['TK002'] });
}
