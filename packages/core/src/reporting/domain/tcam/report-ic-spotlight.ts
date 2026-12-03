import { Decimal } from '@fundcore/kernel';
import type { KqhdkdData } from './kqhdkd';

/**
 * C4 – hai bảng tiêu điểm của BC KQKD gửi IC (finsupport build-chart-dashboard.js, giống nhau trên `tcam` và `main`):
 * renderChartTieuDiemBCKQKD (KQKD tháng / lũy kế so cùng kỳ) và renderChartTieuDiemBCTaiChinh (CĐKT + chỉ số 3 năm).
 */
const Z = new Decimal(0);
const BILLION = new Decimal(1e9);
const toBillion = (v: Decimal) => v.div(BILLION);
type Row = Readonly<Record<string, unknown>>;

export const SPOTLIGHT_METRIC_KEYS = [
  'doanhThuBanHang',
  'doanhThuQLDM',
  'doanhThuQuanLyQuy',
  'doanhThuTuVan',
  'doanhThuKhac',
  'doanhThuTaiChinh',
  'laiCkKd',
  'coTuc',
  'doanhThuTienGui',
  'doanhThuChungChiTienGui',
  'chiPhiHoatDong',
  'chiPhiTaiChinh',
  'loKinhDoanh',
  'danhGiaChenhLech',
  'chiPhiTaiChinhKhac',
  'chiPhiQuanLyDn',
  'loiNhuanThuanHdKd',
  'thuNhapKhac',
  'chiPhiKhac',
  'ketQuaHoatDongKhac',
  'loiNhuanTruocThue',
  'thueTndn',
  'loiNhuanSauThue',
] as const;
export type SpotlightMetricKey = (typeof SPOTLIGHT_METRIC_KEYS)[number];
export type SpotlightMetrics = Readonly<Record<SpotlightMetricKey, Decimal>>;

/** = buildBusinessSpotlightMetrics (đơn vị đồng) */
export function spotlightMetrics(data: KqhdkdData | null | undefined): SpotlightMetrics {
  const dt = data?.doanhThu ?? {};
  const rows = data?.dataByMonth ?? [];
  const sumBy = (fn: (r: (typeof rows)[number]) => Decimal | undefined) => rows.reduce((a, r) => a.plus(fn(r) ?? Z), Z);
  const rev = (k: string) => (Object.hasOwn(dt, k) ? (dt[k] ?? Z) : sumBy((r) => r.doanhThuDetail[k]));
  const doanhThuQLDM = rev('doanhThuQLDM_Detail');
  const doanhThuQuanLyQuy = rev('doanhThuQuanLyQuy');
  const doanhThuTuVan = rev('doanhThuTuVan_Detail');
  const doanhThuKhac = rev('doanhThuKhac');
  const doanhThuBanHang = doanhThuQLDM.plus(doanhThuQuanLyQuy).plus(doanhThuTuVan).plus(doanhThuKhac);
  const laiCkKd = rev('laiCKKD');
  const coTuc = rev('coTuc');
  const doanhThuQuanLyNguonVon = rev('doanhThuQuanLyNguonVon');
  const doanhThuChungChiTienGui = rev('doanhThuChungChiTienGui');
  const doanhThuTienGui = doanhThuQuanLyNguonVon.minus(doanhThuChungChiTienGui);
  const doanhThuTaiChinh = laiCkKd.plus(coTuc).plus(doanhThuTienGui).plus(doanhThuChungChiTienGui);
  const chiPhiHoatDong = sumBy((r) => r.chiPhiDetail.chiPhiHoatDong ?? r.chiPhiDetail.cpPhaiThuKhoDoi);
  const loKinhDoanh = sumBy((r) => r.chiPhiDetail.LoKD);
  const danhGiaChenhLech = sumBy((r) => r.chiPhiDetail.DanhGiaChenhLech);
  const chiPhiTaiChinhKhac = sumBy((r) => r.chiPhiDetail.chiPhiTaiChinhKhac);
  const chiPhiTaiChinh = loKinhDoanh.plus(danhGiaChenhLech).plus(chiPhiTaiChinhKhac);
  const chiPhiQuanLyDn = sumBy((r) => r.chiPhiDetail.chiPhiQuanLyDN);
  const loiNhuanThuanHdKd = doanhThuBanHang
    .plus(doanhThuTaiChinh)
    .minus(chiPhiHoatDong)
    .minus(chiPhiTaiChinh)
    .minus(chiPhiQuanLyDn);
  const thuNhapKhac = sumBy((r) => r.doanhThuDetail.thuNhapKhac);
  const chiPhiKhac = sumBy((r) => r.chiPhiDetail.chiPhiKhac_bangke);
  const ketQuaHoatDongKhac = thuNhapKhac.minus(chiPhiKhac);
  const loiNhuanTruocThue = loiNhuanThuanHdKd.plus(ketQuaHoatDongKhac);
  const thueTndn = sumBy((r) => r.thue);
  return {
    doanhThuBanHang,
    doanhThuQLDM,
    doanhThuQuanLyQuy,
    doanhThuTuVan,
    doanhThuKhac,
    doanhThuTaiChinh,
    laiCkKd,
    coTuc,
    doanhThuTienGui,
    doanhThuChungChiTienGui,
    chiPhiHoatDong,
    chiPhiTaiChinh,
    loKinhDoanh,
    danhGiaChenhLech,
    chiPhiTaiChinhKhac,
    chiPhiQuanLyDn,
    loiNhuanThuanHdKd,
    thuNhapKhac,
    chiPhiKhac,
    ketQuaHoatDongKhac,
    loiNhuanTruocThue,
    thueTndn,
    loiNhuanSauThue: loiNhuanTruocThue.minus(thueTndn),
  };
}

