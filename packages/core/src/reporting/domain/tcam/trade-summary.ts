import { Decimal } from '@fundcore/kernel';
import type { BravoRow, FlexRow } from '../../../integration';

const n = (v: unknown): Decimal => {
  if (v === null || v === undefined || v === '') return new Decimal(0);
  const s = String(v).trim();
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : new Decimal(0);
};
const Z = new Decimal(0);

export const ALLOCATION_FEE_MAX: Decimal = new Decimal(3_000_000);
export const ALLOCATION_RATE: Decimal = new Decimal('0.0003');

export type TradeRow = Readonly<Record<string, unknown>>;
export interface TradeSide {
  readonly totalAmount: Decimal;
  readonly totalQuantity: Decimal;
  readonly allocationFee: Decimal;
  readonly brokerFee: Decimal;
  readonly data: TradeRow[];
}
export interface TradeSummary {
  readonly buy: TradeSide;
  readonly sell: TradeSide & { readonly taxTNCNSell: Decimal; readonly taxTNCNCoTuc: Decimal };
}

/** pipeline ROD0040 (sổ lệnh Flex) gom theo mã CK cho 1 TK lưu ký – chép từ finsupport */
export function rod0040Pipeline(custodycd: string, fromIso: string, toIso: string): Record<string, unknown>[] {
  return [
    { $match: { CUSTODYCD: custodycd, date: { $gte: new Date(fromIso), $lte: new Date(toIso) } } },
    {
      $group: {
        _id: '$symbol',
        ItemName: { $first: '$symbolName' },
        ItemCode: { $first: '$symbol' },
        ReceiptQuantity: { $sum: '$MATCHQTTY_B' },
        ReceiptAmount: { $sum: '$EXECAMT_B' },
        DeliveryQuantity: { $sum: '$MATCHQTTY_S' },
        Amount2: { $sum: '$EXECAMT_S' },
        FeeBuy: { $sum: { $multiply: ['$EXECAMT_B', { $divide: ['$FEE_RATE', 100] }] } },
        FeeSell: { $sum: { $multiply: ['$EXECAMT_S', { $divide: ['$FEE_RATE', 100] }] } },
        taxSellAMT: { $sum: '$TAX' },
      },
    },
  ];
}
/** pipeline RCI1020 (thuế TNCN cổ tức) – finsupport luôn dùng TK giao dịch Flex, kể cả khi lọc TK khác */
export function rci1020Pipeline(custodycd: string, fromInt: number, toInt: number): Record<string, unknown>[] {
  return [
    { $match: { CUSTODYCD: custodycd, DATEINT: { $gte: fromInt, $lte: toInt } } },
    { $group: { _id: null, taxTNCNCoTuc: { $sum: '$ARIGHT' } } },
  ];
}

export interface TradeSummaryInputs {
  /** 'all' = tất cả KH (+ GD Flex), 'flex' = TK có GD ở Flex, 'bravo' = KH Bravo */
  readonly mode: 'all' | 'flex' | 'bravo';
  readonly inventory: readonly BravoRow[];
  readonly offBalance: readonly BravoRow[];
  readonly voucherDays: readonly (readonly Readonly<Record<string, unknown>>[])[];
  readonly flexTrades: readonly FlexRow[];
  readonly flexDividendTax: Decimal | null;
  /** TK thuộc FLEX_CUSTODY_ACCOUNTS => không tính phí phân bổ */
  readonly noAllocationFee: boolean;
}

/** = TcamController.getTradeSummary (finsupport) */
export function computeTradeSummary(inp: TradeSummaryInputs): TradeSummary {
  let buy: TradeRow[] = inp.inventory.filter((e) => !n(e.ReceiptQuantity).isZero() && !n(e.ReceiptAmount).isZero());
  let sell: TradeRow[] = inp.inventory.filter((e) => !n(e.DeliveryQuantity).isZero() && !n(e.DeliveryAmount).isZero());
  let feeBuy = Z;
  let feeSell = Z;
  let taxSell = Z;
  let taxCoTuc = Z;
  let allocBuy = Z;
  let allocSell = Z;
  const flexFees = () => {
    for (const d of inp.flexTrades) {
      feeBuy = feeBuy.plus(n(d.FeeBuy));
      feeSell = feeSell.plus(n(d.FeeSell));
      taxSell = taxSell.plus(n(d.taxSellAMT));
    }
    taxCoTuc = inp.flexDividendTax ?? Z;
  };
  const offBalance = () => {
    for (const d of inp.offBalance) {
      const id = Number(d.ExpenseCatgId);
      if (id === 7579 && d.Account === '02418') feeBuy = feeBuy.plus(n(d.DebitAmount));
      if (id === 6349 && d.Account === '02417') feeSell = feeSell.plus(n(d.DebitAmount));
      if (id === 6443 && d.ExpenseCatgCode === 'NB701' && d.Account === '02414') taxSell = n(d.DebitAmount);
      if (id === 7905 && d.ExpenseCatgCode === 'NB705' && d.Account === '02414') taxCoTuc = n(d.DebitAmount);
    }
  };
  // phí phân bổ theo ngày: 0,03% giá trị, trần 3 triệu. Nhánh "tối thiểu 50.000" của finsupport so biến luôn bằng 0 => không bao giờ áp dụng (giữ nguyên)
  const allocation = () => {
    for (const day of inp.voucherDays) {
      let b = Z;
      let s = Z;
      for (const row of day) {
        if (String(row.Description ?? '').trim() === 'Mua chứng khoán')
          b = b.plus(n(row.Amount).times(ALLOCATION_RATE));
        else s = s.plus(n(row.Amount2).times(ALLOCATION_RATE));
      }
      allocBuy = allocBuy.plus(b.greaterThanOrEqualTo(ALLOCATION_FEE_MAX) ? ALLOCATION_FEE_MAX : b);
      allocSell = allocSell.plus(s.greaterThanOrEqualTo(ALLOCATION_FEE_MAX) ? ALLOCATION_FEE_MAX : s);
    }
  };
  if (inp.mode === 'all') {
    buy = buy.concat(inp.flexTrades.filter((t) => !n(t.ReceiptAmount).isZero()));
    sell = sell.concat(inp.flexTrades.filter((t) => !n(t.Amount2).isZero()));
    flexFees();
    offBalance();
    allocation();
  } else if (inp.mode === 'flex') {
    buy = inp.flexTrades.filter((t) => !n(t.ReceiptAmount).isZero());
    sell = inp.flexTrades.filter((t) => !n(t.Amount2).isZero());
    flexFees();
  } else {
    offBalance();
    if (!inp.noAllocationFee) allocation();
  }
  const sum = (xs: TradeRow[], k: string) => xs.reduce((a, x) => a.plus(n(x[k])), Z);
  return {
    buy: {
      totalAmount: sum(buy, 'ReceiptAmount'),
      totalQuantity: sum(buy, 'ReceiptQuantity'),
      allocationFee: allocBuy,
      brokerFee: feeBuy,
      data: buy,
    },
    sell: {
      totalAmount: sum(sell, 'Amount2'),
      totalQuantity: sum(sell, 'DeliveryQuantity'),
      allocationFee: allocSell,
      brokerFee: feeSell,
      taxTNCNSell: taxSell,
      taxTNCNCoTuc: taxCoTuc,
      data: sell,
    },
  };
}
