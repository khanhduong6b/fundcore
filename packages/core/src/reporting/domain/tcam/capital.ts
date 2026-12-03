import { Money } from '@fundcore/kernel';
import type { LegacyCashFlow, LegacyContract, LegacyNav } from '../../../integration';
import { type LegacyClock, legacyLocalDateInt } from '../legacy-date';
import { legacyRound } from './fee-calculator';

export const CAPITAL_EXPENSE_CODES = ['NB101', 'NB201', 'NB102'] as const;
/**
 * finsupport getDanhMucKhachHang có xử lý riêng cho khách 'CN-00017' (vốn hiện tại trừ NAV mới
 * vì dòng tiền kỳ mới đã gồm số vốn chuyển kỳ). Giữ nguyên để số khớp; nên chuyển thành cấu hình.
 */
export const DANHMUC_SUBTRACT_NEWNAV_CUSTOMERS: ReadonlySet<string> = new Set(['CN-00017']);

export interface CapitalFigures {
  readonly contractHWM: Money;
  readonly commitedCapital: Money | null;
  readonly currentCapital: Money | null;
}

/**
 * Port của phần tính vốn trong tcamController.getDanhMucKhachHang.
 * @param contracts listContracts sau khi bỏ HĐ có endingDate === null
 * @param allCashFlowsUpTo mọi dòng tiền (mọi mã) dateInt ≤ ngày báo cáo, thứ tự lưu tự nhiên (dùng khi ≤ 1 HĐ)
 * @param lastNewNav Nav có newNav gần nhất trước ngày báo cáo (dùng khi > 1 HĐ)
 * @param capitalFlowsSinceStart dòng NB101/NB201/NB102 từ ngày bắt đầu HĐ hiện hành (dùng khi > 1 HĐ)
 */
export function computeDanhMucCapital(input: {
  readonly customerCode: string;
  readonly contracts: readonly LegacyContract[];
  readonly activeStartingDate: string | null;
  readonly allCashFlowsUpTo: readonly LegacyCashFlow[];
  readonly lastNewNav: LegacyNav | null;
  readonly capitalFlowsSinceStart: readonly LegacyCashFlow[];
  readonly clock: LegacyClock;
}): CapitalFigures {
  if (input.contracts.length <= 1) {
    const case1 = input.allCashFlowsUpTo.find((c) => c.expenseCode === 'NB101');
    const startInt = legacyLocalDateInt(input.activeStartingDate, input.clock);
    const hwm = case1 && case1.dateInt === startInt ? Money.of(case1.amount) : Money.zero();
    const commited = Money.sum(
      input.allCashFlowsUpTo
        .filter((c) => (CAPITAL_EXPENSE_CODES as readonly string[]).includes(c.expenseCode))
        .map((c) => Money.of(c.amount)),
    );
    return { contractHWM: hwm, commitedCapital: commited, currentCapital: commited };
  }
  if (!input.lastNewNav?.newNav) return { contractHWM: Money.zero(), commitedCapital: null, currentCapital: null };
  const base = legacyRound(Money.of(input.lastNewNav.newNav));
  let current = base;
  for (const cf of input.capitalFlowsSinceStart) current = current.plus(legacyRound(Money.of(cf.amount)));
  if (DANHMUC_SUBTRACT_NEWNAV_CUSTOMERS.has(input.customerCode)) {
    current = current.minus(base);
    return { contractHWM: current, commitedCapital: current, currentCapital: current };
  }
  return { contractHWM: base, commitedCapital: base, currentCapital: current };
}
