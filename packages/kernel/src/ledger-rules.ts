import { Money } from './money';

export interface LedgerLineAmount {
  readonly accountCode: string;
  readonly debit: Money;
  readonly credit: Money;
}

export class UnbalancedEntryError extends Error {
  constructor(
    readonly totalDebit: Money,
    readonly totalCredit: Money,
  ) {
    super(`Bút toán không cân: Nợ ${totalDebit.toString()} ≠ Có ${totalCredit.toString()}`);
    this.name = 'UnbalancedEntryError';
  }
}

/**
 * Bất biến sổ cái kép, được kiểm tra trong domain service TRƯỚC khi commit transaction Mongo:
 *  - ít nhất 2 dòng; mỗi dòng chỉ Nợ hoặc Có, không âm, không đồng thời 0
 *  - Σ Nợ = Σ Có (cùng tiền tệ)
 */
export function assertBalanced(lines: readonly LedgerLineAmount[]): { total: Money } {
  if (lines.length < 2) throw new Error('Bút toán phải có ít nhất 2 dòng');
  const currency = lines[0]?.debit.currency ?? 'VND';
  for (const [i, l] of lines.entries()) {
    if (l.debit.isNegative() || l.credit.isNegative()) throw new Error(`Dòng ${i + 1}: số tiền âm`);
    if (!l.debit.isZero() && !l.credit.isZero()) throw new Error(`Dòng ${i + 1}: vừa Nợ vừa Có`);
    if (l.debit.isZero() && l.credit.isZero()) throw new Error(`Dòng ${i + 1}: số tiền bằng 0`);
  }
  const totalDebit = Money.sum(
    lines.map((l) => l.debit),
    currency,
  );
  const totalCredit = Money.sum(
    lines.map((l) => l.credit),
    currency,
  );
  if (!totalDebit.equals(totalCredit)) throw new UnbalancedEntryError(totalDebit, totalCredit);
  return { total: totalDebit };
}

/** Bút toán đảo: hoán đổi Nợ/Có. Sổ cái không sửa/xóa, chỉ đảo. */
export function reverseLines<T extends LedgerLineAmount>(lines: readonly T[]): T[] {
  return lines.map((l) => ({ ...l, debit: l.credit, credit: l.debit }));
}
