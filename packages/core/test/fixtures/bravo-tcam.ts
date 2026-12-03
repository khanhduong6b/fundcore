import type { BravoReportName, BravoRow } from '../../src/integration';

/** Bản ghi Bravo ẩn danh cho Pro.trade (Q11) ngày 2026-09-30 – mã CK giả AAA/BBB, CCQ TCGF */
export const BRAVO_TCAM_REPORTS: { readonly [N in BravoReportName]: BravoRow[] } = {
  TongHopNhapXuatTon: [
    {
      ItemCode: 'AAA',
      ItemName: 'Cty A',
      OpenInventory: 1000,
      OpenAmount: 10_000_000,
      OpenUnitCost: 10000,
      ReceiptQuantity: 500,
      ReceiptAmount: 6_000_000,
      DeliveryQuantity: 300,
      CloseInventory: 1200,
      CloseAmount: 13_000_000,
      CloseUnitCost: 10833.333,
      OriginalCloseAmount: 13_000_000,
      IsGroup: false,
    },
    {
      ItemCode: 'TCGF',
      ItemName: 'CCQ TCGF',
      OpenInventory: 100,
      OpenAmount: 1_050_055.5,
      OpenUnitCost: 10500.555,
      ReceiptQuantity: 0,
      ReceiptAmount: 0,
      DeliveryQuantity: 0,
      CloseInventory: 100,
      CloseAmount: 1_050_056,
      CloseUnitCost: 10500.555,
      OriginalCloseAmount: 1_050_055.5,
      IsGroup: false,
    },
  ],
  TransactionListing: [{ Amount: 10 }],
  BangKeChungTuTD: [
    { ItemCode: 'AAA', DebitAccount4: '138811', CreditAccount4: '5152', Amount4: 100_000 },
    { ItemCode: 'AAA', DebitAccount4: '6351', CreditAccount4: '12111', Amount4: 20_000 },
    { ItemCode: 'BBB', DebitAccount4: '1311', CreditAccount4: '5151', Amount4: 300_000 },
  ],
  TongHopNhapXuatTonTD: [
    {
      ItemCode: 'AAA',
      DeliveryAmount: 4_000_000,
      InterestHoleAmount: 100_000,
      DeliveryOriginalStockCostAmount: 3_000_000,
    },
  ],
  SoChiTietCongNo: [
    { CrspAccount: '5152', Description: 'Cổ tức AAAB', DebitAmount: 999 },
    { CrspAccount: '5152', Description: 'Cổ tức AAA đợt 1', DebitAmount: 50_000 },
    { CrspAccount: '3388', Description: 'AAA khác', DebitAmount: 7 },
  ],

  TongHopNhapXuatTonCK: [
    {
      ItemCode: 'AAA',
      ItemName: 'Cổ phiếu AAA',
      ReceiptQuantity: 100,
      ReceiptAmount: 1_000_000,
      DeliveryQuantity: 0,
      DeliveryAmount: 0,
      Amount2: 0,
      IsGroup: false,
    },
    {
      ItemCode: 'BBB',
      ItemName: 'Cổ phiếu BBB',
      ReceiptQuantity: 0,
      ReceiptAmount: 0,
      DeliveryQuantity: 50,
      DeliveryAmount: 600_000,
      Amount2: 600_000,
      IsGroup: false,
    },
  ],
  CanDoiTaiKhoanNgoaiBang: [
    { ExpenseCatgId: 7579, Account: '02418', DebitAmount: 3_000, ExpenseCatgCode: 'NBXXX' },
    { ExpenseCatgId: 6349, Account: '02417', DebitAmount: 2_500, ExpenseCatgCode: 'NBXXX' },
    { ExpenseCatgId: 6443, Account: '02414', DebitAmount: 1_200, ExpenseCatgCode: 'NB701' },
    { ExpenseCatgId: 7905, Account: '02414', DebitAmount: 800, ExpenseCatgCode: 'NB705' },
  ],

  BaoCaoChiTietHopDongDauTu: [
    { CustomerId: 'C002', CustomerCode: 'KH002', CustomerName: 'Khách hàng Hai', LoanOriginalAmount: 10_000_000 },
  ],

  CanDoiTaiKhoanTCGF: [
    { Account: '111', AccountName: 'Tiền mặt', ClosingDebitAmount: 1_000_000, ClosingCreditAmount: 0 },
  ],
  TongHopNhapXuatTonTCGF: [
    { ItemCode: 'AAA', ItemName: 'AAA', CloseInventory: 10, CloseAmount: 100_000, IsGroup: false },
  ],
};
