import type DecimalBase from 'decimal.js';
import { Decimal } from './decimal';

export type RoundingMode = 'HALF_UP' | 'HALF_EVEN' | 'DOWN' | 'UP';

const MODE: Record<RoundingMode, DecimalBase.Rounding> = {
  HALF_UP: Decimal.ROUND_HALF_UP,
  HALF_EVEN: Decimal.ROUND_HALF_EVEN,
  DOWN: Decimal.ROUND_DOWN,
  UP: Decimal.ROUND_UP,
};

export interface RoundingRule {
  readonly name: string;
  readonly scale: number;
  readonly mode: RoundingMode;
}

/**
 * Quy tắc làm tròn tập trung. Mọi phép làm tròn nghiệp vụ phải dùng 1 rule có tên ở đây
 * để golden test và kiểm toán truy được. Điều chỉnh theo điều lệ quỹ / chính sách kế toán.
 */
export const ROUNDING = {
  /** Tiền VND hạch toán: đồng, làm tròn nửa lên */
  VND: { name: 'VND', scale: 0, mode: 'HALF_UP' },
  /** Phí tích lũy trung gian: giữ 6 số lẻ, chỉ làm tròn VND khi hạch toán */
  FEE_ACCRUAL: { name: 'FEE_ACCRUAL', scale: 6, mode: 'HALF_UP' },
  /** NAV trên 1 đơn vị CCQ: 2 số lẻ */
  NAV_PER_UNIT: { name: 'NAV_PER_UNIT', scale: 2, mode: 'HALF_UP' },
  /** Số lượng CCQ phân bổ: 2 số lẻ, cắt bỏ (không làm tròn lên cho NĐT) */
  FUND_UNITS: { name: 'FUND_UNITS', scale: 2, mode: 'DOWN' },
  /** Số lượng cổ phiếu: nguyên */
  SHARES: { name: 'SHARES', scale: 0, mode: 'DOWN' },
  /** Giá vốn bình quân: 4 số lẻ */
  AVG_COST: { name: 'AVG_COST', scale: 4, mode: 'HALF_UP' },
  /** Tỷ suất (TWR, tỷ lệ phí): 10 số lẻ */
  RATE: { name: 'RATE', scale: 10, mode: 'HALF_EVEN' },
} as const satisfies Record<string, RoundingRule>;

export function roundDecimal(value: Decimal, rule: RoundingRule): Decimal {
  return value.toDecimalPlaces(rule.scale, MODE[rule.mode]);
}
