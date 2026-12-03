import { BusinessDate } from '@fundcore/kernel';
import { Injectable } from '@nestjs/common';
import { isBusinessDayByRule, ReferenceFacade } from '../../reference';

/**
 * = HolidayController.getNearestWorkingDayInFuture của finsupport: ngày làm việc đầu tiên ≥ date.
 * Dùng lịch business_days của fundcore; ngày chưa có trong lịch thì dùng quy tắc T2–T6.
 */
@Injectable()
export class WorkingDays {
  constructor(private readonly reference: ReferenceFacade) {}

  async nearestOnOrAfter(date: BusinessDate): Promise<BusinessDate> {
    let d = date;
    for (let i = 0; i < 60; i++) {
      const known = await this.reference.isBusinessDay(d);
      if (known ?? isBusinessDayByRule(d, new Set())) return d;
      d = d.addDays(1);
    }
    return date;
  }

  private async isWorking(d: BusinessDate): Promise<boolean> {
    return (await this.reference.isBusinessDay(d)) ?? isBusinessDayByRule(d, new Set());
  }

  /** = FlexService.getLastWorkingDay: ngày làm việc gần nhất TRƯỚC date (tìm trong 30 ngày) */
  async lastBefore(date: BusinessDate): Promise<BusinessDate | null> {
    for (let i = 1; i <= 30; i++) if (await this.isWorking(date.addDays(-i))) return date.addDays(-i);
    return null;
  }

  /** = Util.getRecentWorkingDay: date nếu là ngày làm việc, ngược lại ngày làm việc trước đó */
  async recentOnOrBefore(date: BusinessDate): Promise<BusinessDate> {
    return (await this.isWorking(date)) ? date : ((await this.lastBefore(date)) ?? date);
  }

  async isWorkingDay(date: BusinessDate): Promise<boolean> {
    return this.isWorking(date);
  }
}

export { BusinessDate };
