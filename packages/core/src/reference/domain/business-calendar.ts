import { BusinessDate } from '@fundcore/kernel';

export const DEFAULT_CALENDAR = 'VN-EXCHANGE';

/** Lịch mặc định khi chưa có dữ liệu Flex: T2-T6 trừ ngày nghỉ truyền vào. Hàm thuần. */
export function isBusinessDayByRule(date: BusinessDate, holidays: ReadonlySet<string>): boolean {
  return !date.isWeekend() && !holidays.has(date.iso);
}

export function previousBusinessDayByRule(date: BusinessDate, holidays: ReadonlySet<string>): BusinessDate {
  let d = date.addDays(-1);
  for (let i = 0; i < 30; i++, d = d.addDays(-1)) {
    if (isBusinessDayByRule(d, holidays)) return d;
  }
  throw new Error(`Không tìm được ngày làm việc trước ${date.iso} trong 30 ngày`);
}

export function enumerateDates(from: BusinessDate, to: BusinessDate): BusinessDate[] {
  const out: BusinessDate[] = [];
  for (let d = from; d.compare(to) <= 0; d = d.addDays(1)) out.push(d);
  return out;
}
