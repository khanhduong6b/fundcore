import { type BusinessDate, Decimal, Money, ROUNDING } from '@fundcore/kernel';
import { countDaysV2 } from '../legacy-date';

/** Biểu phí của HĐ (B30BizDoc trong Bravo/finsupport) */
export interface FeeRates {
  readonly profitsHopeRate: Decimal;
  readonly profitsManagementRate: Decimal;
  readonly managementFeeRate: Decimal;
  readonly resultsBonusRate: Decimal;
}

/** Một dòng vốn tham gia tính phí: NB101/NB201/NB102 hoặc dòng tổng hợp 'VonKyMoi' / NB101 synthetic */
export interface FeeLineInput {
  readonly amount: Money;
  readonly expenseCode: string;
  /** ngày chứng từ (giờ địa phương). null = finsupport ra NaN */
  readonly docDate: BusinessDate | null;
  readonly synthetic?: boolean;
}

export interface FeeLineResult extends FeeLineInput {
  readonly countDays: number | null;
  /** countDays / 365 */
  readonly horizon: Decimal | null;
  readonly profitHope: Money;
  readonly managementFee: Money;
}

export interface FeeSummary {
  readonly nav: Money;
  readonly totalDeposit: Money;
  readonly totalProfit: Money;
  readonly profitHope: Money;
  readonly excessProfit: Money;
  readonly resultFee: Money;
  readonly managementFee: Money;
  readonly totalFee: Money;
}

export interface FeeComputation {
  readonly lines: readonly FeeLineResult[];
  readonly summary: FeeSummary;
  /** true nếu có dòng thiếu ngày (finsupport cho kết quả NaN) */
  readonly incomplete: boolean;
}

export interface ComputeFeesInput {
  readonly nav: Money;
  readonly lines: readonly FeeLineInput[];
  readonly rates: FeeRates;
  /** ngày cuối tính số ngày: ngày báo cáo (phí thực tế) hoặc ngày dự kiến kết thúc HĐ (phí giả định) */
  readonly endDate: BusinessDate | null;
  /** calculatePresumedFees làm tròn profitHope từng dòng (Math.round) trước khi cộng */
  readonly roundProfitHopePerLine: boolean;
}

const DAYS_PER_YEAR = new Decimal(365);
const MGMT_FEE_THRESHOLD = new Decimal('0.8');

/**
 * Port trung thành của công thức phí TCAM-QLDM trong finsupport
 * (tcamController.calculateFees / calculatePresumedFees / getDataFeeQLDM):
 *
 *   countDays     = countDaysV2(docDate, endDate) + 1
 *   profitHope_i  = amount_i × countDays/365 × profitsHopeRate
 *   mgmtFee_i     = amount_i × countDays/365 × managementFeeRate
 *   totalDeposit  = Σ amount_i ; totalProfit = nav − totalDeposit
 *   excessProfit  = totalProfit − Σ profitHope_i
 *   resultFee     = max(excessProfit × resultsBonusRate, 0)
 *   managementFee = Σ mgmtFee_i nếu totalProfit > 0,8 × Σ profitHope_i, ngược lại 0
 *   totalFee      = resultFee + managementFee
 *
 * Khác finsupport: tính bằng Decimal (không sai số float). Không làm tròn kết quả cuối
 * (finsupport lưu float chưa làm tròn); hiển thị làm tròn VND.
 */
export function computeFees(input: ComputeFeesInput): FeeComputation {
  const { rates } = input;
  let incomplete = false;
  const lines: FeeLineResult[] = input.lines.map((l) => {
    if (!l.docDate || !input.endDate) {
      incomplete = true;
      return { ...l, countDays: null, horizon: null, profitHope: Money.zero(), managementFee: Money.zero() };
    }
    const countDays = countDaysV2(l.docDate, input.endDate) + 1;
    const horizon = new Decimal(countDays).dividedBy(DAYS_PER_YEAR);
    let profitHope = l.amount.times(horizon).times(rates.profitsHopeRate);
    if (input.roundProfitHopePerLine) profitHope = profitHope.round(ROUNDING.VND);
    const managementFee = l.amount.times(horizon).times(rates.managementFeeRate);
    return { ...l, countDays, horizon, profitHope, managementFee };
  });

  const totalDeposit = Money.sum(lines.map((l) => l.amount));
  const totalProfit = input.nav.minus(totalDeposit);
  const profitHope = Money.sum(lines.map((l) => l.profitHope));
  const mgmtSum = Money.sum(lines.map((l) => l.managementFee));
  const excessProfit = totalProfit.minus(profitHope);
  const resultFee = excessProfit.times(rates.resultsBonusRate).max(Money.zero());
  const managementFee = totalProfit.amount.greaterThan(profitHope.amount.times(MGMT_FEE_THRESHOLD))
    ? mgmtSum
    : Money.zero();
  const totalFee = resultFee.plus(managementFee);

  return {
    lines,
    incomplete,
    summary: {
      nav: input.nav,
      totalDeposit,
      totalProfit,
      profitHope,
      excessProfit,
      resultFee,
      managementFee,
      totalFee,
    },
  };
}

/** Math.round của JS cho số dương = HALF_UP; dùng cho initAmount = Math.round(lastSubmit.newNav) */
export function legacyRound(m: Money): Money {
  return m.round(ROUNDING.VND);
}
