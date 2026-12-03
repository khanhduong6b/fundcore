import { computeFees } from '@fundcore/core';
import { BusinessDate, Money, ROUNDING, toDecimal } from '@fundcore/kernel';

export interface FeeGoldenInput {
  nav: string;
  rates: {
    profitsHopeRate: string;
    profitsManagementRate?: string;
    managementFeeRate: string;
    resultsBonusRate: string;
  };
  endDate: string | null;
  roundProfitHopePerLine: boolean;
  lines: { amount: string; expenseCode: string; docDate: string | null }[];
}

const vnd = (m: Money) => m.round(ROUNDING.VND).toString();

/** Calculator thuần đã port, đăng ký cho harness golden (kết quả làm tròn VND để so với số finsupport) */
export const CALCULATORS: Record<string, (input: unknown) => Record<string, string>> = {
  'tcam.fees': (raw) => {
    const x = raw as FeeGoldenInput;
    const r = computeFees({
      nav: Money.of(x.nav),
      rates: {
        profitsHopeRate: toDecimal(x.rates.profitsHopeRate),
        profitsManagementRate: toDecimal(x.rates.profitsManagementRate ?? '0'),
        managementFeeRate: toDecimal(x.rates.managementFeeRate),
        resultsBonusRate: toDecimal(x.rates.resultsBonusRate),
      },
      endDate: x.endDate ? BusinessDate.parse(x.endDate) : null,
      roundProfitHopePerLine: x.roundProfitHopePerLine,
      lines: x.lines.map((l) => ({
        amount: Money.of(l.amount),
        expenseCode: l.expenseCode,
        docDate: l.docDate ? BusinessDate.parse(l.docDate) : null,
      })),
    });
    const s = r.summary;
    return {
      totalDeposit: vnd(s.totalDeposit),
      totalProfit: vnd(s.totalProfit),
      profitHope: vnd(s.profitHope),
      excessProfit: vnd(s.excessProfit),
      resultFee: vnd(s.resultFee),
      managementFee: vnd(s.managementFee),
      totalFee: vnd(s.totalFee),
    };
  },
};
