import { Decimal } from '@fundcore/kernel';

/** Dòng SoNhatKyChung Misa (Proc_GL_GeneralDiaryBook) – chỉ các cột dùng tới. */
export type JournalRow = Readonly<Record<string, unknown>>;

const Z = new Decimal(0);
const dec = (v: unknown): Decimal => {
  if (v === null || v === undefined || v === '') return Z;
  const s = String(v).trim();
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : Z;
};

/** = soNhatKyChung.filter(AccountNumber===acc && CorrespondingAccountNumber===corr).reduce(+DebitAmount) */
export function journalSum(rows: readonly JournalRow[], acc: string, corr: string): Decimal {
  let s = Z;
  for (const r of rows)
    if (String(r.AccountNumber ?? '') === acc && String(r.CorrespondingAccountNumber ?? '') === corr)
      s = s.plus(dec(r.DebitAmount));
  return s;
}

export interface TcifKqhdkdMonth {
  readonly dauTuCK: Decimal;
  readonly doanhThuBanCK: Decimal;
  readonly coTuc: Decimal;
  readonly laiTienGui: Decimal;
  readonly doanhThu: Decimal;
  readonly loiNhuanTT: Decimal;
}

/** Lợi nhuận sau thuế kỳ (9111↔4211 + 9112↔4212) – dùng chung F3 / F5 */
export function tcifProfit(rows: readonly JournalRow[]): Decimal {
  return journalSum(rows, '9111', '4211')
    .minus(journalSum(rows, '4211', '9111'))
    .plus(journalSum(rows, '9112', '4212'))
    .minus(journalSum(rows, '4212', '9112'));
}

/** = TcifController.getDataKqHdKd (một tháng) */
export function tcifKqhdkdMonth(rows: readonly JournalRow[]): TcifKqhdkdMonth {
  const dauTuCK = journalSum(rows, '5115', '9112').minus(journalSum(rows, '9112', '5115'));
  const doanhThuBanCK = journalSum(rows, '5114', '9111').minus(journalSum(rows, '9111', '63214'));
  const coTuc = journalSum(rows, '5111', '9111');
  const laiTienGui = journalSum(rows, '51131', '9111')
    .plus(journalSum(rows, '51132', '9111'))
    .minus(journalSum(rows, '9111', '51132'));
  return {
    dauTuCK,
    doanhThuBanCK,
    coTuc,
    laiTienGui,
    doanhThu: dauTuCK.plus(doanhThuBanCK).plus(coTuc).plus(laiTienGui),
    loiNhuanTT: tcifProfit(rows),
  };
}

export interface QuarterRef {
  readonly year: number;
  readonly quarter: number;
  readonly startMonth: number;
  readonly endMonth: number;
}

/** = getDataROAROAEQuy: quý chọn và 3 quý trước đó (tăng dần) */
export function lastFourQuarters(year: number, quarter: number): QuarterRef[] {
  let y = year;
  let q = quarter - 3;
  while (q <= 0) {
    q += 4;
    y -= 1;
  }
  const out: QuarterRef[] = [];
  for (let i = 0; i < 4; i++) {
    out.push({ year: y, quarter: q, startMonth: (q - 1) * 3 + 1, endMonth: q * 3 });
    q++;
    if (q > 4) {
      q = 1;
      y++;
    }
  }
  return out;
}

export interface AccountBalanceRow {
  readonly dateInt: number;
  readonly accountNumber: string;
  readonly closingDebit: string;
  readonly closingCredit: string;
}

export interface RoaRoaeQuarter {
  readonly year: number;
  readonly quarter: number;
  readonly loiNhuan: Decimal;
  readonly vonChuSoHuuDK: Decimal;
  readonly vonChuSoHuuCK: Decimal;
  /** null khi mẫu số = 0 (finsupport ra Infinity/NaN) */
  readonly roae: Decimal | null;
  readonly tongTaiSanDK: Decimal;
  readonly tongTaiSanCK: Decimal;
  readonly roaa: Decimal | null;
}

function bal(rows: readonly AccountBalanceRow[], acc: string, dateInt: number) {
  const r = rows.find((x) => x.accountNumber === acc && x.dateInt === dateInt);
  return { d: dec(r?.closingDebit), c: dec(r?.closingCredit) };
}

/** VCSH = 411 Có + (421 Có − 421 Nợ); Tổng TS = 112 + (121 N − C) + 128 + (131 N − C) – theo dư cuối ngày lưu trong tcam_tcif_account_balance */
export function roaRoaeQuarter(
  q: QuarterRef,
  profit: Decimal,
  balances: readonly AccountBalanceRow[],
  prevEndInt: number,
  curEndInt: number,
): RoaRoaeQuarter {
  const equity = (dt: number) => {
    const a411 = bal(balances, '411', dt);
    const a421 = bal(balances, '421', dt);
    return a411.c.plus(a421.c.minus(a421.d));
  };
  const assets = (dt: number) => {
    const a112 = bal(balances, '112', dt);
    const a121 = bal(balances, '121', dt);
    const a128 = bal(balances, '128', dt);
    const a131 = bal(balances, '131', dt);
    return a112.d.plus(a121.d).minus(a121.c).plus(a128.d).plus(a131.d).minus(a131.c);
  };
  const vonDK = equity(prevEndInt);
  const vonCK = equity(curEndInt);
  const tsDK = assets(prevEndInt);
  const tsCK = assets(curEndInt);
  const avgE = vonDK.plus(vonCK).div(2);
  const avgA = tsDK.plus(tsCK).div(2);
  return {
    year: q.year,
    quarter: q.quarter,
    loiNhuan: profit,
    vonChuSoHuuDK: vonDK,
    vonChuSoHuuCK: vonCK,
    roae: avgE.isZero() ? null : profit.div(avgE),
    tongTaiSanDK: tsDK,
    tongTaiSanCK: tsCK,
    roaa: avgA.isZero() ? null : profit.div(avgA),
  };
}

/** YYYYMMDD ngày cuối tháng (month 1–12); month=0 → 31/12 năm trước như new Date(y, 0, 0) */
export function lastDayOfMonthInt(year: number, month: number): number {
  const d = new Date(Date.UTC(year, month, 0));
  return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
}
