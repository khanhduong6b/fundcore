import { BusinessDate, Decimal } from '@fundcore/kernel';

const n = (v: unknown): Decimal => {
  if (v === null || v === undefined || v === '') return new Decimal(0);
  const s = String(v).trim();
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : new Decimal(0);
};

/** finsupport tcgfController EQUITY_CODE */
export const TCAM_EQUITY_CODES: readonly string[] = ['TCGF', 'TCIF'];

export interface PortfolioByMonthRow {
  readonly itemCode: string;
  readonly itemName: string;
  readonly branch: string;
  readonly index: string;
  readonly closeInventory: Decimal;
  readonly unitCost: Decimal;
  readonly totalCost: Decimal;
  readonly marketPrice: Decimal;
  readonly marketValue: Decimal;
  readonly profitLoss: Decimal;
}

export interface PortfolioByMonthResult {
  readonly rows: PortfolioByMonthRow[];
  readonly summary: {
    readonly totalItems: number;
    readonly totalClosingBalance: Decimal;
    readonly totalMarketValue: Decimal;
    readonly totalCost: Decimal;
    readonly totalProfitLoss: Decimal;
  };
}

export interface PriceRow {
  readonly ticker: string;
  readonly close: string;
}
export interface BranchRow {
  readonly symbol: string;
  readonly branchLevel2: string | null;
  readonly index: string | null;
}

/** Chuẩn hóa dòng XNT (Bravo ItemCode hoặc Misa InventoryItemCode) + giá/ngành. */
export function buildPortfolioByMonth(
  inventory: readonly Readonly<Record<string, unknown>>[],
  prices: readonly PriceRow[],
  branches: readonly BranchRow[],
  opts: {
    codeKey: 'ItemCode' | 'InventoryItemCode';
    amountKey?: string;
    /**
     * Giá CCQ TCAM nắm giữ (finsupport main getTcamPortfolioDataByMonth / getTcamPortfolioData):
     * giá vốn BQ làm tròn 2 số; TCIF giá = giá vốn BQ, tổng vốn = KL × giá; TCGF giá = UnitNAV;
     * CCQ (TCGF, TCIF): GTTT = vốn + (giá − giá vốn BQ) × KL; sắp theo mã.
     */
    tcamEquity?: {
      readonly tcgfUnitNav: Decimal | null;
      /** ByMonth: thiếu UnitNAV → giá vốn BQ; theo ngày: → giá đóng cửa */
      readonly tcgfFallback: 'avgCost' | 'close';
      /** theo ngày: bỏ dòng tồn = 0 */
      readonly dropZero?: boolean;
    };
  },
): PortfolioByMonthResult {
  const priceMap = new Map(prices.map((p) => [p.ticker, n(p.close)]));
  const branchMap = new Map(branches.map((b) => [b.symbol, b]));
  const amountKey = opts.amountKey ?? 'OriginalCloseAmount';
  const rows: PortfolioByMonthRow[] = [];
  let totalClosing = new Decimal(0);
  let totalMkt = new Decimal(0);
  let totalCost = new Decimal(0);
  let totalPl = new Decimal(0);
  for (const d of inventory) {
    const code = String(d[opts.codeKey] ?? d.ItemCode ?? d.InventoryItemCode ?? '');
    if (!code) continue;
    const closeInventory = n(d.CloseInventory ?? d.ClosingQuantity ?? d.ClosingBalance);
    const eqOpt = opts.tcamEquity;
    if (eqOpt?.dropZero && !closeInventory.greaterThan(0)) continue;
    const isEq = !!eqOpt && TCAM_EQUITY_CODES.includes(code);
    const unitCost = n(d.UnitCost ?? d.AverageCost).toDecimalPlaces(eqOpt ? 2 : 0);
    const close = priceMap.get(code);
    let marketPrice = close ?? new Decimal(0);
    if (eqOpt && code === 'TCIF') marketPrice = unitCost;
    else if (eqOpt && code === 'TCGF') {
      const nav = eqOpt.tcgfUnitNav && !eqOpt.tcgfUnitNav.isZero() ? eqOpt.tcgfUnitNav : null;
      marketPrice = nav ?? (eqOpt.tcgfFallback === 'avgCost' ? unitCost : (close ?? new Decimal(0)));
    }
    const cost =
      eqOpt && code === 'TCIF'
        ? closeInventory.times(marketPrice)
        : n(d[amountKey] ?? d.OriginalCloseAmount ?? d.ClosingAmount ?? d.CloseAmount);
    const marketValue = isEq
      ? cost.plus(marketPrice.minus(unitCost).times(closeInventory))
      : closeInventory.times(marketPrice);
    const profitLoss = isEq ? marketPrice.minus(unitCost).times(closeInventory) : marketValue.minus(cost);
    const br = branchMap.get(code);
    rows.push({
      itemCode: code,
      itemName: String(d.ItemName ?? d.InventoryItemName ?? code),
      branch: br?.branchLevel2 ?? '',
      index: br?.index ?? '',
      closeInventory,
      unitCost,
      totalCost: cost,
      marketPrice,
      marketValue,
      profitLoss,
    });
    totalClosing = totalClosing.plus(closeInventory);
    totalMkt = totalMkt.plus(marketValue);
    totalCost = totalCost.plus(cost);
    totalPl = totalPl.plus(profitLoss);
  }
  if (opts.tcamEquity) rows.sort((x, y) => x.itemCode.localeCompare(y.itemCode));
  return {
    rows,
    summary: {
      totalItems: rows.length,
      totalClosingBalance: totalClosing,
      totalMarketValue: totalMkt,
      totalCost,
      totalProfitLoss: totalPl,
    },
  };
}