/** = calcSpotlightPct: trước = 0 → (hiện tại = 0 ? 0 : null); ngược lại (hiện − trước)/|trước| × 100 */
export function spotlightPct(cur: Decimal, prev: Decimal): Decimal | null {
  if (prev.isZero()) return cur.isZero() ? Z : null;
  return cur.minus(prev).div(prev.abs()).times(100);
}

export const KQKD_SPOTLIGHT_ROWS: readonly {
  rowType: string;
  label: string;
  key: SpotlightMetricKey;
  digits: number;
}[] = [
  { rowType: 'group', label: '1. Doanh thu bán hàng và cung cấp dịch vụ', key: 'doanhThuBanHang', digits: 2 },
  { rowType: 'sub', label: 'Doanh thu hoạt động quản lý danh mục đầu tư chứng khoán', key: 'doanhThuQLDM', digits: 2 },
  { rowType: 'sub', label: 'Doanh thu hoạt động quản lý quỹ đầu tư chứng khoán', key: 'doanhThuQuanLyQuy', digits: 2 },
  { rowType: 'sub', label: 'Doanh thu hoạt động tư vấn đầu tư chứng khoán', key: 'doanhThuTuVan', digits: 2 },
  { rowType: 'sub', label: 'Doanh thu khác', key: 'doanhThuKhac', digits: 3 },
  { rowType: 'group', label: '2. Doanh thu hoạt động tài chính', key: 'doanhThuTaiChinh', digits: 3 },
  { rowType: 'sub', label: 'Doanh thu tự doanh chứng khoán', key: 'laiCkKd', digits: 3 },
  { rowType: 'sub', label: 'Cổ tức nhận trong kỳ', key: 'coTuc', digits: 3 },
  { rowType: 'sub', label: 'Doanh thu tiền gửi', key: 'doanhThuTienGui', digits: 3 },
  { rowType: 'sub', label: 'Doanh thu chứng chỉ tiền gửi', key: 'doanhThuChungChiTienGui', digits: 3 },
  { rowType: 'normal', label: '3. Chi phí hoạt động', key: 'chiPhiHoatDong', digits: 2 },
  { rowType: 'normal', label: '4. Chi phí tài chính', key: 'chiPhiTaiChinh', digits: 2 },
  { rowType: 'sub', label: 'Chi phí tài chính - Lỗ KD chứng khoán', key: 'loKinhDoanh', digits: 2 },
  {
    rowType: 'sub',
    label: 'Chi phí tài chính - Trích dự phòng/(hoàn nhập) dự phòng giảm giá các khoản ĐT chứng khoán ngắn hạn',
    key: 'danhGiaChenhLech',
    digits: 2,
  },
  { rowType: 'sub', label: 'Chi phí tài chính khác', key: 'chiPhiTaiChinhKhac', digits: 3 },
  { rowType: 'normal', label: '5. Chi phí quản lý doanh nghiệp', key: 'chiPhiQuanLyDn', digits: 2 },
  { rowType: 'group', label: '6. Lợi nhuận thuần từ HĐKD', key: 'loiNhuanThuanHdKd', digits: 2 },
  { rowType: 'normal', label: '7. Thu nhập khác', key: 'thuNhapKhac', digits: 2 },
  { rowType: 'normal', label: '8. Chi phí khác', key: 'chiPhiKhac', digits: 2 },
  { rowType: 'normal', label: '9. Kết quả từ các hoạt động khác', key: 'ketQuaHoatDongKhac', digits: 3 },
  { rowType: 'highlight', label: '10. Lợi nhuận trước thuế', key: 'loiNhuanTruocThue', digits: 2 },
  { rowType: 'normal', label: '11. Thuế TNDN', key: 'thueTndn', digits: 2 },
  { rowType: 'group', label: '12. Lợi nhuận sau thuế', key: 'loiNhuanSauThue', digits: 2 },
];

