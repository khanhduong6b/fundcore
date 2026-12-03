import { Decimal } from '@fundcore/kernel';
import { type JournalRow, journalSum } from './kqhdkd';

const Z = new Decimal(0);
const dec = (v: unknown): Decimal => {
  if (v === null || v === undefined || v === '') return Z;
  const s = String(v).trim();
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : Z;
};

/** = Math.round(x * 10^dp) / 10^dp của JS (làm tròn nửa lên về +∞) */
export const jsRound = (x: Decimal, dp: number): Decimal => x.toDecimalPlaces(dp, Decimal.ROUND_HALF_CEIL);

/** = pct(cur, prev): % thay đổi 1 chữ số lẻ, prev = 0 → 0 */
export const spotlightPct = (cur: Decimal, prev: Decimal): Decimal =>
  prev.isZero() ? Z : jsRound(cur.minus(prev).div(prev.abs()).times(100), 1);

type Vec = readonly [Decimal, Decimal, Decimal, Decimal];
const add = (...a: Vec[]): Vec =>
  [0, 1, 2, 3].map((i) => a.reduce((s, v) => s.plus(v[i] as Decimal), Z)) as unknown as Vec;
const sub = (a: Vec, b: Vec): Vec =>
  [0, 1, 2, 3].map((i) => (a[i] as Decimal).minus(b[i] as Decimal)) as unknown as Vec;

export const INVESTMENT_SPOTLIGHT_LINES: readonly { key: string; name: string; header?: boolean }[] = [
  { key: 'D0', name: 'A/ Xác định KQHĐ đã thực hiện', header: true },
  { key: 'D1', name: '1.Thu nhập từ hoạt động đầu tư đã thực hiện' },
  { key: 'D2', name: 'Cổ tức được nhận' },
  { key: 'D3', name: 'Lãi trái phiếu được nhận' },
  { key: 'D4', name: 'Lãi tiền gửi' },
  { key: 'D5', name: 'Thu nhập bán chứng khoán' },
  { key: 'D6', name: 'Thu nhập khác' },
  { key: 'D7', name: '2.Chi phí' },
  { key: 'D8', name: 'Phí quản lý quỹ' },
  { key: 'D9', name: 'Phí giám sát, quản lý tài sản quỹ' },
  { key: 'D10', name: 'Chi phí họp, đại hội' },
  { key: 'D11', name: 'Chi phí kiểm toán' },
  { key: 'D12', name: 'Chi phí tư vấn định giá' },
  { key: 'D13', name: 'Phí và chi phí khác' },
  { key: 'D14', name: '3. Kết quả hoạt động ròng đã thực hiện được phân phối trong kỳ' },
  { key: 'D15', name: 'B/ Xác định KQHĐ chưa thực hiện', header: true },
  { key: 'D16', name: '1.Thu nhập' },
  { key: 'D17', name: 'Thu nhập đánh giá các khoản đầu tư chứng khoán' },
  { key: 'D18', name: 'Thu nhập chênh lệch tỷ giá hối đoái đánh giá lại cuối kỳ' },
  { key: 'D19', name: '2.Chi phí' },
  { key: 'D20', name: 'Chênh lệch lỗ đánh giá các khoản đầu tư' },
  { key: 'D21', name: 'Chênh lệch lỗ tỷ giá hối đoái đánh giá lại cuối kỳ' },
  { key: 'D22', name: '3. Kết quả hoạt động chưa thực hiện cuối kỳ' },
];

export interface SpotlightValues {
  readonly cur: Decimal;
  readonly prev: Decimal;
  readonly curAcc: Decimal;
  readonly prevAcc: Decimal;
  readonly percent: Decimal;
  readonly accPercent: Decimal;
}

/** = getReportInvestmentSpotlight: [tháng này, cùng tháng năm trước, lũy kế năm, lũy kế năm trước] */
export function investmentSpotlight(data: readonly [JournalRow[], JournalRow[], JournalRow[], JournalRow[]]) {
  const calc = (a: string, c: string): Vec => data.map((d) => journalSum(d, a, c)) as unknown as Vec;
  const r = new Map<string, Vec>();
  const zero: Vec = [Z, Z, Z, Z];
  const g = (k: string): Vec => r.get(k) ?? zero;
  const sumRows = (...k: string[]) => add(...k.map(g));
  for (const k of ['D3', 'D6', 'D18']) r.set(k, zero);
  r.set('D2', calc('5111', '9111'));
  r.set('D4', sub(add(calc('51131', '9111'), calc('51132', '9111')), calc('9111', '51132')));
  r.set('D5', sub(sub(calc('5114', '9111'), calc('9111', '63214')), calc('9111', '5114')));
  r.set('D1', sumRows('D2', 'D3', 'D4', 'D5', 'D6'));
  r.set('D8', add(calc('9111', '63111'), calc('9111', '63113')));
  r.set('D9', add(calc('9111', '63121'), calc('9111', '63122')));
  r.set('D10', calc('9111', '6313'));
  r.set('D11', calc('9111', '6314'));
  r.set('D12', calc('9111', '6316'));
  r.set('D13', add(calc('9111', '63181'), calc('9111', '63182'), calc('9111', '63183'), calc('9111', '63184')));
  r.set('D7', sumRows('D8', 'D9', 'D10', 'D11', 'D12', 'D13'));
  r.set('D14', sub(g('D1'), g('D7')));
  r.set('D17', sub(calc('5115', '9112'), calc('9112', '5115')));
  r.set('D18', calc('5117', '9111'));
  r.set('D16', sumRows('D17', 'D18'));
  r.set('D20', calc('9112', '6315'));
  r.set('D21', calc('9111', '6317'));
  r.set('D19', sumRows('D20', 'D21'));
  r.set('D22', sub(g('D16'), g('D19')));
  const out = new Map<string, SpotlightValues | null>();
  for (const l of INVESTMENT_SPOTLIGHT_LINES) {
    if (l.header) {
      out.set(l.key, null);
      continue;
    }
    const [cur, prev, curAcc, prevAcc] = g(l.key);
    out.set(l.key, {
      cur,
      prev,
      curAcc,
      prevAcc,
      percent: spotlightPct(cur, prev),
      accPercent: spotlightPct(curAcc, prevAcc),
    });
  }
  return out;
}

