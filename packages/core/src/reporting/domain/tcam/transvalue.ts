import { Decimal, Money } from '@fundcore/kernel';
import type { BravoVsdTrade } from '../../../integration';

export interface TransValueRow {
  readonly securityCode: string;
  readonly paymentAmount: Money;
  /** tỷ trọng 0..1 */
  readonly ratio: Decimal;
  /** ngưỡng % (vd 30 = 30%); undefined nếu chưa cấu hình */
  readonly threshold: Decimal | undefined;
  readonly status: string;
}

export const RELATED_SECURITIES_COMPANY = 'TCSC';

/**
 * Port của getTotalTransValueCTCK / downloadReportTransValueCTCK:
 * gom PaymentAmount theo CTCK (thứ tự xuất hiện - `sort((a,b) => a.securityCode - b.securityCode)` của
 * finsupport trừ chuỗi ra NaN nên không đổi thứ tự), tỷ trọng = phần / tổng, cảnh báo khi tỷ trọng% > ngưỡng.
 */
export function aggregateTransValue(
  trades: readonly BravoVsdTrade[],
  thresholds: readonly { securityCode: string; threshold: string }[],
): { rows: TransValueRow[]; total: Money } {
  const by = new Map<string, Money>();
  for (const t of trades)
    by.set(t.securityCode, (by.get(t.securityCode) ?? Money.zero()).plus(Money.of(t.paymentAmount)));
  const th = new Map<string, Decimal>();
  for (const x of thresholds) th.set(x.securityCode, new Decimal(x.threshold));
  const total = Money.sum([...by.values()]);
  const rows = [...by.entries()].map(([securityCode, amt]) => {
    const ratio = total.isZero() ? new Decimal(0) : amt.amount.dividedBy(total.amount);
    const threshold = th.get(securityCode);
    let status = '-';
    if (threshold !== undefined && ratio.times(100).greaterThan(threshold)) {
      status = securityCode === RELATED_SECURITIES_COMPANY ? 'CẢNH BÁO VƯỢT CTY CÓ LIÊN QUAN' : 'CẢNH BÁO VƯỢT';
    }
    return { securityCode, paymentAmount: amt, ratio, threshold, status };
  });
  return { rows, total };
}
