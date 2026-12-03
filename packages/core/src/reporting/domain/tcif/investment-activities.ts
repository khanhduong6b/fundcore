import { Decimal } from '@fundcore/kernel';
import { jsRound } from './spotlight';

type Row = Readonly<Record<string, unknown>>;
const Z = new Decimal(0);
const dec = (v: unknown): Decimal => {
  if (v === null || v === undefined || v === '') return Z;
  const s = String(v).trim();
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : Z;
};
/** = SELF.safeDivide: mẫu 0 → 0 */
export const safeDiv = (n: Decimal, d: Decimal): Decimal => (d.isZero() ? Z : n.div(d));

/** = SELF.getBalanceValue */
export function balance(
  rows: readonly Row[],
  acc: string,
  stage: 'opening' | 'closing' = 'closing',
  side: 'debit' | 'credit' = 'debit',
): Decimal {
  const f = `${stage === 'opening' ? 'Opening' : 'Closing'}${side === 'credit' ? 'Credit' : 'Debit'}Amount`;
  let s = Z;
  for (const r of rows) if (String(r.AccountNumber ?? '') === acc) s = s.plus(dec(r[f]));
  return s;
}
/** = SELF.getJournalValue */
export function journal(rows: readonly Row[], acc: string, corr: string, side: 'debit' | 'credit' = 'debit'): Decimal {
  const f = side === 'credit' ? 'CreditAmount' : 'DebitAmount';
  let s = Z;
  for (const r of rows)
    if (String(r.AccountNumber ?? '') === acc && String(r.CorrespondingAccountNumber ?? '') === corr)
      s = s.plus(dec(r[f]));
  return s;
}

export type ReportType = 'month' | 'quarter' | 'year';
export interface StoredActivity {
  readonly cdts?: Readonly<Record<string, { readonly value?: unknown } | undefined>>;
  readonly kqhd?: Readonly<Record<string, { readonly value?: unknown } | undefined>>;
  readonly other?: Readonly<Record<string, { readonly now?: unknown } | undefined>>;
}

export const CDTS_LINES: readonly { key: string; name: string; level: number; tt?: string; header?: boolean }[] = [
  { key: 'D1', name: 'Tiền và các khoản tương đương tiền', level: 0, tt: 'I.1' },
  { key: 'D2', name: 'Tiền, tương đương tiền', level: 1 },
  { key: 'D3', name: 'Tiền gửi ngân hàng', level: 1 },
  { key: 'D4', name: 'Các khoản đầu tư', level: 0, tt: 'I.2' },
  { key: 'D5', name: 'Trái phiếu', level: 1 },
  { key: 'D6', name: 'Cổ phiếu', level: 1 },
  { key: 'D6a', name: 'Quyền mua', level: 1 },
  {
    key: 'D7',
    name: 'Thu từ cho thuê bất động sản đầu tư (áp dụng đối với các quỹ được phép đầu tư bất động sản)',
    level: 0,
    tt: 'I.3',
  },
  { key: 'D8', name: 'Cổ tức, trái tức được nhận', level: 0, tt: 'I.4' },
  { key: 'D9', name: 'Lãi được nhận', level: 0, tt: 'I.5' },
  {
    key: 'D10',
    name: 'Tiền bán bất động sản chờ thu (kê chi tiết - áp dụng đối với các quỹ được phép đầu tư bất động sản)',
    level: 0,
    tt: 'I.6',
  },
  { key: 'D11', name: 'Tiền bán chứng khoán chờ thu (kê chi tiết)', level: 0, tt: 'I.7' },
  { key: 'D12', name: 'Các khoản phải thu khác', level: 0, tt: 'I.8' },
  { key: 'D13', name: 'Các tài sản khác', level: 0, tt: 'I.9' },
  { key: 'D14', name: 'Tổng tài sản', level: -1, tt: 'I.10' },
  { key: 'D15', name: 'Nợ', level: -1, tt: 'TT', header: true },
  { key: 'D16', name: 'Tiền phải thanh toán mua bất động sản (kê chi tiết)', level: 0, tt: 'II1' },
  { key: 'D17', name: 'Tiền phải thanh toán mua chứng khoán (kê chi tiết)', level: 0, tt: 'II2' },
  { key: 'D18', name: 'Các khoản phải trả khác', level: 0, tt: 'II3' },
  { key: 'D19', name: 'Phí quản lý quỹ phải trả', level: 1 },
  { key: 'D20', name: 'Phải trả thù lao Ban đại diện Quỹ', level: 0, tt: '1' },
  { key: 'D21', name: 'Phải trả phí ngân hàng lưu ký', level: 1 },
  { key: 'D22', name: 'Phí xử lý hồ sơ của ngân hàng lưu ký', level: 1 },
  { key: 'D23', name: 'Phí kiểm toán', level: 1 },
  { key: 'D24', name: 'Phải trả phí lưu ký tại VSD', level: 1 },
  { key: 'D25', name: 'Phí giao dịch bán chứng khoán', level: 1 },
  { key: 'D26', name: 'Tổng nợ', level: -1, tt: 'II.4' },
  { key: 'D27', name: 'Tài sản ròng của Quỹ/Công ty đầu tư (I.10-II.4)', level: 0 },
  { key: 'D28', name: 'Tổng số chứng chỉ quỹ đang lưu hành', level: 0 },
  { key: 'D29', name: 'Giá trị tài sản ròng trên một chứng chỉ quỹ/cổ phiếu', level: 0 },
];

