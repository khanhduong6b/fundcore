import { Decimal } from '@fundcore/kernel';
import type { BravoRow } from '../../../integration';

/** chứng chỉ quỹ do TCAM quản lý (finsupport EQUITY_CODE) – giá làm tròn 2 số lẻ */
export const EQUITY_CODE = ['TCGF', 'TCIF'] as const;
const isEquity = (s: string) => (EQUITY_CODE as readonly string[]).includes(s);

const num = (v: unknown): Decimal => {
  if (v === null || v === undefined || v === '') return new Decimal(0);
  const d = typeof v === 'object' && 'toString' in v ? String(v) : v;
  const s = typeof d === 'number' ? (Number.isFinite(d) ? String(d) : '0') : String(d);
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s.trim()) ? new Decimal(s.trim()) : new Decimal(0);
};
/** Math.round(x*100)/100 và Math.round(x) của JS: làm tròn nửa về +∞ */
const round2 = (x: Decimal) => x.toDecimalPlaces(2, Decimal.ROUND_HALF_CEIL);
const round0 = (x: Decimal) => x.toDecimalPlaces(0, Decimal.ROUND_HALF_CEIL);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export interface ProTradeInputs {
  /** usp_Vcd_TongHopNhapXuatTon ngày báo cáo (hoặc bản đã lưu) */
  readonly inventory: readonly BravoRow[];
  /** usp_Vct_BangKeChungTuTD từ đầu tháng đến ngày báo cáo */
  readonly vouchers: readonly BravoRow[];
  /** usp_Vcd_TongHopNhapXuatTonTD ngày báo cáo */
  readonly inventoryTd: readonly BravoRow[];
  /** usp_Kct_SoChiTietCongNo TK 138811 từ đầu tháng */
  readonly receivables: readonly BravoRow[];
  readonly closePrices: ReadonlyMap<string, Decimal>;
  readonly branches: ReadonlyMap<string, { branchLevel2: string | null; index: string | null }>;
  readonly tcgfUnitNav: Decimal | null;
  /** lãi/lỗ đã thực hiện của từng tháng 1..tháng báo cáo (reportLaiLoDaThucHien_TCAM) */
  readonly monthRealized: readonly Decimal[];
}

export interface ProTradeRow {
  readonly symbol: string;
  readonly isEquity: boolean;
  readonly branch: string;
  readonly index: string;
  readonly stockName: string;
  readonly openInventory: Decimal;
  readonly openAmount: Decimal;
  readonly openUnitCost: Decimal;
  readonly receiptQuantity: Decimal;
  readonly receiptAmount: Decimal;
  readonly deliveryQuantity: Decimal;
  /** Cash in = DeliveryAmount + InterestHoleAmount - DeliveryOriginalStockCostAmount (null nếu không có dòng TD) */
  readonly deliveryAmount: Decimal | null;
  readonly closeInventory: Decimal;
  readonly closeAmount: Decimal;
  readonly closeUnitCost: Decimal;
  readonly marketPrice: Decimal;
  readonly unrealized: Decimal;
  readonly realized: Decimal;
  readonly accumulated: Decimal;
}

/** Lãi/lỗ đã thực hiện theo tháng: 138811/5152 + 1311/5151 − 6351/12111 (cặp 6353/3311 bị finsupport bỏ) */
export const REALIZED_ACCOUNT_PAIRS = [
  { debit: '138811', credit: '5152', sign: 1 },
  { debit: '1311', credit: '5151', sign: 1 },
  { debit: '6351', credit: '12111', sign: -1 },
] as const;

export function sumRealizedMonth(listings: readonly (readonly BravoRow[])[]): Decimal {
  return REALIZED_ACCOUNT_PAIRS.reduce(
    (acc, p, i) => acc.plus((listings[i] ?? []).reduce((a, r) => a.plus(num(r.Amount)), new Decimal(0)).times(p.sign)),
    new Decimal(0),
  );
}

/**
 * Port getDataProTrade (màn hình). finsupport downloadReportProTrade là bản cũ chưa làm tròn giá CCQ và chưa lấy NAV TCGF;
 * fundcore dùng một công thức cho cả màn hình và Excel (D6).
 */
export interface ProTradeTotals {
  readonly openInventory: Decimal;
  readonly openAmount: Decimal;
  readonly receiptQuantity: Decimal;
  readonly receiptAmount: Decimal;
  readonly deliveryQuantity: Decimal;
  readonly deliveryAmount: Decimal;
  readonly closeInventory: Decimal;
  readonly closeAmount: Decimal;
  readonly unrealized: Decimal;
  readonly realized: Decimal;
  readonly accumulated: Decimal;
}
export interface ProTradeResult {
  readonly rows: ProTradeRow[];
  readonly totals: ProTradeTotals;
  readonly months: Decimal[];
  readonly accumulatedAllMonths: Decimal;
  readonly soldOut: string[];
}