export interface KqkdSpotlightRow {
  readonly rowType: string;
  readonly label: string;
  readonly key: SpotlightMetricKey;
  readonly digits: number;
  /** tỷ đồng */
  readonly monthCurrent: Decimal;
  readonly monthPrev: Decimal;
  readonly monthChange: Decimal | null;
  readonly yearCurrent: Decimal;
  readonly yearPrev: Decimal;
  readonly yearChange: Decimal | null;
}

/**
 * Tiêu điểm KQKD: tháng (chỉ tháng `month`) và lũy kế (1..month) năm nay so năm trước, đơn vị tỷ.
 * Khác biệt có chủ ý: finsupport không trả `doanhThuChungChiTienGui` trong metrics nên dòng
 * "Doanh thu chứng chỉ tiền gửi" luôn 0; fundcore hiển thị giá trị thật (đã nằm trong tổng DT tài chính).
 */
export function kqkdSpotlight(
  monthCur: SpotlightMetrics,
  monthPrev: SpotlightMetrics,
  ytdCur: SpotlightMetrics,
  ytdPrev: SpotlightMetrics,
): KqkdSpotlightRow[] {
  return KQKD_SPOTLIGHT_ROWS.map((d) => {
    const mc = toBillion(monthCur[d.key]);
    const mp = toBillion(monthPrev[d.key]);
    const yc = toBillion(ytdCur[d.key]);
    const yp = toBillion(ytdPrev[d.key]);
    return {
      ...d,
      monthCurrent: mc,
      monthPrev: mp,
      monthChange: spotlightPct(mc, mp),
      yearCurrent: yc,
      yearPrev: yp,
      yearChange: spotlightPct(yc, yp),
    };
  });
}

/** = getBalanceSheetValue: giá trị đầu tiên khác rỗng trong các trường số tiền; không phải số → null */
function bsValue(r: Row): Decimal | null {
  const raw = [r.CloseAmount, r.closeAmount, r.Amount, r.amount, r.Value, r.value].find(
    (v) => v !== undefined && v !== null && v !== '',
  );
  if (raw === undefined) return null;
  const s = String(raw).trim();
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : null;
}

/** valueMap `${year}-${ItemNo}` (bản ghi sau ghi đè bản ghi trước) */
export function balanceValueMap(rows: readonly Row[]): Map<string, Decimal | null> {
  const m = new Map<string, Decimal | null>();
  for (const r of rows) {
    const y = String(r.year || r.Year || r.YEAR || '');
    const item = String(r.ItemNo || r.itemNo || '');
    if (!y || !item) continue;
    m.set(`${y}-${item}`, bsValue(r));
  }
  return m;
}

