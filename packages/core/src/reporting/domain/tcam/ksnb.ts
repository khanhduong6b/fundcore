import { Decimal } from '@fundcore/kernel';

/**
 * C8 – Dữ liệu cung cấp KSNB (finsupport main tcamController.getDataFileBCHD → sheet NOTE của
 * template_TCAM_TCIF_TCGF-Du lieu cung cap KSNB.xlsx). Giống nhau trên nhánh `tcam` và `main`.
 */
const Z = new Decimal(0);
type Row = Readonly<Record<string, unknown>>;
const num = (v: unknown): Decimal => {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return Z;
  const s = String(v).trim();
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : Z;
};
const sum = (rows: readonly Row[], f: string, pred: (r: Row) => boolean = () => true) =>
  rows.reduce((a, r) => (pred(r) ? a.plus(num(r[f])) : a), Z);

/** finsupport hard-code vốn quỹ TCIF */
export const KSNB_QUY_TCIF: Decimal = new Decimal(50_000_000_000);

export interface KsnbTable1Input {
  /** TCGF (calcTCGFMonthlyReport): null = chưa có nguồn */
  readonly tcgfSoLuongCCQ: Decimal | null;
  readonly tcgfTaiSanRong: Decimal | null;
  readonly tcgfPhiQlQuy: Decimal | null;
  /** Σ PhiQuanLyQuyMoTraCtyQlq các tháng trong năm */
  readonly tcgfPhiQlQuyLuyKe: Decimal | null;
  /** Bravo E01 BangKeChiTietChungTuTheoTaiKhoan: Account 337 / CrspAccount 33222 (Nợ + Có) */
  readonly bangKe: readonly Row[] | null;
  readonly bangKeLuyKe: readonly Row[] | null;
  /** TCIF F2: KQHĐ D7 (kỳ + lũy kế) và CĐTS D27 */
  readonly tcifD7: Decimal;
  readonly tcifD7Acc: Decimal;
  readonly tcifD27: Decimal;
}

const giaDvMuaLai = (rows: readonly Row[] | null) =>
  rows
    ? rows.reduce(
        (a, r) =>
          String(r.Account ?? '') === '337' && String(r.CrspAccount ?? '') === '33222'
            ? a.plus(num(r.DebitAmount)).plus(num(r.CreditAmount))
            : a,
        Z,
      )
    : null;

/** = data.table1 (ô H/K/L/M 6–13 sheet NOTE); trường phụ thuộc TCGF thiếu nguồn → tính như 0 */
export type KsnbTable1 = Readonly<Record<string, Decimal | null>>;
export function ksnbTable1(i: KsnbTable1Input): KsnbTable1 {
  const g = (d: Decimal | null) => d ?? Z;
  const giaDichVuMuaLai = giaDvMuaLai(i.bangKe);
  const giaDichVuMuaLaiLuyKe = giaDvMuaLai(i.bangKeLuyKe);
  const phi = g(i.tcgfPhiQlQuy);
  return {
    slCCQLuuHanh: i.tcgfSoLuongCCQ,
    tsRongQuy: i.tcgfTaiSanRong,
    phiQLQuyMoTraCtyQlq: i.tcgfPhiQlQuy,
    giaDichVuMuaLai,
    tongGiaTriDVQL: phi.plus(g(giaDichVuMuaLai)),
    tsRongTCIF: i.tcifD27,
    chiPhiQl: i.tcifD7,
    tongGiaTriDVQLTCIF: i.tcifD7,
    quyTCIF: KSNB_QUY_TCIF,
    giaDVLuyKe: i.tcifD7Acc.plus(g(i.tcgfPhiQlQuyLuyKe)),
    giaDichVuMuaLaiLuyKe,
    tongGiaTriDVQLLuyKe: i.tcifD7Acc.plus(g(i.tcgfPhiQlQuyLuyKe)).plus(g(giaDichVuMuaLaiLuyKe)),
    totalVon: g(i.tcgfSoLuongCCQ).plus(KSNB_QUY_TCIF),
    totalTsRong: g(i.tcgfTaiSanRong).plus(i.tcifD27),
    totalGiaTriDVQL: phi.plus(i.tcifD7),
    totalGiaDVMuaLai: giaDichVuMuaLai,
    totalGiaTriDV: phi.plus(g(giaDichVuMuaLai)).plus(i.tcifD7),
  };
}

export type KsnbGroup = 'CN_TN' | 'TC_TN' | 'CN_NN' | 'TC_NN';
/** TN = khách ngôn ngữ 'vi', NN = còn lại (kể cả không xác định); chỉ mã bắt đầu CN / TC */
export function ksnbGroup(code: string, language: string | null | undefined): KsnbGroup | null {
  const kind = code.startsWith('CN') ? 'CN' : code.startsWith('TC') ? 'TC' : null;
  if (!kind) return null;
  return `${kind}_${language === 'vi' ? 'TN' : 'NN'}` as KsnbGroup;
}

export interface KsnbTable2Input {
  /** usp_Kcd_SoTongHopCongNo TK 13221: CustomerCode, DebitAmount – tháng và từ đầu năm */
  readonly congNo: readonly Row[];
  readonly congNoLuyKe: readonly Row[];
  /** ngôn ngữ theo mã KH (toàn bộ Customer) */
  readonly languageByCode: ReadonlyMap<string, string | null>;
  /** khách đang hoạt động cuối tháng (đã loại danh sách loại trừ), mã + tên */
  readonly activeCustomers: readonly { code: string; name: string }[];
  /** NAV theo mã KH */
  readonly navs: readonly { customerCode: string; nav: Decimal }[];
}