export function computeProTrade(inp: ProTradeInputs): ProTradeResult {
  const symbols = inp.inventory.map((d) => String(d.ItemCode ?? ''));
  const voucherSymbols = [...new Set(inp.vouchers.map((v) => String(v.ItemCode ?? '')).filter((s) => s !== ''))];
  const soldOut = voucherSymbols.filter((s) => !symbols.includes(s));

  const realized = new Map<string, Decimal>();
  const add = (k: string, v: Decimal) => realized.set(k, (realized.get(k) ?? new Decimal(0)).plus(v));
  for (const v of inp.vouchers) {
    const code = String(v.ItemCode ?? '');
    add(code, new Decimal(0));
    const dr = String(v.DebitAccount4 ?? '');
    const cr = String(v.CreditAccount4 ?? '');
    if (dr === '138811' && cr === '5152') add(code, num(v.Amount4));
    if (dr === '1311' && cr === '5151') add(code, num(v.Amount4));
    if (dr === '6351' && cr === '12111') add(code, num(v.Amount4).negated());
  }
  // cổ tức phải thu: dòng đầu tiên TK đối ứng 5152 có mã CK (nguyên từ) trong diễn giải
  const dividends = inp.receivables.filter((r) => r.CrspAccount === '5152');
  for (const code of [...symbols, ...soldOut]) {
    const re = new RegExp(`\\b${escapeRe(code)}\\b`);
    const row = dividends.find((r) => typeof r.Description === 'string' && re.test(r.Description));
    add(code, row ? num(row.DebitAmount) : new Decimal(0));
  }
  const cashIn = new Map<string, Decimal>();
  for (const d of inp.inventoryTd)
    cashIn.set(
      String(d.ItemCode ?? ''),
      num(d.DeliveryAmount).plus(num(d.InterestHoleAmount)).minus(num(d.DeliveryOriginalStockCostAmount)),
    );

  const rows: ProTradeRow[] = inp.inventory.map((d) => {
    const symbol = String(d.ItemCode ?? '');
    const eq = isEquity(symbol);
    const rIf = (x: Decimal) => (eq ? round2(x) : x);
    const manual = num(d.manualMarketPrice ?? d.ManualMarketPrice);
    const closeUnitCost = num(d.CloseUnitCost);
    const marketPrice =
      symbol === 'TCIF'
        ? manual.greaterThan(0)
          ? manual
          : closeUnitCost
        : symbol === 'TCGF' && inp.tcgfUnitNav && !inp.tcgfUnitNav.isZero()
          ? inp.tcgfUnitNav
          : (inp.closePrices.get(symbol) ?? new Decimal(0));
    const mp = rIf(marketPrice);
    const closeInventory = num(d.CloseInventory);
    const totalCost = num(d.OriginalCloseAmount);
    const marketValue = marketPrice.equals(round2(closeUnitCost))
      ? num(d.CloseAmount)
      : round0(closeInventory.times(mp));
    // finsupport main: TCIF không tính lãi lỗ chưa thực hiện (= 0); giá TCIF nhập tay (nhánh tcam) vẫn dùng cho giá trị thị trường
    const unrealized =
      symbol === 'TCIF'
        ? new Decimal(0)
        : eq
          ? round0(closeInventory.times(mp.minus(rIf(closeUnitCost))))
          : marketValue.minus(totalCost);
    const r = realized.get(symbol) ?? new Decimal(0);
    const br = inp.branches.get(symbol);
    return {
      symbol,
      isEquity: eq,
      branch: br?.branchLevel2 ?? '',
      index: br?.index ?? '',
      stockName: String(d.ItemName ?? ''),
      openInventory: num(d.OpenInventory),
      openAmount: num(d.OpenAmount),
      openUnitCost: rIf(num(d.OpenUnitCost)),
      receiptQuantity: num(d.ReceiptQuantity),
      receiptAmount: num(d.ReceiptAmount),
      deliveryQuantity: num(d.DeliveryQuantity),
      deliveryAmount: cashIn.get(symbol) ?? null,
      closeInventory,
      closeAmount: num(d.CloseAmount),
      closeUnitCost: rIf(closeUnitCost),
      marketPrice: mp,
      unrealized,
      realized: r,
      accumulated: unrealized.plus(r),
    };
  });
  const zero = new Decimal(0);
  for (const symbol of soldOut) {
    const r = realized.get(symbol) ?? zero;
    rows.push({
      symbol,
      isEquity: isEquity(symbol),
      branch: '',
      // finsupport lấy sàn từ Flex ROD0040 ngày làm việc trước; fundcore dùng tcsc_symbol_branch.index (D7)
      index: inp.branches.get(symbol)?.index ?? '',
      stockName: '',
      openInventory: zero,
      openAmount: zero,
      openUnitCost: zero,
      receiptQuantity: zero,
      receiptAmount: zero,
      deliveryQuantity: zero,
      deliveryAmount: zero,
      closeInventory: zero,
      closeAmount: zero,
      closeUnitCost: zero,
      marketPrice: zero,
      unrealized: zero,
      realized: r,
      accumulated: r,
    });
  }
  rows.sort((a, b) => a.symbol.localeCompare(b.symbol));
  const sum = (f: (r: ProTradeRow) => Decimal | null) => rows.reduce((a, r) => a.plus(f(r) ?? 0), new Decimal(0));
  const totals = {
    openInventory: sum((r) => r.openInventory),
    openAmount: sum((r) => r.openAmount),
    receiptQuantity: sum((r) => r.receiptQuantity),
    receiptAmount: sum((r) => r.receiptAmount),
    deliveryQuantity: sum((r) => r.deliveryQuantity),
    deliveryAmount: sum((r) => r.deliveryAmount),
    closeInventory: sum((r) => r.closeInventory),
    closeAmount: sum((r) => r.closeAmount),
    unrealized: sum((r) => r.unrealized),
    realized: sum((r) => r.realized),
    accumulated: sum((r) => r.accumulated),
  };
  // theo tháng: tháng báo cáo dùng tổng realized của bảng, các tháng trước dùng số Bravo;
  // lũy kế = tổng số Bravo mọi tháng (kể cả tháng báo cáo) đúng như finsupport
  const months = inp.monthRealized.map((v, i) => (i === inp.monthRealized.length - 1 ? totals.realized : v));
  const accumulatedAllMonths = inp.monthRealized.reduce((a, v) => a.plus(v), new Decimal(0));
  return { rows, totals, months, accumulatedAllMonths, soldOut };
}
