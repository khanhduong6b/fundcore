import { Decimal, type DecimalInput, toDecimal } from './decimal';
import { ROUNDING, type RoundingRule, roundDecimal } from './rounding';

export type CurrencyCode = 'VND' | 'USD';

/** Tiền tệ bất biến. Không bao giờ chứa JS number. */
export class Money {
  private constructor(
    readonly amount: Decimal,
    readonly currency: CurrencyCode,
  ) {}

  static of(value: DecimalInput, currency: CurrencyCode = 'VND'): Money {
    return new Money(toDecimal(value, 'Money'), currency);
  }

  static zero(currency: CurrencyCode = 'VND'): Money {
    return new Money(new Decimal(0), currency);
  }

  static sum(items: readonly Money[], currency: CurrencyCode = 'VND'): Money {
    return items.reduce((acc, m) => acc.plus(m), Money.zero(currency));
  }

  plus(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.amount.plus(other.amount), this.currency);
  }

  minus(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.amount.minus(other.amount), this.currency);
  }

  /** Nhân với hệ số (tỷ lệ, số ngày/365, khối lượng...). */
  times(factor: DecimalInput | Quantityish): Money {
    const f = isQuantityish(factor) ? factor.value : toDecimal(factor, 'factor');
    return new Money(this.amount.times(f), this.currency);
  }

  dividedBy(divisor: DecimalInput): Money {
    const d = toDecimal(divisor, 'divisor');
    if (d.isZero()) throw new RangeError('Money.dividedBy: chia cho 0');
    return new Money(this.amount.dividedBy(d), this.currency);
  }

  negate(): Money {
    return new Money(this.amount.negated(), this.currency);
  }

  round(rule: RoundingRule = ROUNDING.VND): Money {
    return new Money(roundDecimal(this.amount, rule), this.currency);
  }

  max(other: Money): Money {
    this.assertSameCurrency(other);
    return this.amount.greaterThanOrEqualTo(other.amount) ? this : other;
  }

  isZero(): boolean {
    return this.amount.isZero();
  }
  isNegative(): boolean {
    return this.amount.isNegative() && !this.amount.isZero();
  }
  equals(other: Money): boolean {
    return this.currency === other.currency && this.amount.equals(other.amount);
  }
  compare(other: Money): -1 | 0 | 1 {
    this.assertSameCurrency(other);
    return this.amount.comparedTo(other.amount) as -1 | 0 | 1;
  }

  /** Chuỗi thập phân đầy đủ, dùng để ghi Decimal128 vào Mongo. */
  toString(): string {
    return this.amount.toFixed();
  }
  toJSON(): { amount: string; currency: CurrencyCode } {
    return { amount: this.toString(), currency: this.currency };
  }

  private assertSameCurrency(other: Money): void {
    if (other.currency !== this.currency) {
      throw new TypeError(`Không cộng/trừ khác tiền tệ: ${this.currency} vs ${other.currency}`);
    }
  }
}

interface Quantityish {
  readonly value: Decimal;
  readonly kind: 'quantity';
}
function isQuantityish(x: unknown): x is Quantityish {
  return typeof x === 'object' && x !== null && (x as Quantityish).kind === 'quantity';
}