type FinCalc = (c: { cur: BsMetrics; prev: BsMetrics; income: SpotlightMetrics | null }) => Decimal | null;
interface BsMetrics {
  readonly cashAndCashEq: Decimal;
  readonly shortTermDebt: Decimal | null;
  readonly totalAssets: Decimal | null;
  readonly totalDebt: Decimal | null;
  readonly totalEquity: Decimal | null;
}
const ratio = (n: Decimal | null | undefined, d: Decimal | null | undefined): Decimal | null =>
  !d || d.isZero() ? null : (n ?? Z).div(d).times(100);
const avg = (c: Decimal | null, p: Decimal | null): Decimal | null => {
  if (c === null && p === null) return null;
  const cn = c ?? (p as Decimal);
  const pn = p ?? cn;
  return cn.plus(pn).div(2);
};

interface FinDef {
  readonly rowType: string;
  readonly index: string;
  readonly label: string;
  readonly itemNo?: string;
  readonly incomeKey?: SpotlightMetricKey;
  readonly calc?: FinCalc;
  /** 'amount' = tỷ đồng; 'ratio' = %; 'value' = đồng */
  readonly unit?: 'amount' | 'ratio' | 'value';
  readonly digits?: number;
}
/** = financialSpotlightRowDefs */
export const FIN_SPOTLIGHT_ROWS: readonly FinDef[] = [
  { rowType: 'group', index: '', label: 'Các khoản mục chính' },
  { rowType: 'normal', index: '1', label: 'Tiền và tương đương tiền', itemNo: '110' },
  { rowType: 'normal', index: '2', label: 'Các khoản đầu tư tài chính ngắn hạn', itemNo: '120' },
  { rowType: 'normal', index: '3', label: 'Các khoản phải thu ngắn hạn', itemNo: '130' },
  { rowType: 'normal', index: '4', label: 'Tài sản cố định', itemNo: '220' },
  { rowType: 'normal', index: '5', label: 'Các khoản phải thu dài hạn', itemNo: '210' },
  { rowType: 'normal', index: '6', label: 'Các khoản đầu tư tài chính dài hạn', itemNo: '250' },
  { rowType: 'group', index: '', label: 'Nợ', itemNo: '310' },
  { rowType: 'normal', index: '7', label: 'Nợ vay ngắn hạn', itemNo: '310' },
  { rowType: 'total', index: '8', label: 'Tổng Tài sản', itemNo: '270' },
  { rowType: 'total', index: '9', label: 'Tổng Nợ', itemNo: '300' },
  { rowType: 'total', index: '10', label: 'Tổng Vốn chủ sở hữu', itemNo: '400' },
  { rowType: 'subHeader', index: '', label: 'Các chỉ số tài chính chính' },
  {
    rowType: 'ratio',
    index: '',
    label: 'Tổng Nợ/ Vốn chủ sở hữu',
    calc: ({ cur }) => ratio(cur.totalDebt, cur.totalEquity),
    unit: 'ratio',
    digits: 2,
  },
  {
    rowType: 'ratio',
    index: '',
    label: 'Nợ ròng (*)/ Vốn chủ sở hữu',
    calc: ({ cur }) => ratio((cur.shortTermDebt ?? Z).minus(cur.cashAndCashEq), cur.totalEquity),
    unit: 'ratio',
    digits: 2,
  },
  {
    rowType: 'ratio',
    index: '',
    label: 'Tổng Nợ/ Tổng tài sản',
    calc: ({ cur }) => ratio(cur.totalDebt, cur.totalAssets),
    unit: 'ratio',
    digits: 2,
  },
  {
    rowType: 'ratio',
    index: '',
    label: 'ROAA',
    calc: ({ cur, prev, income }) => ratio(income?.loiNhuanSauThue, avg(cur.totalAssets, prev.totalAssets)),
    unit: 'ratio',
    digits: 1,
  },
  {
    rowType: 'ratio',
    index: '',
    label: 'ROAE',
    calc: ({ cur, prev, income }) => ratio(income?.loiNhuanSauThue, avg(cur.totalEquity, prev.totalEquity)),
    unit: 'ratio',
    digits: 1,
  },
  { rowType: 'yellow', index: '', label: 'Lợi nhuận sau thuế', incomeKey: 'loiNhuanSauThue', digits: 2 },
  {
    rowType: 'red',
    index: '',
    label: 'GTSS/ Cổ phiếu (VND)',
    calc: ({ cur }) => (cur.totalEquity ?? Z).div(20_000_000),
    unit: 'value',
    digits: 0,
  },
];

