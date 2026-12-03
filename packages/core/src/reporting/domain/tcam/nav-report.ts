import { Decimal } from '@fundcore/kernel';

/** C3 – NAV report TCAM (tcam.report.controller buildNAVReportData / loadNavManualSettings) */
type Row = Readonly<Record<string, unknown>>;
const Z = new Decimal(0);
const num = (v: unknown): Decimal => {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return Z;
  const s = String(v).trim();
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : Z;
};

export interface NavReportLine {
  readonly key: string;
  readonly name: string;
  readonly value: Decimal;
  /** % trên R1, làm tròn 2 chữ số như Math.round(x*10000)/100; dòng không tính % = 0 (R1 = 100) */
  readonly pct: Decimal;
  readonly level: number; // allow-number: cấp hiển thị
  readonly editReason?: string;
}

export interface NavManualSetting {
  readonly dateInt: number; // allow-number: ngày
  readonly phaiThuPhaiTraKhac: string | null;
  readonly phiTuVan: string | null;
  readonly reasonR17: string;
  readonly reasonR14: string;
}
export interface NavManualResolved {
  readonly manualR17: Decimal;
  readonly manualR14: Decimal | null;
  readonly reasonR17: string;
  readonly reasonR14: string;
}

/**
 * = finsupport main getReportNAV/confirmReportNAV: bản ghi mới nhất có dateInt ≤ ngày;
 * R17 = value || 0, R14 = phiTuVan || 0 (main KHÔNG lấy TK 1324 khi thiếu – khác nhánh tcam).
 */
export function resolveNavManual(list: readonly NavManualSetting[], dateInt: number): NavManualResolved {
  const latest = [...list].filter((x) => x.dateInt <= dateInt).sort((a, b) => b.dateInt - a.dateInt)[0];
  return {
    manualR17: num(latest?.phaiThuPhaiTraKhac),
    manualR14: num(latest?.phiTuVan),
    reasonR17: latest?.reasonR17 || '',
    reasonR14: latest?.reasonR14 || '',
  };
}

/** Math.round(v/d*10000)/100 (half → +∞) */
const pctOf = (v: Decimal, denom: Decimal) =>
  v.div(denom).times(10000).toDecimalPlaces(0, Decimal.ROUND_HALF_CEIL).div(100);

/** = buildNAVReportData: cân đối TK TCAM ngày + summaryPortfolio Pro.trade (closeAmount + unrealized) */
export function buildNavReport(
  balance: readonly Row[],
  portfolio: { readonly closeAmount: Decimal; readonly unrealized: Decimal },
  manual: NavManualResolved,
): NavReportLine[] {
  const g = (account: string, debit = true) => {
    const d = balance.find((x) => x.Account === account);
    return num(debit ? d?.DebitBal2 : d?.CreditBal2);
  };
  const v: Record<string, Decimal> = {
    R3: g('11216'),
    R4: g('11216-002'),
    R5: g('11216-003'),
    R6: g('11211').plus(g('11214')),
    R7: g('1281'),
    R8: g('1311'),
    R9: portfolio.closeAmount.plus(portfolio.unrealized),
    R11: g('13211'),
    R12: g('138811'),
    R13: g('13221'),
    R14: manual.manualR14 ?? g('1324'),
    R15: g('3351', false).neg(),
    R16: g('1283'),
    R17: manual.manualR17,
  };
  const at = (k: string) => v[k] ?? Z;
  v.R2 = at('R3').plus(at('R6')).plus(at('R7'));
  v.R10 = at('R11').plus(at('R12')).plus(at('R13')).plus(at('R14')).plus(at('R15'));
  v.R1 = at('R2').plus(at('R8')).plus(at('R9')).plus(at('R10')).plus(at('R16')).plus(at('R17'));
  const denom = at('R1').isZero() ? new Decimal(1) : at('R1');
  const withPct = new Set(['R2', 'R8', 'R9', 'R16', 'R17']);
  const defs: [string, string, number][] = [
    ['R1', 'Tổng tài sản quản lý', 0],
    ['R2', ' 1. Tiền khả dụng', 1],
    ['R3', '1.1 Tiền tại công ty chứng khoán', 2],
    ['R4', 'a) Tiền tại CTCK TCSC', 3],
    ['R5', 'b) Tiền tại CTCK HSC', 3],
    ['R6', '1.2 Tiền gửi thanh toán tại bank', 2],
    ['R7', '1.3 Tiền gửi có kỳ hạn', 2],
    ['R8', '2. Tiền bán chờ về', 1],
    ['R9', '3. Chứng khoán', 1],
    ['R10', '4. Phải thu / Phải trả', 1],
    ['R11', 'Phải thu phí quản lý quỹ', 4],
    ['R12', 'Phải thu cổ tức', 4],
    ['R13', 'Phải thu phí quản lý danh mục', 4],
    ['R14', 'Phải thu phí tư vấn đầu tư chứng khoán', 4],
    ['R15', 'Phải trả phí kiểm toán', 4],
    ['R16', '5. Chứng chỉ tiền gửi', 1],
    ['R17', '6. Phải thu / phải trả khác', 1],
  ];
  return defs.map(([key, name, level]) => ({
    key,
    name,
    level,
    value: at(key),
    pct: key === 'R1' ? new Decimal(100) : withPct.has(key) ? pctOf(at(key), denom) : Z,
    ...(key === 'R17' ? { editReason: manual.reasonR17 } : key === 'R14' ? { editReason: manual.reasonR14 } : {}),
  }));
}

/** dạng lưu snapshot (chuỗi thập phân) */
export interface NavReportLineStored {
  readonly key: string;
  readonly name: string;
  readonly value: string;
  readonly pct: string;
  readonly level: number; // allow-number: cấp hiển thị
  readonly editReason?: string;
}
export const toStoredNavLines = (lines: readonly NavReportLine[]): NavReportLineStored[] =>
  lines.map((l) => ({
    key: l.key,
    name: l.name,
    value: l.value.toFixed(),
    pct: l.pct.toFixed(),
    level: l.level,
    ...(l.editReason !== undefined ? { editReason: l.editReason } : {}),
  }));
