import { Decimal } from '@fundcore/kernel';
import type { LegacyTwr } from '../../../integration';

const D = (v: string | undefined) => new Decimal(v ?? '0');
const dayMs = 86_400_000;
const utcOf = (dateInt: number) =>
  Date.UTC(Math.trunc(dateInt / 10000), (Math.trunc(dateInt / 100) % 100) - 1, dateInt % 100);

/** lãi suất tham chiếu 6%/năm của báo cáo khách hàng */
export const REFERENCE_RATE: Decimal = new Decimal('0.06');

export interface CumulativeTwr {
  readonly dateInt: number;
  readonly twr: Decimal;
  readonly vnindex: Decimal;
  readonly interest: Decimal;
}

/** = transformTwrData: TWR & VNINDEX lũy kế (tích 1+x), lãi suất tham chiếu tuyến tính theo ngày */
export function cumulativeTwr(rows: readonly LegacyTwr[]): CumulativeTwr[] {
  if (rows.length === 0) return [];
  const start = utcOf(rows[0]?.dateInt ?? 0);
  const span = Math.ceil((utcOf(rows[rows.length - 1]?.dateInt ?? 0) - start) / dayMs);
  let t = new Decimal(1);
  let v = new Decimal(1);
  return rows.map((r) => {
    const diff = Math.ceil((utcOf(r.dateInt) - start) / dayMs);
    t = t.times(new Decimal(1).plus(D(r.values.twr)));
    v = v.times(new Decimal(1).plus(D(r.values.vnindex)));
    return {
      dateInt: r.dateInt,
      twr: t.minus(1),
      vnindex: v.minus(1),
      interest: span > 0 ? new Decimal(diff).dividedBy(span).times(REFERENCE_RATE) : new Decimal(0),
    };
  });
}

/** % tăng trưởng (a/b - 1)*100, 0 nếu b ≤ 0 */
export const growthPct = (a: Decimal, b: Decimal): Decimal =>
  b.greaterThan(0) ? a.dividedBy(b).minus(1).times(100) : new Decimal(0);

export const EXPENSE_DESCRIPTION: Readonly<Record<'vi' | 'en', Readonly<Record<string, string>>>> = {
  vi: {
    VonKyMoi: 'Tiền góp vốn đầu tư - kỳ mới',
    NB101: 'Tiền góp vốn đầu tư - lần đầu',
    NB102: 'Tiền góp vốn đầu tư - lần tiếp theo',
    NB201: 'Rút tiền giảm vốn đầu tư',
  },
  en: {
    VonKyMoi: 'Initial Capital',
    NB101: 'Initial Capital',
    NB102: 'Additional Investment',
    NB201: 'Withdrawal of Investment',
  },
};
export const expenseDescription = (code: string, language: string) =>
  language === 'vi' ? (EXPENSE_DESCRIPTION.vi[code] ?? 'Tiền') : (EXPENSE_DESCRIPTION.en[code] ?? 'Money');