/** Ngày cuối kỳ báo cáo theo tháng (đơn giản hoá finsupport getPrevBusDate quirks): min(hôm qua, ngày LV trước đầu tháng sau). */
export function monthReportEnd(
  year: number,
  month: number,
  today: BusinessDate,
  recentOnOrBeforeNextMonthStart: BusinessDate,
  lastBeforeNextMonthStart: BusinessDate | null,
): BusinessDate {
  const nextStart = BusinessDate.parse(
    `${month === 12 ? year + 1 : year}-${String(month === 12 ? 1 : month + 1).padStart(2, '0')}-01`,
  );
  let dateEnd = recentOnOrBeforeNextMonthStart;
  if (recentOnOrBeforeNextMonthStart.equals(nextStart) && lastBeforeNextMonthStart) dateEnd = lastBeforeNextMonthStart;
  const yesterday = today.addDays(-1);
  if (today.compare(recentOnOrBeforeNextMonthStart) <= 0) dateEnd = yesterday;
  return dateEnd;
}

/**
 * F8 – lãi lỗ đã thực hiện TCIF từ Misa SoNhatKyChung (công thức mới finsupport):
 * Σ(5114/9111) − Σ(9111/63214) + Σ(5111/9111); mỗi dòng cộng DebitAmount || CreditAmount.
 */
export function misaRealizedPl(rows: readonly Readonly<Record<string, unknown>>[]): Decimal {
  const total = new Map<string, Decimal>();
  const keep = new Set(['5114-9111', '9111-63214', '9111-63181', '5111-9111']);
  for (const r of rows) {
    const k = `${String(r.AccountNumber ?? '')}-${String(r.CorrespondingAccountNumber ?? '')}`;
    if (!keep.has(k)) continue;
    const d = n(r.DebitAmount);
    total.set(k, (total.get(k) ?? new Decimal(0)).plus(d.isZero() ? n(r.CreditAmount) : d));
  }
  const g = (k: string) => total.get(k) ?? new Decimal(0);
  return g('5114-9111').minus(g('9111-63214')).plus(g('5111-9111'));
}
