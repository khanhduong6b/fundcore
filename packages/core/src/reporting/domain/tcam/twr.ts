import { Decimal } from '@fundcore/kernel';
import type { LegacyIndexPoint, LegacyTwr } from '../../../integration';

export interface EnrichedTwr {
  readonly clientId: string;
  readonly dateInt: number;
  readonly values: Readonly<Record<string, string>>;
}

/**
 * Port của tcamController.enrichTwrWithVnindexRaw:
 *  vnindexRaw     = giá trị VNINDEX ngày đó; nếu thiếu: prevVnindex × (1 + vnindex)
 *  prevVnindexRaw = giá trị VNINDEX phiên trước trong khoảng truy vấn; nếu thiếu: prevVnindex
 */
export function enrichTwrWithIndex(rows: readonly LegacyTwr[], index: readonly LegacyIndexPoint[]): EnrichedTwr[] {
  const cur = new Map<number, string>();
  const prev = new Map<number, string | undefined>();
  let p: string | undefined;
  for (const pt of index) {
    cur.set(pt.dateInt, pt.value);
    prev.set(pt.dateInt, p);
    p = pt.value;
  }
  return rows.map((r) => {
    const v: Record<string, string> = { ...r.values };
    const raw = cur.get(r.dateInt);
    if (raw !== undefined) v.vnindexRaw = raw;
    else if (r.values.vnindex !== undefined && r.values.prevVnindex !== undefined) {
      v.vnindexRaw = new Decimal(r.values.prevVnindex).times(new Decimal(1).plus(r.values.vnindex)).toFixed();
    }
    const prevRaw = prev.get(r.dateInt);
    if (prevRaw !== undefined) v.prevVnindexRaw = prevRaw;
    else if (r.values.prevVnindex !== undefined) v.prevVnindexRaw = r.values.prevVnindex;
    return { clientId: r.clientId, dateInt: r.dateInt, values: v };
  });
}

/** twr từ đầu HĐ = twr / twr(ngày bắt đầu HĐ) − 1 (getDanhMucKhachHangReport); thiếu mốc => null (finsupport ra NaN/Infinity) */
export function twrSinceAnchor(twr: string | undefined, anchor: string | undefined): string | null {
  if (twr === undefined || anchor === undefined) return null;
  const a = new Decimal(anchor);
  if (a.isZero()) return null;
  return new Decimal(twr).dividedBy(a).minus(1).toFixed();
}
