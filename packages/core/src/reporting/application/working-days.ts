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
}

export { BusinessDate };
