import type { LegacyContract } from '../../../integration';
import { type LegacyClock, legacyLocalDateInt, legacyUtcDateInt } from '../legacy-date';

/**
 * Chọn hợp đồng hiệu lực tại dateInt, tái hiện đúng 3 biến thể trong finsupport.
 * Lưu ý: finsupport lọc `startingDate != null && endingDate != null` trước.
 */
const withDates = (cs: readonly LegacyContract[]) => cs.filter((c) => c.startingDate != null && c.endingDate != null);

/** calculateFees: khoảng [start,end] theo ngày **UTC**; finishedDate null hoặc ≥ dateInt (giờ địa phương) */
export function selectContractForFees(
  cs: readonly LegacyContract[],
  dateInt: number,
  clock: LegacyClock,
): LegacyContract | undefined {
  return withDates(cs)
    .filter((c) => {
      const s = legacyUtcDateInt(c.startingDate);
      const e = legacyUtcDateInt(c.endingDate);
      return s !== null && e !== null && s <= dateInt && e >= dateInt;
    })
    .find((c) => c.finishedDate == null || legacyLocalDateInt(c.finishedDate, clock) >= dateInt);
}

/**
 * calculatePresumedFees: khoảng theo ngày địa phương; điều kiện finished viết là
 * `Number(getStrDate(finishedDate)) == null || … >= dateInt` – vế đầu luôn false, và getStrDate(null) = hôm nay,
 * nên HĐ chưa kết thúc chỉ được chọn khi dateInt ≤ hôm nay.
 */
export function selectContractForPresumed(
  cs: readonly LegacyContract[],
  dateInt: number,
  clock: LegacyClock,
): LegacyContract | undefined {
  return withDates(cs)
    .filter(
      (c) => legacyLocalDateInt(c.startingDate, clock) <= dateInt && legacyLocalDateInt(c.endingDate, clock) >= dateInt,
    )
    .find((c) => legacyLocalDateInt(c.finishedDate, clock) >= dateInt);
}

/** getDataFeeQLDM: khoảng theo ngày địa phương, không xét finishedDate */
export function selectContractForQldm(
  cs: readonly LegacyContract[],
  dateInt: number,
  clock: LegacyClock,
): LegacyContract | undefined {
  return withDates(cs).find(
    (c) => legacyLocalDateInt(c.startingDate, clock) <= dateInt && legacyLocalDateInt(c.endingDate, clock) >= dateInt,
  );
}

/**
 * calculateFees: có cộng dòng 'VonKyMoi' (NAV sau chốt sổ) khi
 *  - >1 HĐ đã bắt đầu tại dateInt, hoặc
 *  - đúng 1 HĐ đã bắt đầu và HĐ **đầu tiên** của danh sách có endingDate ≥ dateInt.
 * (startingDate/endingDate null => hôm nay, như getStrDate)
 */
export function feesNeedsCarryForward(cs: readonly LegacyContract[], dateInt: number, clock: LegacyClock): boolean {
  const started = cs.filter((c) => legacyLocalDateInt(c.startingDate, clock) <= dateInt).length;
  if (started > 1) return true;
  const first = cs[0];
  return started === 1 && first !== undefined && legacyLocalDateInt(first.endingDate, clock) >= dateInt;
}

/** Khách hàng có HĐ hiện hành tại `date` (Helper.getCustomerList của finsupport) */
export function activeContractAt(
  cs: readonly LegacyContract[],
  dateInt: number,
  clock: LegacyClock,
): LegacyContract | undefined {
  // $first của $filter: startingDate ≤ date, endingDate != null, startingDate != null,
  // và (endingDate ≥ date || finishedDate ≥ date || finishedDate null)
  return cs.find((c) => {
    if (c.startingDate == null || c.endingDate == null) return false;
    if (legacyLocalDateInt(c.startingDate, clock) > dateInt) return false;
    return (
      legacyLocalDateInt(c.endingDate, clock) >= dateInt ||
      c.finishedDate == null ||
      legacyLocalDateInt(c.finishedDate, clock) >= dateInt
    );
  });
}
