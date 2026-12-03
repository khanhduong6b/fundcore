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
      customerId: 'C001',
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
      customerId: 'C002',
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
  await db.collection(C.reportData).insertOne({
    dateInt: di('2026-09-30'),
    danhMuc: [
      {
        client_id: 'TK002',
        customer_code: 'KH002',
        nav: 1_180_000_000,
        stockValue: 900_000_000,
        cashValue: 280_000_000,
        cb: 280_000_000,
        managementFee: 1_500_000,
        performanceFee: 0,
        twr: 1.21,
        dateInt: di('2026-09-30'),
      },
      {
        client_id: 'TK001',
        customer_code: 'KH001',
        nav: 1_300_000_000,
        stockValue: 1_000_000_000,
        cashValue: 300_000_000,
        cb: 300_000_000,
        managementFee: 9_000_000,
        performanceFee: 40_000_000,
        twr: 1.3,
        dateInt: di('2026-09-30'),
      },
    ],
  });
  await db.collection(C.twr).insertMany([
    { client_id: 'TK002', dateInt: di('2026-07-01'), twr: 1.1, vnindex: 0, prevVnindex: 1250 },
    { client_id: 'TK002', dateInt: di('2026-09-30'), twr: 1.21, vnindex: 0.01, prevVnindex: 1300 },
    { client_id: 'TK001', dateInt: di('2026-01-05'), twr: 1, vnindex: 0, prevVnindex: 1200 },
  ]);
  await db.collection(C.dailyIndex).insertMany([
    { symbol: 'VNINDEX', dateInt: di('2026-09-29'), valueIndexes: 1300 },
    { symbol: 'VNINDEX', dateInt: di('2026-09-30'), valueIndexes: 1313 },
  ]);
  await db.collection(C.currentCapital).insertMany([
    { dateInt: di('2026-09-29'), total: 2_150_000_000 },
    { dateInt: di('2026-09-30'), total: 2_150_000_000.5 },
  ]);
  await db.collection(C.cashflowV2).insertMany([
    {
      customer_code: 'KH002',
      customer_name: 'Khách hàng Hai',
      dateInt: di('2026-08-15'),
      docdate: vn('2026-08-15'),
      amount: 50_000_000,
      Account: '1121',
      ExpenseCatgCode: 'NB102',
      Description: 'Nạp thêm vốn',
    },
    {
      customer_code: 'KH001',
      customer_name: 'Khách hàng Một',
      dateInt: di('2026-01-05'),
      docdate: vn('2026-01-05'),
      amount: 1_000_000_000,
      Account: '1121',
      ExpenseCatgCode: 'NB101',
      Description: 'Vốn ban đầu',
    },
  ]);
  await db.collection(C.configReport).insertOne({
    configName: 'Cảnh báo vượt ngưỡng tỷ trọng giao dịch',
    config: [
      { securityCode: 'TCSC', threshold: 50 },
      { securityCode: 'VND', threshold: 30 },
    ],
  });
  await db.collection('users').insertOne({ _id: FIXTURE_USER_ID as never, email: 'nv1@example.test' });
  await db
    .collection(C.groupAccess)
    .insertOne({ name: 'Nhóm A', status: 'Active', staffs: [FIXTURE_USER_ID], customers: ['TK002'] });
  // Báo cáo khách hàng (Q12): danh mục Bravo của KH002 ngày báo cáo và cuối tháng trước, phải trả nhập tay
  await db.collection(C.bravoStockPortfolio).insertMany([
    // PL7 fields

    {
      dateInt: di('2026-09-30'),
      customerCode: 'KH002',
      itemCode: 'AAA',
      itemName: 'Cty A',
      closeInventory: 1000,
      closeUnitCost: 10000,
    },
    { dateInt: di('2026-08-31'), customerCode: 'KH002', itemCode: 'AAA', closeInventory: 800, closeUnitCost: 9500 },
    { dateInt: di('2026-08-31'), customerCode: 'KH002', itemCode: 'ZZZ', closeInventory: 100, closeUnitCost: 5000 },
  ]);
  await db.collection(C.manualCbFactor).insertOne({
    customerCode: 'KH002',
    sDateInt: di('2026-09-01'),
    eDateInt: di('2026-12-31'),
    amount: 1000,
    description: 'Phí lưu ký',
  });
  // Khách Flex giả (mã CN-10001 là mã đặc biệt của finsupport, không phải dữ liệu thật): Q13/Q14
  await db.collection(C.flexStockPortfolio).insertMany([
    {
      dateInt: di('2026-09-30'),
      client_id: 'TK010',
      customer_code: 'CN-10001',
      asset_id: 'CK',
      symbol: 'AAA',
      volume: 10,
      cost_price: 11000,
    },
    { dateInt: di('2026-09-30'), client_id: 'TK010', customer_code: 'CN-10001', asset_id: 'CB', volume: 2000 },
  ]);
  await db.collection(C.cashBalance).insertOne({ client_id: 'TK002', dateInt: di('2026-09-30'), amount: 5_000_000 });
  // NAV báo cáo (Q20)
  await db.collection(C.navReport).insertMany([
    { client_id: 'TK002', customer_code: 'KH002', dateInt: di('2026-09-30'), nav: 1_150_000_000 },
    { client_id: 'TK001', customer_code: 'KH001', dateInt: di('2026-09-30'), nav: 100 },
  ]);
  // Pro.trade (Q11): giá đóng cửa, ngành/sàn, NAV CCQ TCGF
  await db.collection(C.stockTradingData).insertOne({ dateInt: di('2026-09-30'), ticker: 'AAA', close: 12000 });
  await db.collection(C.symbolBranch).insertMany([
    { symbol: 'AAA', BranchLevel2: 'Ngân hàng', index: 'HNX' },
    { symbol: 'BBB', BranchLevel2: 'Bất động sản', index: 'HOSE' },
  ]);
  await db.collection(C.tcgfNav).insertMany([
    { dateInt: di('2026-09-29'), UnitNAV: 11000.456 },
    { dateInt: di('2026-10-01'), UnitNAV: 99999 },
  ]);
  await db
    .collection(C.tcgfXuatNhapTonCcq)
    .insertMany([{ dateInt: di('2026-09-30'), ItemCode: 'CCQ1', CloseInventory: 1000 }]);
  await db.collection(C.allocation).insertMany([
    {
      dateInt: di('2026-09-30'),
      customer_code: 'KH002',
      customer_name: 'Khách hàng Hai',
      bank_account_no: '0001',
      stock_code: 'AAA',
      company_id: 'TCSC',
      allocation_type: 'buy',
      allocation_volume: 100,
      allocation_amount: 1_200_000,
    },
  ]);
  await db.collection(C.bravoBangKeChungTu).insertMany([
    {
      dateInt: di('2026-09-02'),
      CustomerId: 'C002',
      rows: [
        { Description: 'Mua chứng khoán', Amount: 10_000_000, Amount2: 0 },
        { Description: 'Bán chứng khoán', Amount: 0, Amount2: 5_000_000 },
      ],
    },
  ]);
}
