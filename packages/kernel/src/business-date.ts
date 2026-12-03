const RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Ngày nghiệp vụ (không giờ, không múi giờ) dạng YYYY-MM-DD.
 * Mọi job EOD, NAV, giá đều khóa theo BusinessDate, không theo Date/timestamp.
 */
export class BusinessDate {
  private constructor(readonly iso: string) {}

  static parse(value: string): BusinessDate {
    const m = RE.exec(value);
    if (!m) throw new TypeError(`BusinessDate: '${value}' phải có dạng YYYY-MM-DD`);
    const [, y, mo, d] = m;
    const dt = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)));
    if (dt.toISOString().slice(0, 10) !== value) throw new RangeError(`BusinessDate: ngày không tồn tại '${value}'`);
    return new BusinessDate(value);
  }

  /** Tương thích finsupport: dateInt YYYYMMDD (vd 20261203). */
  static fromDateInt(dateInt: number): BusinessDate {
    const s = String(dateInt);
    if (!/^\d{8}$/.test(s)) throw new TypeError(`BusinessDate.fromDateInt: ${dateInt}`);
    return BusinessDate.parse(`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`);
  }

  /** Ngày hôm nay theo múi giờ nghiệp vụ (mặc định Asia/Ho_Chi_Minh). */
  static today(timeZone = 'Asia/Ho_Chi_Minh', now: Date = new Date()): BusinessDate {
    const s = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
      now,
    );
    return BusinessDate.parse(s);
  }

  toDateInt(): number {
    return Number(this.iso.replaceAll('-', ''));
  }

  /** 0 = Chủ nhật ... 6 = Thứ bảy */
  dayOfWeek(): number {
    return this.toUtcDate().getUTCDay();
  }
  isWeekend(): boolean {
    const d = this.dayOfWeek();
    return d === 0 || d === 6;
  }
  addDays(n: number): BusinessDate {
    const dt = this.toUtcDate();
    dt.setUTCDate(dt.getUTCDate() + n);
    return new BusinessDate(dt.toISOString().slice(0, 10));
  }
  compare(o: BusinessDate): -1 | 0 | 1 {
    return this.iso < o.iso ? -1 : this.iso > o.iso ? 1 : 0;
  }
  equals(o: BusinessDate): boolean {
    return this.iso === o.iso;
  }
  /** Số ngày lịch từ this tới other (other - this). */
  daysUntil(other: BusinessDate): number {
    return Math.round((other.toUtcDate().getTime() - this.toUtcDate().getTime()) / 86_400_000);
  }
  toString(): string {
    return this.iso;
  }
  toJSON(): string {
    return this.iso;
  }
  private toUtcDate(): Date {
    return new Date(`${this.iso}T00:00:00.000Z`);
  }
}
