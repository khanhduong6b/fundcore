import type { BusinessDayDto, ClosePriceDto, IsoDate } from '@fundcore/contracts';
import { BusinessDate } from '@fundcore/kernel';
import { DEFAULT_CALENDAR, enumerateDates, isBusinessDayByRule } from '../../reference';
import { AdapterNotImplementedError, type FlexReadPort, type SourceRecord } from '../domain/ports';
import { VN_HOLIDAYS_SAMPLE } from './vn-holidays.sample';

/**
 * Adapter Flex dạng STUB, chỉ đọc: lịch làm việc = T2-T6 trừ ngày nghỉ mẫu.
 * Phase 1 thay bằng FlexLiveAdapter (Oracle/API Flex: isWorkingDay, getListBusDateNew...).
 */
export class FlexStubAdapter implements FlexReadPort {
  readonly system = 'FLEX' as const;
  private readonly holidays = new Set(Object.keys(VN_HOLIDAYS_SAMPLE));

  async getBusinessDays(from: IsoDate, to: IsoDate): Promise<BusinessDayDto[]> {
    return enumerateDates(BusinessDate.parse(from), BusinessDate.parse(to)).map((d) => ({
      calendar: DEFAULT_CALENDAR,
      date: d.iso,
      isBusinessDay: isBusinessDayByRule(d, this.holidays),
      source: 'FLEX_STUB',
      note: VN_HOLIDAYS_SAMPLE[d.iso],
    }));
  }

  async getClosePrices(_date: IsoDate, _symbols?: readonly string[]): Promise<ClosePriceDto[]> {
    return [];
  }

  async getStockPortfolio(): Promise<SourceRecord<Record<string, unknown>>[]> {
    throw new AdapterNotImplementedError('FLEX', 'getStockPortfolio');
  }

  async getCashMovements(): Promise<SourceRecord<Record<string, unknown>>[]> {
    throw new AdapterNotImplementedError('FLEX', 'getCashMovements');
  }
}
