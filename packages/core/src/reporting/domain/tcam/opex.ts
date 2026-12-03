import { Decimal } from '@fundcore/kernel';

/** C2 – OPEX TCAM (tcam.report.controller getOPEXreport / getOPEXDeptReportByMonth / getOPEXmanagementData) */
type Row = Readonly<Record<string, unknown>>;
const Z = new Decimal(0);
const num = (v: unknown): Decimal => {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return Z;
  const s = String(v).trim();
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : Z;
};

/** dòng báo cáo: tài khoản đối ứng (CrspAccount) cộng Nợ; 'provision' = 6352 (Nợ, hoặc −Có khi Nợ = 0); 'none' = luôn 0 */
export type OpexLineKind = 'debit' | 'provision' | 'none';
export interface OpexLineDef {
  readonly key: string;
  readonly name: string;
  readonly accounts: readonly string[];
  readonly kind: OpexLineKind;
}
const L = (
  key: string,
  name: string,
  accounts: readonly string[] = [],
  kind: OpexLineKind = accounts.length ? 'debit' : 'none',
) => ({
  key,
  name,
  accounts,
  kind,
});
const STAFF_637 = ['63711', '63712', '63722', '63723', '63724'];
const STAFF_642 = ['64211', '64212', '64222', '64223', '64224'];

/** R1 – theo đối tượng tập hợp chi phí (dòng cha CP1/CP2 finsupport để 0) */
export const OPEX_R1: readonly OpexLineDef[] = [
  L('CP1', 'Chi phí theo đối tượng tập hợp chi phí'),
  L('CP1_1', 'Chi phí cho nhân viên', [...STAFF_637, ...STAFF_642]),
  L('CP1_2', 'Chi phí vật liệu quản lý, đồ dùng văn phòng', ['6375', '6423']),
  L('CP1_3', 'Chi phí khấu hao tài sản cố định', ['63732', '64242']),
  L('CP1_4', 'Thuế, phí, lệ phí', ['6425']),
  L('CP1_5', 'Chi phí dịch vụ mua ngoài', ['6377', '6427']),
  L('CP1_6', 'Chi phí bằng tiền khác', ['6378', '6428']),
  L('CP1_7', 'Chi phí dự phòng nợ phải thu khó đòi', ['6376']),
  L('CP2', 'Chi phí tài chính'),
  L('CP2_1', 'Chi phí trích lập dự phòng', ['6352'], 'provision'),
  L('CP2_2', 'Chi phí lỗ kinh doanh CK', ['6351']),
  L('CP2_3', 'Chi phí bán CK', ['6353']),
  L('CP2_4', 'Chi phí mua CK', ['6356']),
  L('CP2_5', 'Chi phí khác', ['6355']),
];
/** R2 – theo hoạt động / quản lý doanh nghiệp */
export const OPEX_R2: readonly OpexLineDef[] = [
  L('CP1', 'Chi phí hoạt động'),
  L('CP1_1', 'Chi phí nhân viên', STAFF_637),
  L('CP1_2', 'Chi phí khấu hao', ['63732']),
  L('CP1_3', 'Chi phí văn phòng', ['6375']),
  L('CP1_4', 'Chi phí dịch vụ mua ngoài', ['6377']),
  L('CP1_5', 'Chi phí khác', ['6378']),
  L('CP1_6', 'Phí và lệ phí cấp giấy phép'),
  L('CP1_7', 'Chi phí dự phòng phải thu khó đòi'),
  L('CP2', 'Chi phí quản lý doanh nghiệp'),
  L('CP2_1', 'Chi phí nhân viên', STAFF_642),
  L('CP2_2', 'Chi phí khấu hao', ['64242']),
  L('CP2_3', 'Chi phí văn phòng', ['6423']),
  L('CP2_4', 'Thuế, phí và lệ phí'),
  L('CP2_5', 'Chi phí dịch vụ mua ngoài', ['6427']),
  L('CP2_6', 'Chi phí khác', ['6428']),
];

const monthOf = (d: Row) => {
  for (const k of ['month', 'Month', 'PeriodMonth']) {
    const n = Number(d[k]);
    if (d[k] !== undefined && d[k] !== null && d[k] !== '' && n !== 0 && !Number.isNaN(n)) return n; // allow-number: tháng
  }
  return 1;
};

