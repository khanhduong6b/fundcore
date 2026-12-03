import type { LegacyContract, LegacyCustomer } from '../../../integration';
import { type CustomerScope, inScope } from '../customer-scope';
import { type LegacyClock, legacyLocalDateInt } from '../legacy-date';
import { activeContractAt } from './contract-selection';

export interface ListedCustomer {
  readonly customer: LegacyCustomer;
  readonly activeContract: LegacyContract | undefined;
  /** finsupport ghi đè depositAccountCode bằng TK của HĐ đang chạy (start ≤ date, finished ≥ date hoặc null) */
  readonly depositAccountCode: string | null;
}

/**
 * Port của Helper.getCustomerList / getCustomerListForQLDM (finsupport route/tcam/helper.js).
 * - match: có HĐ với startingDate ≤ date, endingDate ≠ null (và depositAccountCode thuộc scope nếu không phải 'all')
 * - giữ khách có ít nhất 1 HĐ finishedDate ≥ date hoặc null
 * - qldmOnly: chỉ khách isQldm
 */
export function listCustomersAt(
  customers: readonly LegacyCustomer[],
  dateInt: number,
  clock: LegacyClock,
  opts: { scope: CustomerScope; qldmOnly: boolean },
): ListedCustomer[] {
  const out: ListedCustomer[] = [];
  for (const c of customers) {
    const matched = c.contracts.some(
      (k) =>
        k.startingDate != null &&
        legacyLocalDateInt(k.startingDate, clock) <= dateInt &&
        k.endingDate != null &&
        (opts.scope.kind === 'all' || inScope(opts.scope, k.depositAccountCode)),
    );
    if (!matched) continue;
    const notEnded = c.contracts.some(
      (k) => k.finishedDate == null || legacyLocalDateInt(k.finishedDate, clock) >= dateInt,
    );
    if (!notEnded) continue;
    if (opts.qldmOnly && !c.isQldm) continue;
    const running = c.contracts
      .filter((k) => k.startingDate !== null && k.endingDate !== null)
      .find(
        (k) =>
          legacyLocalDateInt(k.startingDate, clock) <= dateInt &&
          (k.finishedDate == null || legacyLocalDateInt(k.finishedDate, clock) >= dateInt),
      );
    out.push({
      customer: c,
      activeContract: activeContractAt(c.contracts, dateInt, clock),
      depositAccountCode: running?.depositAccountCode ?? c.depositAccountCode,
    });
  }
  return out;
}
