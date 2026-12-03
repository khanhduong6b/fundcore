import { Decimal } from '@fundcore/kernel';
import { jsRound } from '../tcif/spotlight';

/** = TcgfController.buildTcgfProTradeSnapshot (Decimal; Math.round → làm tròn nửa lên) */
type Row = Readonly<Record<string, unknown>>;
const Z = new Decimal(0);
/** = toNum: Number(v) hữu hạn, ngược lại 0 */
export const toNum = (v: unknown): Decimal => {
  if (v === null || v === undefined || v === '' || v === false) return Z;
  if (v === true) return new Decimal(1);
  const s = String(v).trim();
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : Z;
};
/** = pickNum: khoá đầu tiên có mặt → toNum, không có → null */
const pickNum = (o: Row, keys: readonly string[]): Decimal | null => {
  for (const k of keys) if (Object.hasOwn(o, k)) return toNum(o[k]);
  return null;
};
const R0 = (d: Decimal) => jsRound(d, 0);
const FEE_MG = new Decimal('0.0012');
const FEE_XL = new Decimal('0.0003');

export interface ProTradeLine {
  readonly ticker: string;
  readonly listed: string;
  readonly stockName: string;
  readonly openingBalanceVol: Decimal;
  readonly openingBalanceTotalCost: Decimal;
  readonly openingBalanceAvgCost: Decimal;
  readonly volIncrease: Decimal;
  readonly cashOut: Decimal;
  readonly costBuyMG: Decimal;
  readonly costBuyXL: Decimal;
  readonly volDecrease: Decimal;
  readonly cashIn: Decimal;
  readonly costSellMG: Decimal;
  readonly costSellXL: Decimal;
  readonly endingVol: Decimal;
  readonly endingTotalCost: Decimal;
  readonly endingAvgCost: Decimal;
  readonly mp: Decimal;
  readonly unrealizedPnL: Decimal;
  readonly realizedPnL: Decimal;
  readonly accumulatedPnL: Decimal;
  readonly closeAmount: Decimal;
}
export const SUMMARY_KEYS = [
  'totalOpeningVol',
  'totalOpeningCost',
  'totalVolIncrease',
  'totalCashOut',
  'totalCostBuyMG',
  'totalCostBuyXL',
  'totalVolDecrease',
  'totalCashIn',
  'totalCostSellMG',
  'totalCostSellXL',
  'totalEndingVol',
  'totalEndingCost',
  'totalUnrealizedPnL',
  'totalRealizedPnL',
  'totalAccumulatedPnL',
] as const;
export type ProTradeSummary = { totalItems: number } & Record<(typeof SUMMARY_KEYS)[number], Decimal>; // allow-number: đếm

export interface ProTradeInput {
  readonly xnt: readonly Row[];
  readonly coTuc: readonly Row[];
  /** ticker → giá đóng cửa (close || 0) */
  readonly prices: ReadonlyMap<string, Decimal>;
  readonly exchanges: ReadonlyMap<string, string>;
  readonly danhMucPrev: readonly Row[];
  readonly danhMucCurrent: readonly Row[];
  readonly danhMucSellMonth: readonly Row[];
}

/** Dòng XNT có phát sinh (một trong 5 cột ≠ 0) */
export const activeXnt = (xnt: readonly Row[]) =>
  xnt.filter((r) =>
    ['OpenInventory', 'CloseInventory', 'ReceiptQuantity', 'DeliveryQuantity', 'CloseAmount'].some(
      (k) => !toNum(r[k]).isZero(),
    ),
  );

/** Mã bán hết trong tháng (có trong danh mục bán, không có trong XNT) */
export function sellAllSymbols(xnt: readonly Row[], danhMucSellMonth: readonly Row[]): string[] {
  const syms = new Set(activeXnt(xnt).map((d) => String(d.ItemCode ?? '')));
  const realized = [
    ...new Set(danhMucSellMonth.map((r) => r.itemCode).filter((c): c is string => typeof c === 'string' && !!c)),
  ];
  return realized.filter((s) => !syms.has(s));
}

