import { Decimal, type DecimalInput, toDecimal } from './decimal';
import { ROUNDING, type RoundingRule, roundDecimal } from './rounding';

/** Khối lượng (cổ phiếu, trái phiếu, CCQ). Bất biến, không dùng JS number. */
export class Quantity {
  readonly kind = 'quantity' as const;
  private constructor(readonly value: Decimal) {}

  static of(value: DecimalInput): Quantity {
    return new Quantity(toDecimal(value, 'Quantity'));
  }
  static zero(): Quantity {
    return new Quantity(new Decimal(0));
  }
  plus(o: Quantity): Quantity {
    return new Quantity(this.value.plus(o.value));
  }
  minus(o: Quantity): Quantity {
    return new Quantity(this.value.minus(o.value));
  }
  times(factor: DecimalInput): Quantity {
    return new Quantity(this.value.times(toDecimal(factor, 'factor')));
  }
  round(rule: RoundingRule = ROUNDING.SHARES): Quantity {
    return new Quantity(roundDecimal(this.value, rule));
  }
  isZero(): boolean {
    return this.value.isZero();
  }
  equals(o: Quantity): boolean {
    return this.value.equals(o.value);
  }
  toString(): string {
    return this.value.toFixed();
  }
  toJSON(): string {
    return this.toString();
  }
}
