import { Decimal } from '@fundcore/kernel';
import { type ChiPhiItem, type KqhdkdData, type KqhdkdMonth, TCAM_EXPENSE_GROUPS } from './kqhdkd';

/** C4 – renderTabKetQuaHDKD + renderChartCoCauChiPhi (phần số liệu) */
const Z = new Decimal(0);
const BILLION = new Decimal(1e9);
const toBillion = (v: Decimal) => v.div(BILLION);
const quarterOf = (m: number) => Math.ceil(m / 3);

/** kế hoạch LNTT (tỷ đồng) – cấu hình tcam_ic_report_settings */
export interface KeHoachLntt {
  readonly lnttNam: Decimal;
  readonly lnttQuy: Decimal;
  readonly lnttThang: Decimal;
}
export interface KqhdkdTableRow {
  readonly month: number; // allow-number: tháng
  readonly doanhThu: Decimal;
  readonly chiPhi: Decimal;
  readonly lntt: Decimal;
  readonly luyKeQuy: Decimal;
  readonly luyKeNam: Decimal;
  readonly pctKeHoach: Decimal;
}
export interface KqhdkdKpi {
  readonly lnttNam: Decimal;
  readonly lnttQuy: Decimal;
  readonly lnttThang: Decimal;
  readonly lnttNamVariance: Decimal;
  readonly lnttNamVariancePct: Decimal;
  readonly lnttQuyVariance: Decimal;
  readonly lnttQuyVariancePct: Decimal;
  readonly lnttThangVariance: Decimal;
  readonly lnttThangVariancePct: Decimal;
}
export interface KqhdkdTab {
  readonly rows: KqhdkdTableRow[];
  readonly total: {
    doanhThu: Decimal;
    chiPhi: Decimal;
    lntt: Decimal;
    luyKeQuy: Decimal;
    luyKeNam: Decimal;
    pctKeHoach: Decimal;
  };
  readonly kpi: KqhdkdKpi;
}

const pctOf = (v: Decimal, plan: Decimal) => (plan.isZero() ? Z : v.div(plan).times(100));

/** = calculateTableData (giữ thứ tự đầu vào – finsupport sort(a.month - a.month) không sắp) */
export function kqhdkdTable(data: readonly KqhdkdMonth[], keHoach: KeHoachLntt): KqhdkdTab {
  const zeroKpi: KqhdkdKpi = {
    lnttNam: Z,
    lnttQuy: Z,
    lnttThang: Z,
    lnttNamVariance: Z,
    lnttNamVariancePct: Z,
    lnttQuyVariance: Z,
    lnttQuyVariancePct: Z,
    lnttThangVariance: Z,
    lnttThangVariancePct: Z,
  };
  if (data.length === 0)
    return {
      rows: [],
      total: { doanhThu: Z, chiPhi: Z, lntt: Z, luyKeQuy: Z, luyKeNam: Z, pctKeHoach: Z },
      kpi: zeroKpi,
    };
  let tDT = Z;
  let tCP = Z;
  let tLN = Z;
  let luyKeNam = Z;
  const qAcc = new Map<number, Decimal>();
  const planNamVnd = keHoach.lnttNam.times(BILLION);
  const rows = data.map((it) => {
    const q = quarterOf(it.month);
    const acc = (qAcc.get(q) ?? Z).plus(it.loiNhuanTT);
    qAcc.set(q, acc);
    tDT = tDT.plus(it.doanhThu);
    tCP = tCP.plus(it.chiPhi);
    tLN = tLN.plus(it.loiNhuanTT);
    luyKeNam = luyKeNam.plus(it.loiNhuanTT);
    return {
      month: it.month,
      doanhThu: it.doanhThu,
      chiPhi: it.chiPhi,
      lntt: it.loiNhuanTT,
      luyKeQuy: acc,
      luyKeNam,
      pctKeHoach: pctOf(luyKeNam, planNamVnd),
    };
  });
  const last = data[data.length - 1] as KqhdkdMonth;
  const lq = quarterOf(last.month);
  const quySum = data.filter((d) => quarterOf(d.month) === lq).reduce((a, d) => a.plus(d.loiNhuanTT), Z);
  const lnttNam = toBillion(luyKeNam);
  const lnttThang = toBillion(last.loiNhuanTT);
  const lnttQuy = toBillion(quySum);
  const v = (x: Decimal, plan: Decimal) => ({ d: x.minus(plan), p: pctOf(x.minus(plan), plan) });
  const n = v(lnttNam, keHoach.lnttNam);
  const qq = v(lnttQuy, keHoach.lnttQuy);
  const t = v(lnttThang, keHoach.lnttThang);
  return {
    rows,
    total: {
      doanhThu: tDT,
      chiPhi: tCP,
      lntt: tLN,
      luyKeQuy: quySum,
      luyKeNam,
      pctKeHoach: pctOf(lnttNam, keHoach.lnttNam),
    },
    kpi: {
      lnttNam,
      lnttQuy,
      lnttThang,
      lnttNamVariance: n.d,
      lnttNamVariancePct: n.p,
      lnttQuyVariance: qq.d,
      lnttQuyVariancePct: qq.p,
      lnttThangVariance: t.d,
      lnttThangVariancePct: t.p,
    },
  };
}