export function tcgfProTradeSnapshot(i: ProTradeInput): { rows: ProTradeLine[]; summary: ProTradeSummary } {
  const data = activeXnt(i.xnt);
  const summary = { totalItems: 0, ...Object.fromEntries(SUMMARY_KEYS.map((k) => [k, Z])) } as ProTradeSummary;
  if (!data.length) return { rows: [], summary };
  const coTuc = new Map(i.coTuc.map((r) => [String(r.ProductCostId ?? ''), r.TotalAmount]));
  const byCode = (rs: readonly Row[]) => {
    const m = new Map<string, Row>();
    for (const r of rs) m.set(String(r.itemCode ?? ''), r); // new Map(): bản sau ghi đè
    return m;
  };
  const prev = byCode(i.danhMucPrev);
  const cur = byCode(i.danhMucCurrent);
  const realized = new Map<string, { revenue: Decimal; cost: Decimal }>();
  for (const r of i.danhMucSellMonth) {
    const c = r.itemCode;
    if (!c || typeof c !== 'string') continue;
    const a = realized.get(c) ?? { revenue: Z, cost: Z };
    realized.set(c, {
      revenue: a.revenue.plus(toNum(r.doanhThuSell)),
      cost: a.cost.plus(toNum(r.deliveryQuantity).times(toNum(r.priceAvg))),
    });
  }
  const rows: ProTradeLine[] = [];
  const add = (k: (typeof SUMMARY_KEYS)[number], v: Decimal) => {
    summary[k] = summary[k].plus(v);
  };
  for (const d of data) {
    const code = String(d.ItemCode ?? '');
    const volIncrease = toNum(d.ReceiptQuantity);
    const cashOut = toNum(d.ReceiptAmount);
    const volDecrease = toNum(d.DeliveryQuantity);
    // finsupport main: tiền bán = doanh thu bán đã thực hiện trong tháng (danhmucSellMonth), không lấy DeliveryAmount Bravo
    const cashIn = realized.get(code)?.revenue ?? Z;
    const openingBalanceVol = toNum(d.OpenInventory);
    const endingVol = openingBalanceVol.plus(volIncrease).minus(volDecrease);
    const dmCur = cur.get(code);
    const bravoEnd = pickNum(d, ['CloseAmount', 'OriginalCloseAmount', 'CloseValue', 'CloseCost']);
    const endingTotalCost = dmCur ? toNum(dmCur.totalCost) : bravoEnd && !bravoEnd.isZero() ? bravoEnd : Z;
    const dmPrev = prev.get(code);
    const openRaw = pickNum(d, [
      'OpenAmount',
      'OriginalOpenAmount',
      'OpeningAmount',
      'OpenValue',
      'OpenCost',
      'OriginalOpenCost',
    ]);
    const openingBalanceTotalCost = dmPrev ? toNum(dmPrev.totalCost) : (openRaw ?? Z);
    const openingBalanceAvgCost = openingBalanceVol.isZero() ? Z : openingBalanceTotalCost.div(openingBalanceVol);
    const endingAvgCost = endingVol.isZero() ? Z : endingTotalCost.div(endingVol);
    const mp = i.prices.get(code) ?? Z;
    const unrealizedPnL = endingVol.times(mp.minus(endingAvgCost));
    const agg = realized.get(code);
    const dividend = toNum(coTuc.get(code));
    const realizedPnL = R0((agg ? agg.revenue.minus(agg.cost) : Z).plus(dividend));
    const accumulatedPnL = unrealizedPnL.plus(realizedPnL);
    const line: ProTradeLine = {
      ticker: code,
      listed: i.exchanges.get(code) ?? '',
      stockName: String(d.ItemName ?? ''),
      openingBalanceVol,
      openingBalanceTotalCost,
      openingBalanceAvgCost,
      volIncrease,
      cashOut,
      costBuyMG: cashOut.times(FEE_MG),
      costBuyXL: cashOut.times(FEE_XL),
      volDecrease,
      cashIn,
      costSellMG: cashIn.times(FEE_MG),
      costSellXL: cashIn.times(FEE_XL),
      endingVol,
      endingTotalCost,
      endingAvgCost,
      mp,
      unrealizedPnL,
      realizedPnL,
      accumulatedPnL,
      closeAmount: toNum(d.CloseAmount),
    };
    summary.totalItems += 1;
    add('totalOpeningVol', openingBalanceVol);
    add('totalOpeningCost', openingBalanceTotalCost);
    add('totalVolIncrease', volIncrease);
    add('totalCashOut', cashOut);
    add('totalCostBuyMG', line.costBuyMG);
    add('totalCostBuyXL', line.costBuyXL);
    add('totalVolDecrease', volDecrease);
    add('totalCashIn', cashIn);
    add('totalCostSellMG', line.costSellMG);
    add('totalCostSellXL', line.costSellXL);
    add('totalEndingVol', endingVol);
    add('totalEndingCost', endingTotalCost);
    add('totalUnrealizedPnL', unrealizedPnL);
    add('totalRealizedPnL', realizedPnL);
    add('totalAccumulatedPnL', accumulatedPnL);
    rows.push(line);
  }
  const sellAll = sellAllSymbols(i.xnt, i.danhMucSellMonth);
  let sellAllSum = Z;
  for (const s of sellAll) {
    const a = realized.get(s);
    const v = a ? a.revenue.minus(a.cost) : Z;
    sellAllSum = sellAllSum.plus(v);
    rows.push({
      ticker: s,
      listed: i.exchanges.get(s) ?? '',
      stockName: '',
      ...Object.fromEntries(
        [
          'openingBalanceVol',
          'openingBalanceTotalCost',
          'openingBalanceAvgCost',
          'volIncrease',
          'cashOut',
          'costBuyMG',
          'costBuyXL',
          'volDecrease',
          'cashIn',
          'costSellMG',
          'costSellXL',
          'endingVol',
          'endingTotalCost',
          'endingAvgCost',
          'mp',
          'unrealizedPnL',
          'closeAmount',
        ].map((k) => [k, Z]),
      ),
      realizedPnL: R0(v),
      accumulatedPnL: R0(v),
    } as ProTradeLine);
  }
  add('totalRealizedPnL', R0(sellAllSum));
  rows.sort((a, b) => a.ticker.localeCompare(b.ticker));
  return { rows, summary };
}

/** Lãi lỗ đã thực hiện một tháng = Σ Amount (3 cặp TK Bravo) − Σ round(deliveryQuantity × priceAvg) */
export const REALIZED_ACCOUNT_PAIRS: readonly [string, string][] = [
  ['1310101', '5111101'],
  ['1310101', '12100101'],
  ['1321101', '51520101'],
];
export function realizedMonthValue(bravoRows: readonly (readonly Row[])[], danhMucSell: readonly Row[]): Decimal {
  const bravo = bravoRows.reduce((s, rs) => rs.reduce((t, r) => t.plus(toNum(r.Amount)), s), Z);
  const dm = danhMucSell.reduce((s, r) => s.plus(R0(toNum(r.deliveryQuantity).times(toNum(r.priceAvg)))), Z);
  return bravo.minus(dm);
}
