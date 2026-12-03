import { Decimal } from '@fundcore/kernel';

/** G7 – Hoa hồng CTV TCGF = getDataCommissionFeeByCtv / getDetailDataCommissionFeeByCtv */
type Row = Readonly<Record<string, unknown>>;
const Z = new Decimal(0);
const num = (v: unknown): Decimal => {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return Z;
  const s = String(v).trim();
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : Z;
};
const numOrNull = (v: unknown): Decimal | null => (v === null || v === undefined || v === '' ? null : num(v));

export interface CtvRange {
  readonly lowerBound: Decimal | null;
  readonly upperBound: Decimal | null;
  readonly rate: Decimal;
}
export interface CtvContract {
  readonly commissionFeeThreshold: Decimal;
  readonly contractRate: Decimal;
  readonly commissionRateRanges: readonly CtvRange[];
}
export interface CtvSettings {
  readonly interest: Decimal;
  readonly taxRate: Decimal;
  /** theo mã CTV (contractRateByCtv) */
  readonly byCtv: ReadonlyMap<string, CtvContract>;
  readonly defaultCtv: CtvContract;
}

const toContract = (c: Row): CtvContract => ({
  commissionFeeThreshold: num(c.commissionFeeThreshold),
  contractRate: num(c.contractRate),
  commissionRateRanges: (Array.isArray(c.commissionRateRanges) ? (c.commissionRateRanges as Row[]) : []).map((r) => ({
    lowerBound: numOrNull(r.lowerBound),
    upperBound: numOrNull(r.upperBound),
    rate: num(r.rate),
  })),
});

/** settings?.x || DEFAULT (giá trị 0/thiếu → mặc định) */
export function resolveCtvSettings(setting: Row | null, defaults: Row): CtvSettings {
  const or = (v: unknown, d: unknown) => (num(v).isZero() ? num(d) : num(v));
  const byCtv = new Map<string, CtvContract>();
  const list = setting && Array.isArray(setting.contractRateByCtv) ? (setting.contractRateByCtv as Row[]) : [];
  for (const c of list) {
    const k = String(c.ctvCode ?? '');
    if (!byCtv.has(k)) byCtv.set(k, toContract(c)); // .find → bản đầu tiên
  }
  return {
    interest: or(setting?.interest, defaults.interest),
    taxRate: or(setting?.taxRate, defaults.taxRate),
    byCtv,
    defaultCtv: toContract(defaults),
  };
}

/** daysDiff = ngày(to) − ngày(from) + 1 (chỉ phần ngày trong tháng, như finsupport) */
export const daysDiff = (fromIso: string, toIso: string) =>
  Number(toIso.slice(8, 10)) - Number(fromIso.slice(8, 10)) + 1; // allow-number: số ngày

export const isWholeMonth = (fromIso: string, toIso: string) => {
  const [y, m, d] = toIso.split('-').map(Number);
  return fromIso.slice(8, 10) === '01' && d === new Date(Date.UTC(y ?? 0, m ?? 1, 0)).getUTCDate();
};

export interface CtvCommissionRow {
  readonly ctv: string;
  readonly sellFee: Decimal;
  readonly mngtFee: Decimal;
  readonly aum: Decimal;
  readonly commissionRate: Decimal;
  readonly totalFee: Decimal;
  readonly isPayable: boolean;
  readonly commissionFee: Decimal;
  readonly monthLyPayAmount: Decimal;
  readonly tax: Decimal;
  readonly earnAmount: Decimal;
  readonly commissionFeeLeft: Decimal;
  readonly nav: Decimal;
}

const D365 = new Decimal(365);
const D12 = new Decimal(12);
const D100 = new Decimal(100);

