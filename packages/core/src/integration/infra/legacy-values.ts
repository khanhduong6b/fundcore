import type { DecimalString } from '@fundcore/contracts';

/**
 * Đổi giá trị số của finsupport (JS number float, Decimal128, chuỗi) sang chuỗi thập phân.
 * Đây là ranh giới duy nhất chấp nhận number: dữ liệu cũ lưu tiền dạng float.
 */
export function legacyDecimal(v: unknown, fallback: DecimalString = '0'): DecimalString {
  if (v === null || v === undefined || v === '') return fallback;
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : fallback;
  if (typeof v === 'bigint') return v.toString();
  if (typeof v === 'string') return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(v.trim()) ? v.trim() : fallback;
  if (typeof v === 'object' && v !== null && 'toString' in v) {
    const s = String(v);
    return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? s : fallback;
  }
  return fallback;
}

export function legacyDecimalOrNull(v: unknown): DecimalString | null {
  const s = legacyDecimal(v, '');
  return s === '' ? null : s;
}

export function legacyInstant(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function legacyString(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
}

export function legacyInt(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

/** Lấy mọi trường số của document thành map chuỗi thập phân (cho bản ghi strict:false như TWR, CustomerFee) */
export function numericFields(
  doc: Record<string, unknown>,
  exclude: readonly string[] = [],
): Record<string, DecimalString> {
  const out: Record<string, DecimalString> = {};
  for (const [k, v] of Object.entries(doc)) {
    if (exclude.includes(k) || k === '_id') continue;
    if (
      typeof v === 'number' ||
      (typeof v === 'object' && v !== null && (v as { _bsontype?: string })._bsontype === 'Decimal128')
    ) {
      const s = legacyDecimalOrNull(v);
      if (s !== null) out[k] = s;
    }
  }
  return out;
}