export const KQHD_LINES: readonly { key: string; name: string; level: number; tt?: string }[] = [
  { key: 'D1', name: 'Thu nhập từ hoạt động đầu tư', level: -1, tt: 'I' },
  {
    key: 'D2',
    name: 'Thu từ bất động sản cho thuê (áp dụng đối với các quỹ được phép đầu tư bất động sản)',
    level: 0,
    tt: '1',
  },
  { key: 'D3', name: 'Cổ tức, trái tức được nhận', level: 0, tt: '2' },
  { key: 'D4', name: 'Lãi được nhận', level: 0, tt: '3' },
  { key: 'D5', name: 'Các khoản thu nhập khác', level: 0, tt: '4' },
  { key: 'D6', name: 'Chi phí', level: -1, tt: 'II' },
  {
    key: 'D7',
    name: 'Chi phí quản lý trả Các loại chi phí khác (nêu chi tiết)cho công ty quản lý quỹ',
    level: 0,
    tt: '1',
  },
  { key: 'D8', name: 'Chi phí lưu ký, giám sát trả cho ngân hàng giám sát', level: 0, tt: '2' },
  { key: 'D9', name: 'Phí dịch vụ ngân hàng lưu ký', level: 1 },
  { key: 'D10', name: 'Phí dịch vụ xử lý hồ sơ - giao dịch chứng khoán', level: 1 },
  { key: 'D11', name: 'Phí dịch vụ lưu ký tại VSD', level: 1 },
  {
    key: 'D12',
    name: 'Chi phí quản trị quỹ và các chi phí khác mà công ty quản lý quỹ trả cho tổ chức cung cấp dịch vụ có liên quan (nếu có)',
    level: 0,
    tt: '3',
  },
  {
    key: 'D13',
    name: 'Chi phí dịch vụ quản lý bất động sản (áp dụng đối với các quỹ được phép đầu tư bất động sản)',
    level: 0,
    tt: '4',
  },
  {
    key: 'D14',
    name: 'Chi phí dịch vụ định giá bất động sản (áp dụng đối với các quỹ được phép đầu tư bất động sản)',
    level: 0,
    tt: '5',
  },
  { key: 'D15', name: 'Chi phí kiểm toán trả cho tổ chức kiểm toán', level: 0, tt: '6' },
  {
    key: 'D16',
    name: 'Chi phí dịch vụ tư vấn pháp lý, dịch vụ báo giá và các dịch vụ hợp lý khác, thù lao trả cho Ban đại diện quỹ/Hội đồng quản trị',
    level: 0,
    tt: '7',
  },
  {
    key: 'D17',
    name: 'Chi phí dự thảo, in ấn, gửi Bản cáo bạch, Bản cáo bạch tóm tắt, báo cáo tài chính, xác nhận giao dịch, sao kê tài khoản và các tài liệu khác cho nhà đầu tư; chi phí công bố thông tin của quỹ; chi phí tổ chức họp Đại hội nhà đầu tư/Đại hội đồng cổ đông, Ban đại diện quỹ/Hội đồng quản trị',
    level: 0,
    tt: '8',
  },
  { key: 'D18', name: 'Chi phí liên quan đến thực hiện các giao dịch tài sản của quỹ/công ty.', level: 0, tt: '9' },
  { key: 'D19', name: 'Các loại chi phí khác (nêu chi tiết)', level: 0, tt: '10' },
  { key: 'D20', name: 'Chi phí ngân hàng', level: 1 },
  { key: 'D21', name: 'Thu nhập ròng từ hoạt động đầu tư (I-II)', level: -1, tt: 'III' },
  { key: 'D22', name: 'Lãi (lỗ) từ hoạt động đầu tư', level: -1, tt: 'IV' },
  {
    key: 'D23',
    name: 'Lãi (lỗ) thực tế phát sinh từ hoạt động đầu tư hoặc chuyển nhượng bất động sản',
    level: 0,
    tt: '1',
  },
  { key: 'D24', name: 'Thay đổi về giá trị của các khoản đầu tư trong kỳ', level: 0, tt: '2' },
  {
    key: 'D25',
    name: 'Thay đổi của giá trị tài sản ròng do các hoạt động đầu tư trong kỳ (III + IV)',
    level: -1,
    tt: 'V',
  },
  { key: 'D26', name: 'Giá trị tài sản ròng đầu kỳ', level: -1, tt: 'VI' },
  { key: 'D27', name: 'Thay đổi giá trị tài sản ròng của Quỹ/Công ty trong kỳ, trong đó:', level: -1, tt: 'VII' },
  {
    key: 'D28',
    name: 'Thay đổi giá trị tài sản ròng của Quỹ/Công ty đầu tư chứng khoán do các hoạt động đầu tư trong kỳ',
    level: 0,
    tt: '1',
  },
  {
    key: 'D29',
    name: 'Thay đổi giá trị tài sản ròng do việc chi trả lợi tức/cổ tức cho các nhà đầu tư/cổ đông trong kỳ',
    level: 0,
    tt: '2',
  },
  { key: 'D30', name: 'Thay đổi giá trị tài sản ròng do phát hành thêm/mua lại chứng chỉ quỹ', level: 0, tt: '3' },
  { key: 'D31', name: 'Giá trị tài sản ròng cuối kỳ', level: -1, tt: 'VII' },
  { key: 'D32', name: 'Lợi nhuận bình quân năm (chỉ áp dụng đối với báo cáo năm)', level: -1, tt: 'IX' },
  { key: 'D33', name: 'Tỷ suất lợi nhuận bình quân năm', level: 0 },
];

