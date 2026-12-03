import { describe, expect, it } from 'vitest';
import { assertBalanced, Money, reverseLines, UnbalancedEntryError } from '../src';

const line = (accountCode: string, d: string, c: string) => ({
  accountCode,
  debit: Money.of(d),
  credit: Money.of(c),
});

describe('ledger rules', () => {
  it('bút toán cân', () => {
    expect(assertBalanced([line('1121', '100', '0'), line('3388', '0', '100')]).total.toString()).toBe('100');
  });
  it('bút toán lệch bị chặn', () => {
    expect(() => assertBalanced([line('1121', '100', '0'), line('3388', '0', '99')])).toThrow(UnbalancedEntryError);
  });
  it('đảo bút toán vẫn cân và triệt tiêu', () => {
    const lines = [line('1121', '100', '0'), line('3388', '0', '100')];
    const rev = reverseLines(lines);
    assertBalanced(rev);
    expect(rev[0]?.credit.toString()).toBe('100');
  });
});
