import DecimalBase from 'decimal.js';

/**
 * Decimal riêng của fundcore (không dùng chung cấu hình global của decimal.js).
 * precision 40 chữ số có nghĩa: đủ cho VND tới hàng triệu tỷ với 8+ chữ số thập phân.
 */
export const Decimal = DecimalBase.clone({
  precision: 40,
  rounding: DecimalBase.ROUND_HALF_UP,
  toExpNeg: -30,
  toExpPos: 40,
});
export type Decimal = InstanceType<typeof Decimal>;

/** Giá trị số được phép đưa vào kernel. KHÔNG có `number` - cấm JS Number cho tiền/khối lượng. */
export type DecimalInput = string | bigint | Decimal | DecimalLike;

/** Bất kỳ object nào có toString() trả chuỗi số thập phân (vd. bson Decimal128 của Mongo). */
export interface DecimalLike {
  toString(): string;
  readonly _bsontype?: 'Decimal128';
}

export function toDecimal(value: DecimalInput, field = 'value'): Decimal {
  if (typeof value === 'number') {
    throw new TypeError(
      `${field}: không được dùng JS number cho tiền/khối lượng; hãy truyền string, bigint, Decimal hoặc Decimal128`,
    );
  }
  if (value === null || value === undefined) {
    throw new TypeError(`${field}: giá trị rỗng`);
  }
  if (value instanceof Decimal) return value;
  if (typeof value === 'bigint') return new Decimal(value.toString());
  const s = typeof value === 'string' ? value.trim() : value.toString();
  if (!/^[-+]?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/.test(s)) {
    throw new TypeError(`${field}: '${s}' không phải số thập phân hợp lệ`);
  }
  return new Decimal(s);
}