export const OTHER_LINES: readonly { key: string; no: string; t: string }[] = [
  { key: 'I', no: 'I', t: 'Các chỉ tiêu về hiệu quả hoạt động' },
  {
    key: 'I1',
    no: '1',
    t: 'Tỷ lệ giá dịch vụ quản lý trả cho công ty quản lý quỹ/Giá trị tài sản ròng trung bình trong kỳ (%)',
  },
  {
    key: 'I2',
    no: '2',
    t: 'Tỷ lệ giá dịch vụ lưu ký, giám sát trả cho ngân hàng giám sát/Giá trị tài sản ròng trung bình trong kỳ (%)',
  },
  {
    key: 'I3',
    no: '3',
    t: 'Tỷ lệ chi phí dịch vụ quản trị quỹ và các chi phí khác mà công ty quản lý quỹ trả cho tổ chức cung cấp dịch vụ có liên quan/Giá trị tài sản ròng trung bình trong kỳ (%) (nếu có)',
  },
  {
    key: 'I4',
    no: '4',
    t: 'Chi phí kiểm toán trả cho tổ chức kiểm toán (nếu phát sinh)/Giá trị tài sản ròng trung bình trong kỳ (%)',
  },
  {
    key: 'I5',
    no: '5',
    t: 'Chi phí trả cho tổ chức quản lý bất động sản/ Giá trị tài sản ròng trung bình trong kỳ (%)',
  },
  {
    key: 'I6',
    no: '6',
    t: 'Chi phí trả cho doanh nghiệp thẩm định giá bất động sản/Giá trị tài sản ròng trung bình trong kỳ (%)',
  },
  {
    key: 'I7',
    no: '7',
    t: 'Chi phí dịch tư vấn pháp lý, dịch vụ báo giá và các dịch vụ hợp lý khác, thù lao trả cho Ban đại diện quỹ (Hội đồng quản trị)/Giá trị tài sản ròng trung bình trong kỳ (%)',
  },
  { key: 'I8', no: '8', t: 'Tỷ lệ chi phí/Giá trị tài sản ròng trung bình trong kỳ (%)' },
  { key: 'I9', no: '9', t: 'Tốc độ vòng quay danh mục trong kỳ (%)' },
  {
    key: 'I10',
    no: '10',
    t: 'Tỷ lệ thu nhập (tính cả thu nhập từ lãi, cổ tức, trái tức, chênh lệch giá)/Giá trị tài sản ròng (áp dụng đối với quỹ thành viên, quỹ đóng, công ty đầu tư chứng khoán)',
  },
  { key: 'II', no: 'II', t: 'Các chỉ tiêu khác' },
  { key: 'II1', no: '1', t: 'Quy mô quỹ/công ty đầu kỳ' },
  { key: 'II11', no: '', t: 'Tổng giá trị chứng chỉ quỹ/cổ phiếu đang lưu hành đầu kỳ' },
  { key: 'II12', no: '', t: 'Tổng số lượng chứng chỉ quỹ/cổ phiếu đang lưu hành đầu kỳ' },
  { key: 'II2', no: '2', t: 'Thay đổi quy mô trong kỳ' },
  { key: 'II21', no: '', t: 'Số lượng chứng chỉ quỹ/cổ phiếu phát hành thêm trong kỳ' },
  { key: 'II22', no: '', t: 'Giá trị vốn thực huy động thêm trong kỳ' },
  { key: 'II23', no: '', t: 'Số lượng chứng chỉ quỹ mua lại trong kỳ' },
  { key: 'II24', no: '', t: 'Giá trị vốn thực thanh toán trong kỳ' },
  { key: 'II3', no: '3', t: 'Quy mô quỹ/công ty cuối kỳ' },
  { key: 'II31', no: '', t: 'Tổng giá trị thị trường của quỹ/công ty đang lưu hành cuối kỳ' },
  { key: 'II32', no: '', t: 'Tổng số lượng chứng chỉ quỹ/cổ phiếu đang lưu hành cuối kỳ' },
  {
    key: 'II4',
    no: '4',
    t: 'Tỷ lệ nắm giữ chứng chỉ quỹ/cổ phiếu của công ty quản lý quỹ và người có liên quan cuối kỳ',
  },
  { key: 'II5', no: '5', t: 'Tỷ lệ nắm giữ chứng chỉ quỹ/cổ phiếu của 10 nhà đầu tư/cổ đông lớn nhất cuối kỳ' },
  { key: 'II6', no: '6', t: 'Tỷ lệ nắm giữ chứng chỉ quỹ/cổ phiếu của nhà đầu tư/cổ đông nước ngoài cuối kỳ' },
  { key: 'II7', no: '7', t: 'Giá trị tài sản ròng trên một chứng chỉ quỹ/cổ phiếu cuối kỳ' },
  {
    key: 'II8',
    no: '8',
    t: 'Giá trị thị trường trên một chứng chỉ quỹ/cổ phiếu cuối kỳ (áp dụng đối với quỹ niêm yết)',
  },
  { key: 'II9', no: '9', t: 'Số nhà đầu tư tham gia vào quỹ, kể cả giao dịch ký danh (áp dụng đối với quỹ mở)' },
];