export interface FinSpotlightRow {
  readonly rowType: string;
  readonly index: string;
  readonly label: string;
  readonly unit: 'amount' | 'ratio' | 'value' | 'none';
  readonly digits: number;
  readonly previousYear2: Decimal | null;
  readonly previousYear1: Decimal | null;
  readonly currentYear: Decimal | null;
  /** % so năm trước (chỉ dòng khoản mục CĐKT) */
  readonly change: Decimal | null;
}

/**
 * Tiêu điểm BCTC: years = [y−2, y−1, y]; balanceRows = dataFinancialSpotlight (hoặc TS+NV+quy mô nếu rỗng) của
 * getBalanceSheet1125ToMonth với 4 năm [y−3..y]; income = KQHĐKD theo năm (năm hiện tại → đến tháng trước hôm nay).
 */
export function financialSpotlight(
  years: readonly [number, number, number],
  balanceRows: readonly Row[],
  income: ReadonlyMap<number, SpotlightMetrics>,
): FinSpotlightRow[] {
  const vm = balanceValueMap(balanceRows);
  const get = (y: number, item: string) => vm.get(`${y}-${item}`) ?? null;
  const metrics = (y: number): BsMetrics => ({
    cashAndCashEq: (get(y, '110') ?? Z).plus(get(y, '120') ?? Z),
    shortTermDebt: get(y, '300'),
    totalAssets: get(y, '270'),
    totalDebt: get(y, '300'),
    totalEquity: get(y, '400'),
  });
  const ctx = (y: number) => ({ cur: metrics(y), prev: metrics(y - 1), income: income.get(y) ?? null });
  return FIN_SPOTLIGHT_ROWS.map((d) => {
    const base = { rowType: d.rowType, index: d.index, label: d.label, digits: d.digits ?? 0 };
    if (d.incomeKey) {
      const v = (y: number) => {
        const m = income.get(y);
        return m ? toBillion(m[d.incomeKey as SpotlightMetricKey]) : null;
      };
      return {
        ...base,
        unit: 'amount' as const,
        previousYear2: v(years[0]),
        previousYear1: v(years[1]),
        currentYear: v(years[2]),
        change: null,
      };
    }
    if (d.calc) {
      const c = d.calc;
      return {
        ...base,
        unit: d.unit ?? 'ratio',
        previousYear2: c(ctx(years[0])),
        previousYear1: c(ctx(years[1])),
        currentYear: c(ctx(years[2])),
        change: null,
      };
    }
    if (!d.itemNo) {
      return {
        ...base,
        unit: 'none' as const,
        previousYear2: null,
        previousYear1: null,
        currentYear: null,
        change: null,
      };
    }
    const item = d.itemNo;
    const b = (y: number) => {
      const v = get(y, item);
      return v === null ? null : toBillion(v);
    };
    const cur = get(years[2], item);
    const prev = get(years[1], item);
    return {
      ...base,
      unit: 'amount' as const,
      previousYear2: b(years[0]),
      previousYear1: b(years[1]),
      currentYear: b(years[2]),
      change: spotlightPct(cur ?? Z, prev ?? Z),
    };
  });
}

/** = incomeRequests: năm hiện tại (theo hôm nay) lấy tháng 1..max(1, tháng hiện tại − 1), năm khác 12 tháng */
export function incomeMonthsForYear(y: number, todayIso: string): number[] {
  const cy = Number(todayIso.slice(0, 4));
  const cm = Number(todayIso.slice(5, 7));
  const max = y === cy ? Math.max(1, cm - 1) : 12;
  return Array.from({ length: max }, (_, i) => i + 1);
}