export interface LabelValue {
  readonly label: string;
  /** tỷ đồng */
  readonly value: Decimal;
}

/** = calculateRevenueBreakdown: sắp giảm dần theo giá trị */
export function revenueBreakdown(dt: KqhdkdData['doanhThu']): LabelValue[] {
  const g = (k: string) => dt[k] ?? Z;
  const items: [string, Decimal][] = [
    ['DT từ hoạt động tự doanh', g('tuDoanh')],
    ['DT từ hoạt động QLQ', g('doanhThuQuanLyQuy')],
    ['DT từ hoạt động QLDM', g('doanhThuQuanLyDanhMuc').plus(g('tuVan'))],
    ['DT từ hoạt động QL nguồn vốn', g('doanhThuQuanLyNguonVon')],
    ['DT khác', g('doanhThuKhac')],
  ];
  return items.sort((a, b) => b[1].cmp(a[1])).map(([label, v]) => ({ label, value: toBillion(v) }));
}

/** = calculateExpenseBreakdown: bỏ giá trị 0, sắp giảm theo |giá trị| */
export function expenseBreakdown(list: readonly ChiPhiItem[]): LabelValue[] {
  if (list.length === 0) return [];
  const sumOf = (codes: readonly string[]) =>
    list.filter((x) => codes.includes(x.ExpenseCatgCode)).reduce((a, x) => a.plus(x.Amount), Z);
  const one = (code: string) => list.find((x) => x.ExpenseCatgCode === code)?.Amount ?? Z;
  const g = TCAM_EXPENSE_GROUPS;
  const items: [string, Decimal][] = [
    ['CP lương CBNV', sumOf(g.luongCBNV)],
    ['Lỗ Kinh doanh', one('6351-911')],
    ['CP thuê văn phòng', sumOf(g.cpThueVPP)],
    ['CP khác', sumOf(g.cpKhac)],
    ['CP giao dịch chứng khoán của tự doanh', sumOf(g.cpGiaoDichCKTDTCAM)],
    ['CP dịch vụ mua ngoài', sumOf(g.cpDichVuMuaNgoai)],
    ['CP lưu ký chứng khoán của tự doanh', sumOf(g.cpLuuKyCKTDTCAM)],
    ['CP đánh giá chênh lệch tài sản tài chính', one('6352-911')],
    ['CP dự phòng nợ phải thu khó đòi', sumOf(g.cpPhaiThuKhoDoi)],
    ['CP khấu hao', sumOf(g.cpKhauHao)],
  ];
  return items
    .filter(([, v]) => !v.isZero())
    .sort((a, b) => b[1].abs().cmp(a[1].abs()))
    .map(([label, v]) => ({ label, value: toBillion(v) }));
}

export const COCAU_CHI_PHI_CATEGORIES: readonly { key: string; label: string }[] = [
  { key: 'LoKD', label: 'Lỗ Kinh doanh' },
  { key: 'luongCBNV', label: 'CP lương CBNV' },
  { key: 'cpThueVPP', label: 'CP thuê văn phòng' },
  { key: 'cpKhac', label: 'CP khác' },
  { key: 'cpGiaoDichCKTDTCAM', label: 'CP giao dịch chứng khoán của tự doanh' },
  { key: 'cpDichVuMuaNgoai', label: 'CP dịch vụ mua ngoài' },
  { key: 'cpLuuKyCKTDTCAM', label: 'CP lưu ký chứng khoán của tự doanh' },
  { key: 'DanhGiaChenhLech', label: 'CP đánh giá chênh lệch tài sản tài chính' },
  { key: 'cpPhaiThuKhoDoi', label: 'CP dự phòng nợ phải thu khó đòi' },
  { key: 'cpKhauHao', label: 'CP khấu hao' },
];

/**
 * = renderChartCoCauChiPhi: theo tháng (sắp tăng), mỗi nhóm (tỷ) + tổng.
 * Tổng = cộng MỌI trường chiPhiDetail (gồm cả chiPhiHoatDong/QLDN/… từ bảng kê) như finsupport.
 */
export interface CoCauChiPhiRow {
  readonly month: number; // allow-number: tháng
  readonly label: string;
  readonly values: Readonly<Record<string, Decimal>>;
  readonly total: Decimal;
}
export function coCauChiPhi(data: readonly KqhdkdMonth[]): CoCauChiPhiRow[] {
  return [...data]
    .sort((a, b) => a.month - b.month)
    .map((r) => ({
      month: r.month,
      label: `T${r.month}`,
      values: Object.fromEntries(COCAU_CHI_PHI_CATEGORIES.map((c) => [c.key, toBillion(r.chiPhiDetail[c.key] ?? Z)])),
      total: toBillion(Object.values(r.chiPhiDetail).reduce((a, x) => a.plus(x), Z)),
    }));
}