const GROUPS: readonly KsnbGroup[] = ['CN_TN', 'TC_TN', 'CN_NN', 'TC_NN'];

/** = mapPhiQldmNDT + customerMarketDataDetail (table2: số HĐ, GTTT, phí QLDM tháng/lũy kế theo nhóm NĐT) */
export interface KsnbTable2 {
  readonly contracts: Readonly<Record<KsnbGroup, number>>; // allow-number: đếm HĐ
  readonly marketValue: Readonly<Record<KsnbGroup, Decimal>>;
  readonly fee: Readonly<Record<KsnbGroup, Decimal>>;
  readonly feeLuyKe: Readonly<Record<KsnbGroup, Decimal>>;
  readonly totals: Readonly<Record<string, Decimal | number>>; // allow-number: đếm HĐ
  readonly detail: Readonly<Record<KsnbGroup, { customerName: string; marketValue: Decimal }[]>>;
}
export function ksnbTable2(i: KsnbTable2Input): KsnbTable2 {
  const zero = () => Object.fromEntries(GROUPS.map((g) => [g, Z])) as Record<KsnbGroup, Decimal>;
  const fee = zero();
  const feeLuyKe = zero();
  const marketValue = zero();
  const contracts = Object.fromEntries(GROUPS.map((g) => [g, 0])) as Record<KsnbGroup, number>; // allow-number: đếm HĐ
  const detail = Object.fromEntries(GROUPS.map((g) => [g, [] as { customerName: string; marketValue: Decimal }[]]));
  const addFee = (rows: readonly Row[], into: Record<KsnbGroup, Decimal>) => {
    for (const r of rows) {
      const code = String(r.CustomerCode ?? '');
      const g = ksnbGroup(code, i.languageByCode.get(code));
      if (g) into[g] = into[g].plus(num(r.DebitAmount));
    }
  };
  addFee(i.congNo, fee);
  addFee(i.congNoLuyKe, feeLuyKe);
  const seen = new Set<string>();
  for (const c of i.activeCustomers) {
    if (seen.has(c.code)) continue;
    seen.add(c.code);
    const g = ksnbGroup(c.code, i.languageByCode.get(c.code));
    if (!g) continue;
    const nav = i.navs.filter((n) => n.customerCode === c.code).reduce((a, n) => a.plus(n.nav), Z);
    contracts[g] += 1;
    marketValue[g] = marketValue[g].plus(nav);
    detail[g]?.push({ customerName: c.name, marketValue: nav });
  }
  const s2 = (r: Record<KsnbGroup, Decimal>, a: KsnbGroup, b: KsnbGroup) => r[a].plus(r[b]);
  const tot = (r: Record<KsnbGroup, Decimal>) => s2(r, 'CN_TN', 'TC_TN').plus(s2(r, 'CN_NN', 'TC_NN'));
  return {
    contracts,
    marketValue,
    fee,
    feeLuyKe,
    totals: {
      contracts_TN: contracts.CN_TN + contracts.TC_TN,
      contracts_NN: contracts.CN_NN + contracts.TC_NN,
      contracts: contracts.CN_TN + contracts.TC_TN + contracts.CN_NN + contracts.TC_NN,
      marketValue_TN: s2(marketValue, 'CN_TN', 'TC_TN'),
      marketValue_NN: s2(marketValue, 'CN_NN', 'TC_NN'),
      marketValue: tot(marketValue),
      fee_TN: s2(fee, 'CN_TN', 'TC_TN'),
      fee_NN: s2(fee, 'CN_NN', 'TC_NN'),
      fee: tot(fee),
      feeLuyKe_TN: s2(feeLuyKe, 'CN_TN', 'TC_TN'),
      feeLuyKe_NN: s2(feeLuyKe, 'CN_NN', 'TC_NN'),
      feeLuyKe: tot(feeLuyKe),
    },
    detail: detail as Record<KsnbGroup, { customerName: string; marketValue: Decimal }[]>,
  };
}

/** = Table 3 (dòng 43/45/56): mua = XNT nhập (KL, GT), bán KL = XNT xuất, bán GT = SoChiTietCongNo 1311 Nợ đối ứng 12111/5151 */
export function ksnbTrades(i: {
  xnt: readonly Row[];
  xntLuyKe: readonly Row[];
  congNo1311: readonly Row[];
  congNo1311LuyKe: readonly Row[];
}): Readonly<Record<string, Decimal>> {
  const sell = (r: Row) => ['12111', '5151'].includes(String(r.CrspAccount ?? ''));
  return {
    quantityBuy: sum(i.xnt, 'ReceiptQuantity'),
    valueBuy: sum(i.xnt, 'ReceiptAmount'),
    quantitySell: sum(i.xnt, 'DeliveryQuantity'),
    valueSell: sum(i.congNo1311, 'DebitAmount', sell),
    quantityBuyLuyKe: sum(i.xntLuyKe, 'ReceiptQuantity'),
    valueBuyLuyKe: sum(i.xntLuyKe, 'ReceiptAmount'),
    quantitySellLuyKe: sum(i.xntLuyKe, 'DeliveryQuantity'),
    valueSellLuyKe: sum(i.congNo1311LuyKe, 'DebitAmount', sell),
  };
}
