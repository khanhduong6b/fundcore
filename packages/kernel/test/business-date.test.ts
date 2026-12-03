import { describe, expect, it } from 'vitest';
import { BusinessDate } from '../src';

describe('BusinessDate', () => {
  it('parse + dateInt tương thích finsupport', () => {
    expect(BusinessDate.parse('2026-12-03').toDateInt()).toBe(20261203);
    expect(BusinessDate.fromDateInt(20261203).iso).toBe('2026-12-03');
  });
  it('từ chối ngày không tồn tại', () => {
    expect(() => BusinessDate.parse('2026-02-30')).toThrow(RangeError);
  });
  it('cuối tuần & cộng ngày', () => {
    const fri = BusinessDate.parse('2026-12-04');
    expect(fri.isWeekend()).toBe(false);
    expect(fri.addDays(1).isWeekend()).toBe(true);
    expect(fri.daysUntil(BusinessDate.parse('2026-12-31'))).toBe(27);
  });
  it('today theo Asia/Ho_Chi_Minh', () => {
    // 2026-12-03T18:30Z = 01:30 ngày 04/12 giờ VN
    expect(BusinessDate.today('Asia/Ho_Chi_Minh', new Date('2026-12-03T18:30:00Z')).iso).toBe('2026-12-04');
  });
});