export function ctvCommission(
  sources: readonly { source: string; investor: string }[],
  ndtNav: readonly Row[],
  trans: readonly Row[],
  settings: CtvSettings,
  days: number, // allow-number: số ngày
): CtvCommissionRow[] {
  const invToSrc = new Map<string, string>();
  const agg = new Map<string, { sellFee: Decimal; nav: Decimal }>();
  for (const s of sources) {
    invToSrc.set(s.investor, s.source);
    if (!agg.has(s.source)) agg.set(s.source, { sellFee: Z, nav: Z });
  }
  for (const t of trans) {
    const src = invToSrc.get(String(t.InvestorAccount ?? ''));
    const a = src !== undefined ? agg.get(src) : undefined;
    if (a) a.sellFee = a.sellFee.plus(num(t.S_ManagementFee));
  }
  for (const r of ndtNav) {
    const src = invToSrc.get(String(r.InvestorAccount ?? ''));
    const a = src !== undefined ? agg.get(src) : undefined;
    if (a) a.nav = a.nav.plus(num(r.NAV));
  }
  const dd = new Decimal(days);
  return [...agg.entries()].map(([ctv, d]) => {
    const c = settings.byCtv.get(ctv) ?? settings.defaultCtv;
    const aum = dd.isZero() ? Z : d.nav.div(dd);
    const range = c.commissionRateRanges.find((r) => {
      if (r.lowerBound === null) return r.upperBound !== null && aum.lte(r.upperBound.div(D12));
      if (r.upperBound === null) return aum.gte(r.lowerBound.div(D12));
      return aum.gt(r.lowerBound.div(D12)) && aum.lte(r.upperBound.div(D12));
    });
    const commissionRate = range?.rate ?? Z;
    const mngtFee = d.nav.times(settings.interest).div(D365);
    const totalFee = d.sellFee.plus(mngtFee);
    const commissionFee = commissionRate.times(totalFee).div(D100);
    const isPayable = commissionFee.gt(c.commissionFeeThreshold);
    const monthLyPayAmount = isPayable ? commissionFee.times(c.contractRate).div(D100) : Z;
    const tax = monthLyPayAmount.times(settings.taxRate);
    return {
      ctv,
      sellFee: d.sellFee,
      mngtFee,
      aum,
      commissionRate,
      totalFee,
      isPayable,
      commissionFee,
      monthLyPayAmount,
      tax,
      earnAmount: monthLyPayAmount.minus(tax),
      commissionFeeLeft: isPayable ? commissionFee.minus(monthLyPayAmount) : Z,
      nav: d.nav,
    };
  });
}

export interface CtvCommissionDetailRow {
  readonly InvestorAccount: string;
  readonly ctv: string;
  readonly sellFee: Decimal | null;
  readonly mngtFee: Decimal;
  readonly aum: Decimal;
  readonly navByDate: readonly { readonly dateInt: string; readonly nav: Decimal }[];
}

/** Chi tiết theo NĐT (getDetailDataCommissionFeeByCtv) */
export function ctvCommissionDetail(
  sources: readonly { source: string; investor: string }[],
  ndtNav: readonly Row[],
  transActive: readonly Row[],
  interest: Decimal,
  days: number, // allow-number: số ngày
): CtvCommissionDetailRow[] {
  const fee = new Map<string, Decimal>();
  for (const t of transActive) {
    const k = String(t.InvestorAccount ?? '');
    fee.set(k, (fee.get(k) ?? Z).plus(num(t.S_ManagementFee)));
  }
  const navs = new Map<string, { dateInt: string; nav: Decimal }[]>();
  for (const r of ndtNav) {
    const k = String(r.InvestorAccount ?? '');
    navs.set(k, [...(navs.get(k) ?? []), { dateInt: String(r.dateInt ?? ''), nav: num(r.NAV) }]);
  }
  const dd = new Decimal(days);
  return sources.map((s) => {
    const nd = navs.get(s.investor);
    const sum = (nd ?? []).reduce((a, x) => a.plus(x.nav), Z);
    return {
      InvestorAccount: s.investor,
      ctv: s.source,
      sellFee: fee.get(s.investor) ?? null,
      mngtFee: (nd ?? []).reduce((a, x) => a.plus(x.nav.times(interest).div(D365)), Z),
      aum: nd && !dd.isZero() ? sum.div(dd) : Z,
      navByDate: nd ?? [],
    };
  });
}
