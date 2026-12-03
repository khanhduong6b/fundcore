import { Decimal } from '@fundcore/kernel';

type Doc = Readonly<Record<string, unknown>>;
const Z = new Decimal(0);
/** = Number(x || 0) (chuỗi không phải số → 0) */
const num = (v: unknown): Decimal => {
  if (v === null || v === undefined || v === '' || v === false) return Z;
  const s = String(v).trim();
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : Z;
};

/** Đại lý phân phối dạng cũ (trường phẳng) của getDataMonthReportTCFG */
export const LEGACY_AGENTS: readonly { key: string; label: string; suffix: string }[] = [
  { key: 'TCSC', label: 'TCAM WEALTH', suffix: 'TcamWealth' },
  { key: 'FMARKET', label: 'FMARKET', suffix: 'Fmarket' },
  { key: 'VNSC', label: 'VNSC', suffix: 'Vnsc' },
  { key: 'TCBS', label: 'TCBS', suffix: 'Tcbs' },
  { key: 'MAS', label: 'MAS', suffix: 'Mas' },
];

export interface CcqMonthTotals {
  readonly slccqCaNhan: Decimal;
  readonly slccqToChuc: Decimal;
  readonly slccqTong: Decimal;
  readonly slndtCaNhan: Decimal;
  readonly slndtToChuc: Decimal;
  readonly slndtTong: Decimal;
}
export interface CcqMonth {
  readonly isphatSinhGd: boolean;
  readonly totals: CcqMonthTotals;
  readonly agents: Readonly<Record<string, CcqMonthTotals & { key: string; label: string }>>;
}

const toTotals = (t: Doc): CcqMonthTotals => ({
  slccqCaNhan: num(t.slccqCaNhan),
  slccqToChuc: num(t.slccqToChuc),
  slccqTong: num(t.slccqTong),
  slndtCaNhan: num(t.slndtCaNhan),
  slndtToChuc: num(t.slndtToChuc),
  slndtTong: num(t.slndtTong),
});

/**
 * ccqMonth của getDataMonthReportTCFG. finsupport main (6da2943) đã BỎ chuẩn hoá đại lý dạng cũ (trả nguyên ccqMonth):
 * bản ghi dạng cũ (trường phẳng) → totals từ m.totals (thiếu = 0), không có agents. `legacy: true` = hành vi nhánh tcam/merge-base.
 */
export function normalizeLegacyCcqMonth(m: Doc | null | undefined, opts: { legacy?: boolean } = {}): CcqMonth {
  if (!m) {
    return { isphatSinhGd: false, totals: toTotals({}), agents: {} };
  }
  if (m.agents && m.totals) {
    const agents: Record<string, CcqMonthTotals & { key: string; label: string }> = {};
    for (const [k, a] of Object.entries(m.agents as Record<string, Doc>))
      agents[k] = { key: String(a.key ?? k), label: String(a.label ?? k), ...toTotals(a) };
    return { isphatSinhGd: Boolean(m.isphatSinhGd), totals: toTotals(m.totals as Doc), agents };
  }
  if (!opts.legacy)
    return { isphatSinhGd: Boolean(m.isphatSinhGd), totals: toTotals((m.totals ?? {}) as Doc), agents: {} };
  const agents: Record<string, CcqMonthTotals & { key: string; label: string }> = {};
  for (const a of LEGACY_AGENTS) {
    const slccqCaNhan = num(m[`slccqCaNhan${a.suffix}`]);
    const slccqToChuc = num(m[`slccqToChuc${a.suffix}`]);
    const slndtCaNhan = num(m[`slndtCaNhan${a.suffix}`]);
    const slndtToChuc = num(m[`slndtToChuc${a.suffix}`]);
    const slccqTong = slccqCaNhan.plus(slccqToChuc);
    const slndtTong = slndtCaNhan.plus(slndtToChuc);
    if (!slccqTong.isZero() || !slndtTong.isZero())
      agents[a.key] = {
        key: a.key,
        label: a.label,
        slccqCaNhan,
        slccqToChuc,
        slccqTong,
        slndtCaNhan,
        slndtToChuc,
        slndtTong,
      };
  }
  const list = Object.values(agents);
  const sum = (f: keyof CcqMonthTotals) => list.reduce((s, v) => s.plus(v[f]), Z);
  let slccqCaNhan = num(m.slccqCaNhan);
  let slccqToChuc = num(m.slccqToChuc);
  if (slccqCaNhan.isZero() && slccqToChuc.isZero()) {
    slccqCaNhan = sum('slccqCaNhan');
    slccqToChuc = sum('slccqToChuc');
  }
  let slndtCaNhan = num(m.slndtCaNhan);
  let slndtToChuc = num(m.slndtToChuc);
  if (slndtCaNhan.isZero() && slndtToChuc.isZero()) {
    slndtCaNhan = sum('slndtCaNhan');
    slndtToChuc = sum('slndtToChuc');
  }
  return {
    isphatSinhGd: Boolean(m.isphatSinhGd),
    totals: {
      slccqCaNhan,
      slccqToChuc,
      slccqTong: slccqCaNhan.plus(slccqToChuc),
      slndtCaNhan,
      slndtToChuc,
      slndtTong: slndtCaNhan.plus(slndtToChuc),
    },
    agents,
  };
}

export interface DailyAgent {
  readonly key: string;
  readonly label: string;
  readonly gtPhatHanh: Decimal;
  readonly gtMuaVao: Decimal;
  readonly slNdtRecords: Decimal;
  readonly slNdtGdRecords: Decimal;
}

/** agents của một dòng ccq ngày; main không chuẩn hoá dạng cũ (→ []), `legacy: true` = normalizeLegacyDailyCcqEntry */
export function dailyCcqAgents(e: Doc, opts: { legacy?: boolean } = {}): DailyAgent[] {
  if (e.agents) {
    return Object.entries(e.agents as Record<string, Doc>).map(([k, a]) => ({
      key: String(a.key ?? k),
      label: String(a.label ?? k),
      gtPhatHanh: num(a.gtPhatHanh),
      gtMuaVao: num(a.gtMuaVao),
      slNdtRecords: num(a.slNdtRecords),
      slNdtGdRecords: num(a.slNdtGdRecords),
    }));
  }
  if (!opts.legacy) return [];
  const out: DailyAgent[] = [];
  for (const a of LEGACY_AGENTS) {
    const gtPhatHanh = num(e[`gt${a.suffix}PhatHanh`]);
    const gtMuaVao = num(e[`gt${a.suffix}MuaVao`]);
    const slNdtRecords = num(e[`slNdt${a.suffix}`]);
    const slNdtGdRecords = num(e[`slNdtGd${a.suffix}`]);
    if (!gtPhatHanh.isZero() || !gtMuaVao.isZero() || !slNdtRecords.isZero() || !slNdtGdRecords.isZero())
      out.push({ key: a.key, label: a.label, gtPhatHanh, gtMuaVao, slNdtRecords, slNdtGdRecords });
  }
  return out;
}

/** 13 tháng: tháng báo cáo và 12 tháng trước (quarterMonthsList) */
export function thirteenMonths(year: number, month: number): { year: number; month: number }[] {
  const out: { year: number; month: number }[] = [];
  for (let i = 0; i <= 12; i++) {
    const idx = year * 12 + (month - 1) - i;
    out.push({ year: Math.floor(idx / 12), month: (idx % 12) + 1 });
  }
  return out;
}
