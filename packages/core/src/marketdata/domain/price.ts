import type { BusinessDate, Money } from '@fundcore/kernel';

export interface ClosePrice {
  readonly symbol: string;
  readonly date: BusinessDate;
  readonly close: Money;
  readonly source: string;
}

/** Thứ tự ưu tiên nguồn giá khi có nhiều nguồn cùng ngày (cấu hình được về sau). */
export const DEFAULT_PRICE_SOURCE_PRIORITY = ['MANUAL', 'FLEX', 'MDDS', 'FIINPRO'] as const;
