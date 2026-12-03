import { Decimal } from '@fundcore/kernel';
import { describe, expect, it } from 'vitest';
import { realizedMonthValue, tcgfProTradeSnapshot } from '../../src/reporting/domain/tcgf/pro-trade-snapshot';

describe('TCGF pro-trade snapshot (buildTcgfProTradeSnapshot)', () => {
  const xnt = [
    {
      ItemCode: 'AAA',
      ItemName: 'Cty A',
      OpenInventory: 100,
      OpenAmount: 1000,
      ReceiptQuantity: 50,
      ReceiptAmount: 600,
      DeliveryQuantity: 30,
      DeliveryAmount: 999, // main: cashIn không lấy DeliveryAmount
      CloseAmount: 1300,
    },
    { ItemCode: 'ZZZ', OpenInventory: 0, CloseInventory: 0, CloseAmount: 0 },
    { ItemCode: 'BBB', OpenInventory: 10, CloseAmount: 90 },
  ];
  const r = tcgfProTradeSnapshot({
    xnt,
    coTuc: [{ ProductCostId: 'AAA', TotalAmount: 20.4 }],
    prices: new Map([['AAA', new Decimal(15)]]),
    exchanges: new Map([['AAA', 'HOSE']]),
    danhMucPrev: [{ itemCode: 'BBB', totalCost: 95 }],
    danhMucCurrent: [{ itemCode: 'AAA', totalCost: 1200 }],
    danhMucSellMonth: [
      { itemCode: 'AAA', doanhThuSell: 450, deliveryQuantity: 30, priceAvg: 10.01 },
      { itemCode: 'CCC', doanhThuSell: 100, deliveryQuantity: 5, priceAvg: 18.5 },
    ],
  });
  it('dòng có phát sinh + mã bán hết, sắp xếp theo mã', () => {
    expect(r.rows.map((x) => x.ticker)).toEqual(['AAA', 'BBB', 'CCC']);
  });
  it('giá vốn, phí, lãi', () => {
    const a = r.rows[0];
    expect(a?.endingVol.toFixed()).toBe('120');
    expect(a?.endingTotalCost.toFixed()).toBe('1200'); // từ danh mục ngày
    expect(a?.endingAvgCost.toFixed()).toBe('10');
    expect(a?.openingBalanceTotalCost.toFixed()).toBe('1000'); // OpenAmount Bravo
    expect(a?.costBuyMG.toFixed()).toBe('0.72');
    expect(a?.costSellXL.toFixed()).toBe('0.135');
    expect(a?.unrealizedPnL.toFixed()).toBe('600');
    expect(a?.realizedPnL.toFixed()).toBe('170'); // round(450 − 300.3 + 20.4) = round(170.1)
    expect(a?.listed).toBe('HOSE');
    expect(a?.cashIn.toFixed()).toBe('450'); // = doanhThuSell (finsupport main)
    const b = r.rows[1];
    expect(b?.openingBalanceTotalCost.toFixed()).toBe('95'); // danh mục ngày trước
    expect(b?.endingTotalCost.toFixed()).toBe('90');
    const c = r.rows[2];
    expect(c?.realizedPnL.toFixed()).toBe('8'); // round(100 − 92.5)
    expect(r.summary.totalItems).toBe(2);
    expect(r.summary.totalRealizedPnL.toFixed()).toBe('178');
  });
  it('lãi lỗ đã thực hiện tháng', () => {
    const v = realizedMonthValue([[{ Amount: 500 }], [{ Amount: 100 }], []], [{ deliveryQuantity: 3, priceAvg: 10.5 }]);
    expect(v.toFixed()).toBe('568'); // 600 − round(31.5)=32
  });
});
