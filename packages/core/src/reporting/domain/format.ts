import { Decimal } from '@fundcore/kernel';
import type { CellValue, ReportColumn } from './report-model';

const group = (int: string) => int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** Định dạng số kiểu Việt Nam (1.234.567,89) từ Decimal, không qua JS number */
export function formatDecimalVi(d: Decimal, scale: number): string {
  const s = d.toDecimalPlaces(scale, Decimal.ROUND_HALF_UP).toFixed(scale);
  const neg = s.startsWith('-');
  const [int = '0', frac] = (neg ? s.slice(1) : s).split('.');
  const out = group(int) + (frac ? `,${frac}` : '');
  return neg && !/^0(,0*)?$/.test(out) ? `-${out}` : out;
}

function asDecimal(v: CellValue): Decimal | null {
  if (v === null || v === undefined || v === '') return null;
  try {
    return new Decimal(typeof v === 'number' ? String(v) : v);
  } catch {
    return null;
  }
}

/** Chuỗi hiển thị cho ô báo cáo (Pug, PDF) */
export function formatCell(v: CellValue, c: ReportColumn): string {
  if (v === null || v === undefined) return '';
  switch (c.type) {
    case 'money': {
      const d = asDecimal(v);
      return d ? formatDecimalVi(d, c.scale ?? 0) : String(v);
    }
    case 'decimal':
    case 'ratio': {
      const d = asDecimal(v);
      return d ? formatDecimalVi(d, c.scale ?? 4) : String(v);
    }
    case 'percent': {
      const d = asDecimal(v);
      return d ? `${formatDecimalVi(d.times(100), c.scale ?? 2)}%` : String(v);
    }
    case 'int':
      return typeof v === 'number' ? group(String(v)) : String(v);
    case 'date': {
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v));
      return m ? `${m[3]}/${m[2]}/${m[1]}` : String(v);
    }
    default:
      return String(v);
  }
}

export const isNumericColumn = (c: ReportColumn) => c.type !== 'text' && c.type !== 'date';
