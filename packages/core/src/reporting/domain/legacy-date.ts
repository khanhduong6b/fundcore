import { BusinessDate } from '@fundcore/kernel';

/**
 * Tái hiện cách finsupport đổi Date -> ngày (dateInt YYYYMMDD) để port trung thành.
 *
 * - `TimeUtil.getStrDate('YYYYMMDD', d)` dùng giờ địa phương của server (LEGACY_TZ) và
 *   **trả về ngày hôm nay khi d = null/undefined** (getDateISO: `if (!yourDate) yourDate = new Date()`).
 * - Một số chỗ (calculateFees) dùng `new Date(d).toISOString()` => ngày theo UTC.
 * - `TimeUtil.countDaysV2(a, b)` = số ngày lịch giữa hai nửa đêm địa phương.
 */
export interface LegacyClock {
  /** múi giờ server finsupport (FINSUPPORT_LEGACY_TZ) */
  readonly tz: string;
  /** "hôm nay" được tiêm vào để kết quả tất định (test/golden) */
  readonly today: BusinessDate;
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string): Intl.DateTimeFormat {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
    fmtCache.set(tz, f);
  }
  return f;
}

/** Ngày địa phương của một thời điểm; null => null */
export function localDate(instant: string | null | undefined, tz: string): BusinessDate | null {
  if (!instant) return null;
  const d = new Date(instant);
  if (Number.isNaN(d.getTime())) return null;
  return BusinessDate.parse(fmt(tz).format(d));
}

/** = Number(TimeUtil.getStrDate('YYYYMMDD', instant)) - null => hôm nay (hành vi finsupport) */
export function legacyLocalDateInt(instant: string | null | undefined, clock: LegacyClock): number {
  return (localDate(instant, clock.tz) ?? clock.today).toDateInt();
}

/** = Number(new Date(instant).toISOString().split('T')[0].replaceAll('-', '')) */
export function legacyUtcDateInt(instant: string | null | undefined): number | null {
  if (!instant) return null;
  const d = new Date(instant);
  if (Number.isNaN(d.getTime())) return null;
  return Number(d.toISOString().slice(0, 10).replaceAll('-', ''));
}

/** = TimeUtil.countDaysV2(from, to) */
export function countDaysV2(from: BusinessDate, to: BusinessDate): number {
  return from.daysUntil(to);
}
