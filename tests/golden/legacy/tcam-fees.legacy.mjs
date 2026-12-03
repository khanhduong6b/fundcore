// ORACLE: bản sao NGUYÊN VĂN vòng tính phí của finsupport (route/tcam/tcamController.js
// calculateFees / calculatePresumedFees / getDataFeeQLDM), giữ số học float JS.
// Chỉ dùng trong test để đối chiếu port Decimal; KHÔNG dùng trong code chạy thật.
// Ngày: docdate/endDate dạng 'YYYY-MM-DD', countDaysV2 = chênh lệch ngày lịch.

const countDaysV2 = (f, t) => Math.round((Date.parse(`${t}T00:00:00Z`) - Date.parse(`${f}T00:00:00Z`)) / 86400000);

/**
 * @param {{ nav: number, rates: {profitsHopeRate:number, managementfeeRate:number, resultsBonusRate:number},
 *           endDate: string, roundProfitHopePerLine: boolean,
 *           cashflow: {amount:number, expense_code:string, docdate:string}[] }} x
 */
export function legacyFees(x) {
  const detailContract = x.rates;
  const cashflow = x.cashflow.map((c) => ({ ...c }));
  const data = {
    nav: 0,
    totalDeposit: 0,
    totalProfit: 0,
    profitHope: 0,
    excessProfit: 0,
    resultFee: 0,
    managementFee: 0,
    totalFee: 0,
  };
  data.totalDeposit = cashflow.reduce((acc, curr) => acc + curr.amount, 0);
  data.nav = x.nav || 0;
  data.totalProfit = data.nav - data.totalDeposit;
  let managementFeeTemp = 0;
  for (let i = 0; i < cashflow.length; i++) {
    const item = cashflow[i];
    const countDays = countDaysV2(item.docdate, x.endDate) + 1;
    const profitHope = item.amount * (countDays / 365) * (detailContract?.profitsHopeRate || 0);
    item.profitHope = x.roundProfitHopePerLine ? Math.round(profitHope) : profitHope;
    item.managementFee = item.amount * (countDays / 365) * (detailContract?.managementfeeRate || 0);
    data.profitHope += x.roundProfitHopePerLine ? Math.round(profitHope) : profitHope;
    managementFeeTemp += item.managementFee;
  }
  data.excessProfit = data.totalProfit - data.profitHope;
  data.resultFee = Math.max(data.excessProfit * (detailContract?.resultsBonusRate || 0), 0);
  data.managementFee = data.totalProfit > 0.8 * data.profitHope ? managementFeeTemp : 0;
  data.totalFee = data.resultFee + data.managementFee;
  return { listFees: cashflow, data };
}
