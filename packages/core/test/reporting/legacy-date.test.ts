import { BusinessDate } from '@fundcore/kernel';
import { describe, expect, it } from 'vitest';
import { countDaysV2, legacyLocalDateInt, legacyUtcDateInt, localDate } from '../../src/reporting';

const clock = { tz: 'Asia/Ho_Chi_Minh', today: BusinessDate.parse('2026-12-03') };

describe('legacy-date (tái hiện TimeUtil của finsupport)', () => {
  it('Date lưu nửa đêm +07 => ngày địa phương khác ngày UTC', () => {
    const midnightVn = '2026-01-14T17:00:00.000Z'; // 2026-01-15 00:00 +07
    expect(legacyLocalDateInt(midnightVn, clock)).toBe(20260115);
    expect(legacyUtcDateInt(midnightVn)).toBe(20260114);
  });
  it('getStrDate(null) = hôm nay (được tiêm)', () => {
    expect(legacyLocalDateInt(null, clock)).toBe(20261203);
    expect(localDate(null, clock.tz)).toBeNull();
  });
  it('LEGACY_TZ cấu hình được', () => {
    expect(legacyLocalDateInt('2026-01-14T17:00:00.000Z', { ...clock, tz: 'UTC' })).toBe(20260114);
  });
  it('countDaysV2 đếm ngày lịch, kể cả qua năm nhuận', () => {
    expect(countDaysV2(BusinessDate.parse('2028-02-28'), BusinessDate.parse('2028-03-01'))).toBe(2);
    expect(countDaysV2(BusinessDate.parse('2026-01-05'), BusinessDate.parse('2026-01-05'))).toBe(0);
  });
});