export const INCOME_SPOTLIGHT_LINES: readonly { key: string; name: string; header?: boolean }[] = [
  { key: 'D1', name: 'Các khoản mục chính', header: true },
  { key: 'D2', name: 'Tiền và tương đương tiền' },
  { key: 'D3', name: 'Các khoản đầu tư tài chính ngắn hạn' },
  { key: 'D4', name: 'Các khoản phải thu khác' },
  { key: 'D5', name: 'Nợ' },
  { key: 'D6', name: 'Tiền phải thanh toán mua chứng khoán' },
  { key: 'D7', name: 'Các khoản phải trả khác' },
  { key: 'D8', name: 'Tổng Tài sản' },
  { key: 'D9', name: 'Tổng Nợ' },
  { key: 'D10', name: 'Tổng Vốn chủ sở hữu' },
  { key: 'D11', name: 'Các chỉ số tài chính chính', header: true },
  { key: 'D12', name: 'Tổng Nợ/ Vốn chủ sở hữu' },
  { key: 'D13', name: 'Nợ ròng (*)/ Vốn chủ sở hữu' },
  { key: 'D14', name: 'Tổng Nợ/ Tổng tài sản' },
  { key: 'D15', name: 'ROAA' },
  { key: 'D16', name: 'Kết quả hoạt động đã thực hiện & chưa thực hiện cuối kỳ' },
  { key: 'D17', name: 'Tài sản ròng của Quỹ/Công ty đầu tư' },
  { key: 'D18', name: 'Tổng số chứng chỉ quỹ đang lưu hành' },
  { key: 'D19', name: 'Giá trị tài sản ròng trên một chứng chỉ quỹ/cổ phiếu (VND)' },
];

type BalRow = Readonly<Record<string, unknown>>;
const close = (rows: readonly BalRow[], acc: string, debit = true) =>
  rows
    .filter((r) => String(r.AccountNumber ?? '') === acc)
    .reduce((s, r) => s.plus(dec(debit ? r.ClosingDebitAmount : r.ClosingCreditAmount)), Z);
const ratio = (a: Decimal, b: Decimal, dp: number) => (b.isZero() ? Z : jsRound(a.div(b), dp));

/** = getIncomeStatementSpotlight.calcForYear cho một năm; cân đối rỗng → toàn 0 */
function incomeYear(canDoi: readonly BalRow[], nhatKy: readonly JournalRow[]): Map<string, Decimal> {
  const v = new Map<string, Decimal>();
  if (!canDoi.length) return v;
  const D2 = close(canDoi, '112').plus(close(canDoi, '1281'));
  const D3 = close(canDoi, '121').plus(close(canDoi, '121', false));
  const D4 = close(canDoi, '1311').plus(close(canDoi, '13181')).plus(close(canDoi, '13182'));
  const D6 = close(canDoi, '3311', false);
  const D7 = ['3371', '335', '33122', '3381', '33121', '33181'].reduce((s, a) => s.plus(close(canDoi, a, false)), Z);
  const D5 = D6.plus(D7);
  const D8 = D2.plus(D3).plus(D4);
  const D9 = D5;
  const D10 = D8.minus(D9);
  const D18 = close(canDoi, '41111', false).div(10000);
  for (const [k, x] of Object.entries({ D2, D3, D4, D5, D6, D7, D8, D9, D10, D17: D10, D18 })) v.set(k, x);
  v.set('D12', ratio(D9, D10, 2));
  v.set('D13', ratio(D9.minus(D2), D10, 2));
  v.set('D14', ratio(D9, D8, 4));
  v.set('D19', ratio(D10, D18, 2));
  if (nhatKy.length)
    v.set(
      'D16',
      journalSum(nhatKy, '9112', '4212')
        .minus(journalSum(nhatKy, '4212', '9112'))
        .plus(journalSum(nhatKy, '9111', '4211'))
        .minus(journalSum(nhatKy, '4211', '9111')),
    );
  return v;
}

/** = getIncomeStatementSpotlight: năm hiện tại (đến tháng m) + 3 năm trước; ROAA dùng TS bình quân 2 năm */
export function incomeStatementSpotlight(
  canDoi: readonly [BalRow[], BalRow[], BalRow[], BalRow[]],
  nhatKy: readonly [JournalRow[], JournalRow[], JournalRow[], JournalRow[]],
) {
  const years = [0, 1, 2, 3].map((i) => incomeYear(canDoi[i] ?? [], nhatKy[i] ?? []));
  const get = (i: number, k: string) => years[i]?.get(k) ?? Z;
  for (let i = 0; i < 3; i++) {
    const s = get(i, 'D8').plus(get(i + 1, 'D8'));
    years[i]?.set('D15', s.isZero() ? Z : jsRound(get(i, 'D16').div(s.div(2)), 2));
  }
  const out = new Map<string, { values: Decimal[]; percent: Decimal } | null>();
  for (const l of INCOME_SPOTLIGHT_LINES) {
    if (l.header) {
      out.set(l.key, null);
      continue;
    }
    const values = [0, 1, 2, 3].map((i) => get(i, l.key));
    out.set(l.key, { values, percent: spotlightPct(values[0] ?? Z, values[1] ?? Z) });
  }
  return out;
}
