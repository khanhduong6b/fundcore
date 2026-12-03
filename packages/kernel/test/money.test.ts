import { describe, expect, it } from 'vitest';
import { Money, Quantity, ROUNDING } from '../src';

describe('Money', () => {
  it('cộng chính xác, không sai số float', () => {
    const a = Money.of('0.1');
    const b = Money.of('0.2');
    expect(a.plus(b).toString()).toBe('0.3');
  });

  it('cấm JS number ở runtime', () => {
    expect(() => Money.of(100 as unknown as string)).toThrow(TypeError);
  });

  it('từ chối chuỗi không phải số', () => {
    expect(() => Money.of('1,000')).toThrow(TypeError);
  });

  it('nhận Decimal128-like (toString) từ Mongo', () => {
    const fromMongo = { toString: () => '123456789012345.678901' };
    expect(Money.of(fromMongo).toString()).toBe('123456789012345.678901');
  });

  it('làm tròn VND nửa lên', () => {
    expect(Money.of('1000.5').round(ROUNDING.VND).toString()).toBe('1001');
    expect(Money.of('1000.49').round().toString()).toBe('1000');
  });

  it('phí quản lý kiểu finsupport: số tiền × (ngày/365) × tỷ lệ', () => {
    const amount = Money.of('1000000000');
    const fee = amount.times('31').dividedBy('365').times('0.015').round(ROUNDING.VND);
    expect(fee.toString()).toBe('1273973');
  });

  it('giá × khối lượng', () => {
    const v = Money.of('25350').times(Quantity.of('1200'));
    expect(v.toString()).toBe('30420000');
  });

  it('không cộng khác tiền tệ', () => {
    expect(() => Money.of('1').plus(Money.of('1', 'USD'))).toThrow(TypeError);
  });

  it('CCQ cắt bỏ phần lẻ (FUND_UNITS)', () => {
    expect(Quantity.of('123.4599').round(ROUNDING.FUND_UNITS).toString()).toBe('123.45');
  });
});
