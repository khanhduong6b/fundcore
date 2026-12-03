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
};