/** Phần CĐTS (chỉ phụ thuộc CanDoiTaiKhoan kỳ) – dùng lại cho fallback D27 (F4) */
export function tcifCdtsValues(canDoi: readonly Row[]): Map<string, Decimal> {
  const v = new Map<string, Decimal>(CDTS_LINES.filter((l) => !l.header).map((l) => [l.key, Z]));
  const g = (k: string) => v.get(k) ?? Z;
  const sum = (ks: string[]) => ks.reduce((s, k) => s.plus(g(k)), Z);
  v.set('D1', balance(canDoi, '112').plus(balance(canDoi, '1281')));
  v.set('D2', g('D1'));
  v.set('D6a', balance(canDoi, '121114'));
  v.set(
    'D6',
    balance(canDoi, '121')
      .plus(balance(canDoi, '121', 'closing', 'credit'))
      .minus(g('D6a')),
  );
  const close: [string, string, 'debit' | 'credit'][] = [
    ['D8', '13182', 'debit'],
    ['D11', '1311', 'debit'],
    ['D12', '13181', 'debit'],
    ['D17', '3311', 'credit'],
    ['D19', '3371', 'credit'],
    ['D20', '335', 'credit'],
    ['D21', '33122', 'credit'],
    ['D23', '3381', 'credit'],
    ['D24', '33121', 'credit'],
    ['D25', '33181', 'credit'],
  ];
  for (const [k, acc, side] of close) v.set(k, balance(canDoi, acc, 'closing', side));
  v.set('D4', sum(['D5', 'D6', 'D6a']));
  v.set('D14', sum(['D1', 'D4', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12', 'D13']));
  v.set('D18', sum(['D19', 'D20', 'D21', 'D22', 'D23', 'D24', 'D25']));
  v.set('D26', sum(['D16', 'D17', 'D18']));
  v.set('D27', g('D14').minus(g('D26')));
  v.set('D28', balance(canDoi, '41111', 'closing', 'credit').div(10000));
  v.set('D29', safeDiv(g('D27'), g('D28')));
  return v;
}

export interface InvestmentActivitiesInput {
  readonly reportType: ReportType;
  readonly canDoi: readonly Row[];
  readonly prevCanDoi: readonly Row[];
  readonly nhatKy: readonly Row[];
  readonly accNhatKy: readonly Row[];
  readonly inventory: readonly Row[];
  /** giá đóng cửa (close ?? open) ngày làm việc cuối kỳ; thiếu → undefined */
  readonly prices: ReadonlyMap<string, Decimal>;
  readonly prevReport: StoredActivity | null;
  readonly samePeriodLastYear: StoredActivity | null;
  readonly endLastYear: StoredActivity | null;
}

export interface InvestmentActivitiesResult {
  readonly cdts: readonly {
    key: string;
    value: Decimal | null;
    prevValue: Decimal | null;
    changePct: Decimal | null;
  }[];
  readonly kqhd: readonly { key: string; value: Decimal; prevValue: Decimal; accValue: Decimal }[];
  readonly other: readonly { key: string; now: Decimal; prev: Decimal }[];
  readonly portfolios: readonly {
    symbol: string;
    company: string;
    qty: Decimal;
    marketPrice: Decimal | null;
    marketValue: Decimal;
    rate: Decimal;
  }[];
  readonly taiSanKhac: Readonly<
    Record<'thuCoTuc' | 'thuLaiTienGui' | 'thuTienBanCK' | 'tienTuongDuong', { value: Decimal; rate: Decimal }>
  >;
  readonly totalIII: Decimal;
  readonly missingPrices: readonly string[];
}

/** = TcifController.getData (báo cáo HĐĐT tháng/quý/năm chưa chốt) */
export function investmentActivities(i: InvestmentActivitiesInput): InvestmentActivitiesResult {
  const cdtsV = tcifCdtsValues(i.canDoi);
  const prevCdts = i.prevReport?.cdts;
  const same = i.samePeriodLastYear?.cdts;
  const cdts = CDTS_LINES.map((l) => {
    if (l.header) return { key: l.key, value: null, prevValue: null, changePct: null };
    const value = cdtsV.get(l.key) ?? Z;
    const prevValue = prevCdts?.[l.key] ? dec(prevCdts[l.key]?.value) : Z;
    const changePct = same?.[l.key] ? jsRound(safeDiv(value.times(100), dec(same[l.key]?.value)), 2) : null;
    return { key: l.key, value, prevValue, changePct };
  });

  // KQHĐ: [value, accValue]
  type VA = [Decimal, Decimal];
  const k = new Map<string, VA>(KQHD_LINES.map((l) => [l.key, [Z, Z]]));
  const g = (key: string): VA => k.get(key) ?? [Z, Z];
  const J = (acc: string, corr: string, side: 'debit' | 'credit' = 'debit'): VA => [
    journal(i.nhatKy, acc, corr, side),
    journal(i.accNhatKy, acc, corr, side),
  ];
  const plus = (...xs: VA[]): VA => [xs.reduce((s, x) => s.plus(x[0]), Z), xs.reduce((s, x) => s.plus(x[1]), Z)];
  const minus = (a: VA, b: VA): VA => [a[0].minus(b[0]), a[1].minus(b[1])];
  const sumK = (ks: string[]): VA => plus(...ks.map(g));
  k.set('D3', J('5111', '9111'));
  k.set('D4', minus(plus(J('51131', '9111'), J('51132', '9111')), J('9111', '51132')));
  k.set('D1', sumK(['D2', 'D3', 'D4', 'D5']));
  k.set('D7', J('63111', '9111', 'credit'));
  k.set('D8', plus(J('63121', '9111', 'credit'), J('63122', '9111', 'credit')));
  k.set('D9', J('63121', '33122'));
  k.set('D11', J('63122', '9111', 'credit'));
  k.set('D10', minus(minus(g('D8'), g('D9')), g('D11')));
  k.set('D15', J('6314', '9111', 'credit'));
  k.set('D16', J('63113', '9111', 'credit'));
  k.set('D18', plus(J('63181', '9111', 'credit'), J('63184', '9111', 'credit')));
  k.set('D20', plus(J('63182', '9111', 'credit'), J('63183', '9111', 'credit')));
  k.set('D19', sumK(['D20']));
  k.set('D6', sumK(['D7', 'D8', 'D12', 'D13', 'D14', 'D15', 'D16', 'D17', 'D18', 'D19']));
  k.set('D21', minus(g('D1'), g('D6')));
  k.set('D24', minus(J('9112', '4212'), J('4212', '9112')));
  const nav0 = (rows: readonly Row[]) =>
    balance(rows, '411', 'opening', 'credit')
      .plus(balance(rows, '421', 'opening', 'credit'))
      .minus(balance(rows, '421', 'opening', 'debit'));
  k.set('D26', [nav0(i.canDoi), dec(i.endLastYear?.cdts?.D27?.value)]);
  k.set('D23', minus(J('5114', '9111'), J('9111', '63214')));
  k.set('D22', sumK(['D23', 'D24']));
  k.set('D25', sumK(['D21', 'D22']));
  k.set('D28', g('D25'));
  const d29 = plus(J('42141', '11211'), J('42141', '33352'));
  k.set('D29', [d29[0].neg(), d29[1].neg()]);
  k.set('D27', sumK(['D28', 'D29', 'D30']));
  k.set('D31', sumK(['D27', 'D26']));
  const prevK = i.prevReport?.kqhd;
  const prevOf = (key: string) => (prevK?.[key] ? dec(prevK[key]?.value) : Z);
  const prevD31 = dec(prevK?.D31?.value);
  if (i.reportType === 'year') {
    const avg = g('D31')[0].plus(prevD31).div(2);
    const d32 = g('D31')[0].minus(prevOf('D31'));
    k.set('D32', [d32, g('D32')[1]]);
    k.set('D33', [safeDiv(d32.times(100), avg), g('D33')[1]]);
  }
  const kqhd = KQHD_LINES.map((l) => ({
    key: l.key,
    value: g(l.key)[0],
    accValue: g(l.key)[1],
    prevValue: l.key === 'D26' ? nav0(i.prevCanDoi) : prevOf(l.key),
  }));

  // Danh mục
  const portfolios0: {
    symbol: string;
    company: string;
    qty: Decimal;
    marketPrice: Decimal | null;
    marketValue: Decimal;
  }[] = [];
  const missingPrices: string[] = [];
  let portfolioTotal = Z;
  for (const it of i.inventory) {
    const symbol = String(it.InventoryItemCode ?? '');
    const price = i.prices.get(symbol) ?? null;
    if (!price) missingPrices.push(symbol);
    const qty = dec(it.ExitsQuantity);
    const marketValue = price ? price.times(qty) : Z;
    portfolioTotal = portfolioTotal.plus(marketValue);
    portfolios0.push({ symbol, company: String(it.InventoryItemName ?? ''), qty, marketPrice: price, marketValue });
  }
  const ts = {
    thuCoTuc: balance(i.canDoi, '13182'),
    thuLaiTienGui: balance(i.canDoi, '13181'),
    thuTienBanCK: balance(i.canDoi, '1311'),
    tienTuongDuong: balance(i.canDoi, '112').plus(balance(i.canDoi, '1281')),
  };
  const totalIII = portfolioTotal
    .plus(ts.thuCoTuc)
    .plus(ts.thuLaiTienGui)
    .plus(ts.thuTienBanCK)
    .plus(ts.tienTuongDuong);
  const taiSanKhac = Object.fromEntries(
    Object.entries(ts).map(([key, value]) => [key, { value, rate: safeDiv(value, totalIII) }]),
  ) as unknown as InvestmentActivitiesResult['taiSanKhac'];

  // Chỉ tiêu khác
  const o = new Map<string, [Decimal, Decimal]>(OTHER_LINES.map((l) => [l.key, [Z, Z]]));
  const prevO = (key: string) => dec(i.prevReport?.other?.[key]?.now);
  o.set('II4', [new Decimal(100), new Decimal(100)]);
  o.set('II5', [new Decimal(100), new Decimal(100)]);
  const c41111 = balance(i.canDoi, '41111', 'closing', 'credit');
  o.set('II31', [c41111, prevO('II31')]);
  o.set('II11', [c41111, prevO('II11')]);
  o.set('II32', [c41111.div(10000), prevO('II32')]);
  o.set('II12', [c41111.div(10000), prevO('II12')]);
  let totalI9 = Z;
  for (const r of i.nhatKy) {
    const corr = String(r.CorrespondingAccountNumber ?? '');
    const acc = String(r.AccountNumber ?? '');
    const obj = String(r.AccountObjectCode ?? '');
    if (
      (corr === '3311' && acc === '121111' && obj === 'VSD-BH') ||
      (corr === '5114' && acc === '1311' && obj === 'VSD-MH')
    )
      totalI9 = totalI9.plus(dec(r.DebitAmount));
  }
  const mauSo = new Decimal({ month: 12, quarter: 4, year: 1 }[i.reportType]);
  const tsRongTB = g('D31')[0].plus(prevD31).div(2);
  const rateSrc: [string, Decimal][] = [
    ['I1', g('D7')[0]],
    ['I2', g('D8')[0]],
    ['I4', g('D15')[0]],
    ['I7', g('D16')[0]],
    ['I8', g('D6')[0]],
    ['I10', g('D1')[0].plus(g('D22')[0])],
  ];
  for (const [key, src] of rateSrc) o.set(key, [safeDiv(src, tsRongTB).times(mauSo), prevO(key)]);
  o.set('I9', [safeDiv(totalI9, tsRongTB.times(2)).times(mauSo), prevO('I9')]);
  o.set('II7', [safeDiv(g('D31')[0], c41111.div(10000)), prevO('II7')]);
  const other = OTHER_LINES.map((l) => ({
    key: l.key,
    now: (o.get(l.key) ?? [Z, Z])[0],
    prev: (o.get(l.key) ?? [Z, Z])[1],
  }));

  return {
    cdts,
    kqhd,
    other,
    portfolios: portfolios0.map((p) => ({ ...p, rate: safeDiv(p.marketValue, totalIII) })),
    taiSanKhac,
    totalIII,
    missingPrices,
  };
}