/** 12 giá trị theo tháng cho một dòng */
export function opexMonthly(data: readonly Row[], line: OpexLineDef): Decimal[] {
  const out = Array.from({ length: 12 }, () => Z);
  if (line.kind === 'none') return out;
  for (const d of data) {
    if (!line.accounts.includes(String(d.CrspAccount ?? ''))) continue;
    const m = monthOf(d);
    if (!(m >= 1 && m <= 12)) continue;
    const debit = num(d.DebitAmount);
    const v = line.kind === 'provision' ? (debit.isZero() ? num(d.CreditAmount).neg() : debit) : debit;
    out[m - 1] = (out[m - 1] ?? Z).plus(v);
  }
  return out;
}

export interface OpexDeptSettings {
  readonly codeMapping: Readonly<Record<string, string>>;
  readonly nameMapping: Readonly<Record<string, string>>;
}
export interface OpexExpenseRow {
  readonly expenseCatgCode: string;
  readonly expenseCatgName: string;
  readonly valuesByDept: ReadonlyMap<string, Decimal>;
  readonly total: Decimal;
}
export interface OpexByDept {
  readonly rows: readonly OpexExpenseRow[];
  readonly deptColumns: readonly { code: string; name: string }[];
  readonly grandTotal: Decimal;
}

const jsCompare = (a: string, b: string) => a.localeCompare(b);

/** = getOPEXByDeptAndExpense */
export function opexByDept(
  bangKe: readonly Row[],
  expenseCatg: readonly Row[],
  settings: OpexDeptSettings,
): OpexByDept {
  const names = new Map(expenseCatg.map((e) => [String(e.Code ?? ''), String(e.Name ?? '')]));
  const grouped = new Map<string, { name: string; byDept: Map<string, Decimal>; total: Decimal }>();
  const used = new Set<string>();
  let grand = Z;
  const norm = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());
  for (const item of bangKe) {
    const raw = norm(item.DeptCode);
    const dept = settings.codeMapping[raw] || raw;
    const exp = norm(item.ExpenseCatgCode);
    const amount = num(item.Amount);
    if (!dept || !exp) continue;
    used.add(dept);
    let g = grouped.get(exp);
    if (!g) {
      g = { name: names.get(exp) || exp, byDept: new Map(), total: Z };
      grouped.set(exp, g);
    }
    g.byDept.set(dept, (g.byDept.get(dept) ?? Z).plus(amount));
    g.total = g.total.plus(amount);
    grand = grand.plus(amount);
  }
  return {
    rows: [...grouped.entries()]
      .map(([code, g]) => ({ expenseCatgCode: code, expenseCatgName: g.name, valuesByDept: g.byDept, total: g.total }))
      .sort((a, b) => jsCompare(a.expenseCatgCode, b.expenseCatgCode)),
    deptColumns: [...used].sort(jsCompare).map((code) => ({ code, name: settings.nameMapping[code] || code })),
    grandTotal: grand,
  };
}

export interface OpexMgmtRow {
  readonly key: string;
  readonly name: string;
  readonly qldm: Decimal;
  readonly qlq: Decimal;
  readonly tudoanh: Decimal;
  readonly qlchung: Decimal;
}

/** = getOPEXmanagementData */
export function opexManagement(byDept: OpexByDept, soTongHop: readonly Row[]): OpexMgmtRow[] {
  const sumDept = (code: string) => byDept.rows.reduce((a, r) => a.plus(r.valuesByDept.get(code) ?? Z), Z);
  const excluded = new Set(['PB100', 'PB104', 'PB108', 'PB03']);
  let other = Z;
  for (const r of byDept.rows) for (const [k, v] of r.valuesByDept) if (!excluded.has(k)) other = other.plus(v);
  const debitOf = (acc: string) =>
    soTongHop.filter((d) => d.CrspAccount === acc).reduce((a, d) => a.plus(num(d.DebitAmount)), Z);
  const base = { qldm: Z, qlq: Z, tudoanh: Z, qlchung: Z };
  return [
    {
      key: 'CP1',
      name: 'Chi phí hoạt động kinh doanh, giá vốn hàng bán',
      ...base,
      qldm: sumDept('PB104'),
      qlq: sumDept('PB108'),
      qlchung: sumDept('PB03'),
    },
    { key: 'CP2', name: 'Chi phí tài chính', ...base, tudoanh: sumDept('PB100') },
    { key: 'CP3', name: 'Chi phí quản lý doanh nghiệp', ...base, qlchung: other },
    { key: 'CP4', name: 'Chi phí khác', ...base, qldm: debitOf('8119'), qlchung: debitOf('8112') },
  ];
}
