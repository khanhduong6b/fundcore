import { Decimal } from '@fundcore/kernel';

/**
 * Q17 PL5 – getDataReportNDTUyThac (tcamController). Phần II (biến động giá trị danh mục từ Bravo ngoại bảng,
 * XNT CK, đánh giá danh mục) và phần IV (bảng kê giao dịch). Phần I/III cần danh mục cổ phiếu theo khách
 * (BravoStockPortfolio/FlexStockPortfolio) + getCBfactors – chưa port.
 */
type Row = Readonly<Record<string, unknown>>;
const Z = new Decimal(0);
const num = (v: unknown): Decimal => {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return Z;
  const s = String(v).trim();
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : Z;
};

export interface Pl5Triple {
  readonly trong_ky: Decimal;
  readonly ky_truoc: Decimal;
  readonly luy_ke: Decimal;
}
const T0: Pl5Triple = { trong_ky: Z, ky_truoc: Z, luy_ke: Z };
const sum = (xs: readonly Pl5Triple[]): Pl5Triple =>
  xs.reduce(
    (a, x) => ({
      trong_ky: a.trong_ky.plus(x.trong_ky),
      ky_truoc: a.ky_truoc.plus(x.ky_truoc),
      luy_ke: a.luy_ke.plus(x.luy_ke),
    }),
    T0,
  );
const minus = (a: Pl5Triple, b: Pl5Triple): Pl5Triple => ({
  trong_ky: a.trong_ky.minus(b.trong_ky),
  ky_truoc: a.ky_truoc.minus(b.ky_truoc),
  luy_ke: a.luy_ke.minus(b.luy_ke),
});

/** getContractName: bỏ hậu tố "/PLx" (4 ký tự) */
export const pl5ContractName = (docNo: string) => (/\/PL.$/.test(docNo) ? docNo.slice(0, -4) : docNo);

export interface Pl5TableIIInput {
  /** ngoại bảng kỳ này / kỳ trước (chưa lọc) */
  readonly nb: readonly Row[];
  readonly nbPre: readonly Row[];
  readonly docNo: string;
  /** XNT CK kỳ này / kỳ trước / từ đầu năm (đã lọc IsGroup) */
  readonly xnt: readonly Row[];
  readonly xntPre: readonly Row[];
  readonly xntYtd: readonly Row[];
  /** đánh giá DM: cuối kỳ này, cuối tháng trước, cuối tháng trước nữa, cuối năm trước */
  readonly dg: readonly Row[];
  readonly dgPre1: readonly Row[];
  readonly dgPre2: readonly Row[];
  readonly dgPreYear: readonly Row[];
}

export type Pl5TableII = Readonly<Record<string, Pl5Triple>>;

/** Thứ tự khoá đúng như object tableII của finsupport */
export const PL5_TABLE_II_KEYS: readonly [string, string][] = [
  ['thuNhapTuHDDauTu', 'I. Thu nhập từ hoạt động đầu tư'],
  ['coTucNhanDuoc', '  Cổ tức nhận được'],
  ['ndtNhanDuocLai', '  Lãi nhận được'],
  ['phaiThuTienGui', '  Phải thu lãi tiền gửi'],
  ['cacKhoanThuNhapKhac', '  Các khoản thu nhập khác'],
  ['chiPhi', 'II. Chi phí'],
  ['giaDichVuQldm', '  Giá dịch vụ QLDM'],
  ['phiTraNganHangLuuKy', '  Phí ngân hàng lưu ký'],
  ['phiGiaHanKhoanVayCTCK', '  Phí gia hạn khoản vay CTCK'],
  ['cacChiPhiKhac', '  Các chi phí khác'],
  ['phiPhanBoMuaBanCK', '    Phí phân bổ mua bán CK'],
  ['thueTNCNCoTucBangTien', '    Thuế TNCN cổ tức bằng tiền'],
  ['phiGDMuaTS', '    Phí GD mua tài sản'],
  ['thueTNCNBanCK', '    Thuế TNCN bán CK'],
  ['thueTNCNCoTucbangCP', '    Thuế TNCN cổ tức bằng CP'],
  ['phiGDBanTS', '    Phí GD bán tài sản'],
  ['phiLuuKyCTCKTableII', '    Phí lưu ký CTCK'],
  ['laiVayMargin', '    Lãi vay margin'],
  ['thueGTGT', '    Thuế GTGT'],
  ['thuNhapRongTuHD', 'III. Thu nhập ròng từ hoạt động đầu tư'],
  ['laiLoTuHDDauTu', 'IV. Lãi/lỗ từ hoạt động đầu tư'],
  ['laiLoDauTu', '  Lãi/lỗ đầu tư đã thực hiện'],
  ['giaTriThayDoiCacKhoanDauTu', '  Thay đổi giá trị các khoản đầu tư'],
  ['thayDoiGiaTriDM', 'V. Thay đổi giá trị danh mục do ủy thác'],
  ['giaTriTsUyThacGuiThem', '  Giá trị tài sản ủy thác gửi thêm'],
  ['giaTriTsUyThacRut', '  Giá trị tài sản ủy thác rút'],
  ['totalThayDoiGiaTriDM', 'VI. Tổng thay đổi giá trị danh mục'],
];

export function pl5TableII(i: Pl5TableIIInput): Pl5TableII {
  const contract = pl5ContractName(i.docNo);
  const nb = i.nb.filter((e) => e.DocNoSO === contract);
  const nbPre = i.nbPre.filter((e) => e.DocNoSO === contract);
  const g = (account: string, expense: string, isIncrease: boolean): Pl5Triple => {
    const cur = nb.find((e) => e.Account === account && e.ExpenseCatgCode === expense);
    const pre = nbPre.find((e) => e.Account === account && e.ExpenseCatgCode === expense);
    return isIncrease
      ? { trong_ky: num(cur?.DebitAmount), ky_truoc: num(pre?.DebitAmount), luy_ke: num(cur?.DebitAmountAcum) }
      : { trong_ky: num(cur?.CreditAmount), ky_truoc: num(pre?.CreditAmount), luy_ke: num(cur?.CreditAmountAcum) };
  };
  const phiGiaHanKhoanVayCTCK = g('024193', 'NB711', true);
  const coTucNhanDuoc = g('02311', 'NB503', true);
  const ndtNhanDuocLai = g('02112', 'NB502', true);
  const thuNhapTuHDDauTu = sum([coTucNhanDuoc, ndtNhanDuocLai]);
  const giaDichVuQldm = g('02411', 'NB607', true);
  const phiTraNganHangLuuKy = g('02412', 'NB604', true);
  const phiPhanBoMuaBanCK = g('02416', 'NB601', true);
  const thueTNCNCoTucBangTien = g('02414', 'NB703', true);
  const phiGDMuaTS = g('02418', 'NB914', true);
  const thueTNCNBanCK = g('02414', 'NB701', true);
  const thueTNCNCoTucbangCP = g('02414', 'NB705', true);
  const phiGDBanTS = g('02417', 'NB501', true);
  const phiLuuKyCTCKTableII = g('024192', 'NB710', true);
  const laiVayMargin = g('024191', 'NB700', true);
  const thueGTGT = g('024195', 'NB609', false);
  const cacChiPhiKhac = sum([
    phiPhanBoMuaBanCK,
    thueTNCNCoTucBangTien,
    phiGDMuaTS,
    thueTNCNBanCK,
    thueTNCNCoTucbangCP,
    phiGDBanTS,
    phiLuuKyCTCKTableII,
    laiVayMargin,
    thueGTGT,
    phiGiaHanKhoanVayCTCK,
  ]);
  const chiPhi = sum([giaDichVuQldm, phiTraNganHangLuuKy, cacChiPhiKhac]);
  const thuNhapRongTuHD = minus(thuNhapTuHDDauTu, chiPhi);
  const laiLo = (rows: readonly Row[]) =>
    rows.reduce((a, r) => a.plus(num(r.InterestAmount)).minus(num(r.HoleAmount)), Z);
  const laiLoDauTu: Pl5Triple = { trong_ky: laiLo(i.xnt), ky_truoc: laiLo(i.xntPre), luy_ke: laiLo(i.xntYtd) };
  const profit = (rows: readonly Row[]) => rows.reduce((a, r) => a.plus(num(r.ProfitAmount)), Z);
  const giaTriThayDoiCacKhoanDauTu: Pl5Triple = {
    trong_ky: profit(i.dg).minus(profit(i.dgPre1)),
    ky_truoc: profit(i.dgPre1).minus(profit(i.dgPre2)),
    luy_ke: profit(i.dg).minus(profit(i.dgPreYear)),
  };
  const laiLoTuHDDauTu = sum([laiLoDauTu, giaTriThayDoiCacKhoanDauTu]);
  const giaTriTsUyThacGuiThem = g('02111', 'NB102', true);
  const giaTriTsUyThacRut = sum([g('02111', 'NB201', false), g('02114', 'NB201', false)]);
  const thayDoiGiaTriDM = minus(giaTriTsUyThacGuiThem, giaTriTsUyThacRut);
  return {
    thuNhapTuHDDauTu,
    coTucNhanDuoc,
    ndtNhanDuocLai,
    phaiThuTienGui: T0,
    cacKhoanThuNhapKhac: T0,
    chiPhi,
    giaDichVuQldm,
    phiTraNganHangLuuKy,
    phiGiaHanKhoanVayCTCK,
    cacChiPhiKhac,
    phiPhanBoMuaBanCK,
    thueTNCNCoTucBangTien,
    phiGDMuaTS,
    thueTNCNBanCK,
    thueTNCNCoTucbangCP,
    phiGDBanTS,
    phiLuuKyCTCKTableII,
    laiVayMargin,
    thueGTGT,
    thuNhapRongTuHD,
    laiLoTuHDDauTu,
    laiLoDauTu,
    giaTriThayDoiCacKhoanDauTu,
    thayDoiGiaTriDM,
    giaTriTsUyThacGuiThem,
    giaTriTsUyThacRut,
    totalThayDoiGiaTriDM: sum([thuNhapRongTuHD, laiLoTuHDDauTu, thayDoiGiaTriDM]),
  };
}

/** Phần IV: bảng kê chứng từ từng ngày, giữ "Mua chứng khoán" (Mua) và "Xuất bán ủy thác" (Bán) */
export function pl5TableIV(perDay: readonly (readonly Row[])[]): (Row & { Type: 'Mua' | 'Bán' })[] {
  const out: (Row & { Type: 'Mua' | 'Bán' })[] = [];
  for (const day of perDay)
    for (const d of day) {
      if (d.Description === 'Mua chứng khoán') out.push({ ...d, Type: 'Mua' });
      if (d.Description === 'Xuất bán ủy thác') out.push({ ...d, Type: 'Bán' });
    }
  return out;
}

/** Tiền gửi không kỳ hạn: finsupport lấy cashBalance[1] (kỳ này) / [0] (kỳ trước) sau sort dateInt tăng */
export function pl5CashDeposit(balances: readonly { amount: string }[]): { trong_ky: Decimal; ky_truoc: Decimal } {
  return { trong_ky: num(balances[1]?.amount), ky_truoc: num(balances[0]?.amount) };
}

// ───────────── Phần I / III: danh mục cổ phiếu theo khách (getPortfolioStockByCustomer) + CB factors ─────────────

export interface Pl5Holding {
  readonly itemCode: string;
  readonly itemName: string;
  readonly itemGroupCode: string;
  readonly stockExchangeCode: string;
  /** null = finsupport undefined (không có tồn cuối tháng trước) */
  readonly openInventory: Decimal | null;
  readonly closeInventory: Decimal;
  readonly marketPrice: Decimal;
  /** sau calMarketAmount: CPCY = closeInventory × 10000 */
  readonly marketAmount: Decimal;
  readonly closeUnitCost: Decimal;
}
export interface Pl5BravoHolding {
  readonly itemCode: string;
  readonly itemName: string | null;
  readonly closeInventory: string;
  readonly closeUnitCost: string;
  readonly itemGroupCode: string | null;
  readonly stockExchangeCode: string | null;
}
export interface Pl5FlexAsset {
  readonly symbol: string;
  readonly assetId: string;
  readonly volume: string;
  readonly costPrice: string;
}

const CPCY_PRICE = new Decimal(10000);

/** = getPortfolioStockByCustomer + calMarketAmount (đặt marketAmount CPCY = KL × 10000) */
export function pl5Portfolio(
  bravo: readonly Pl5BravoHolding[],
  flex: readonly Pl5FlexAsset[],
  bravoPre: readonly Pl5BravoHolding[],
  flexPre: readonly Pl5FlexAsset[],
  prices: ReadonlyMap<string, Decimal>,
): Pl5Holding[] {
  const preB = new Map(bravoPre.map((e) => [e.itemCode, num(e.closeInventory)]));
  const preF = new Map(flexPre.map((e) => [e.symbol, num(e.volume)]));
  const out: Pl5Holding[] = bravo.map((b) => {
    const price = prices.get(b.itemCode) ?? Z;
    return {
      itemCode: b.itemCode,
      itemName: b.itemName ?? '',
      itemGroupCode: b.itemGroupCode ?? '',
      stockExchangeCode: b.stockExchangeCode ?? '',
      openInventory: preB.get(b.itemCode) ?? null,
      closeInventory: num(b.closeInventory),
      marketPrice: price,
      marketAmount: num(b.closeInventory).times(price),
      closeUnitCost: num(b.closeUnitCost),
    };
  });
  for (const f of flex.filter((x) => x.assetId === 'CK')) {
    const price = prices.get(f.symbol) ?? Z;
    out.push({
      itemCode: f.symbol,
      itemName: '',
      itemGroupCode: '',
      stockExchangeCode: '',
      openInventory: preF.get(f.symbol) ?? null,
      closeInventory: num(f.volume),
      marketPrice: price,
      marketAmount: num(f.volume).times(price),
      closeUnitCost: num(f.costPrice),
    });
  }
  const sold = (itemCode: string, open: Decimal, cost: Decimal): Pl5Holding => ({
    itemCode,
    itemName: '',
    itemGroupCode: '',
    stockExchangeCode: '',
    openInventory: open,
    closeInventory: Z,
    marketPrice: Z,
    marketAmount: Z,
    closeUnitCost: cost,
  });
  const keys = new Set(out.map((x) => x.itemCode));
  for (const p of bravoPre)
    if (!keys.has(p.itemCode)) out.push(sold(p.itemCode, num(p.closeInventory), num(p.closeUnitCost)));
  const keys2 = new Set(out.map((x) => x.itemCode));
  // finsupport: preFlexData không lọc asset_id ở bước này
  for (const p of flexPre) if (!keys2.has(p.symbol)) out.push(sold(p.symbol, num(p.volume), num(p.costPrice)));
  return out.map((h) => (h.itemGroupCode === 'CPCY' ? { ...h, marketAmount: h.closeInventory.times(CPCY_PRICE) } : h));
}

export interface Pl5CbDetails {
  readonly phaiThuDetails: readonly { expenseCatgCode: string; accountCode: string; amount: string }[];
  readonly phaiTraDetails: readonly { expenseCatgCode: string; accountCode: string; amount: string }[];
}
export interface Pl5Pair {
  readonly trong_ky: Decimal;
  readonly ky_truoc: Decimal;
}

export const PL5_TABLE_I_KEYS: readonly [string, string][] = [
  ['tien', '1. Tiền'],
  ['tienGuiKhongKyHan', '  Tiền gửi không kỳ hạn'],
  ['tienGuiCoKyHan3Thang', '  Tiền gửi có kỳ hạn ≤ 3 tháng'],
  ['coPhieu', '2. Cổ phiếu'],
  ['traiPhieu', '3. Trái phiếu'],
  ['hopDongTienGui1Thang', '4. HĐ tiền gửi > 1 tháng'],
  ['hopDongTienGuiTren3Thang', '5. HĐ tiền gửi > 3 tháng'],
  ['phaiThuTuCoTucBangTien', '6. Phải thu cổ tức bằng tiền'],
  ['laiDuocNhan', '7. Lãi được nhận'],
  ['phaiThuTuGDBanCK', '8. Phải thu từ GD bán CK'],
  ['cacKhoanPhaiThuKhac', '9. Các khoản phải thu khác'],
  ['cacLoaiCKKhac', '10. Các loại CK khác'],
  ['tongTs', 'I. Tổng tài sản'],
  ['tienThanhToanMuaCK', '1. Phải trả mua CK'],
  ['cacKhoanPhaiTraKhac', '2. Các khoản phải trả khác'],
  ['phaiTraPhiQldm', '  Phải trả phí QLDM'],
  ['phaiTraNganHangLuuKy', '  Phải trả ngân hàng lưu ký'],
  ['phiMGCTCK', '  Phí môi giới CTCK'],
  ['phaiTraPhiPhanBoMuaBanCK', '  Phí phân bổ mua bán CK'],
  ['thueTNCNBanCk', '  Thuế TNCN bán CK'],
  ['thueTNCNCoTucBangTienTable1', '  Thuế TNCN cổ tức bằng tiền'],
  ['thueTNCNBanCkLaCoTuc', '  Thuế TNCN bán CK là cổ tức'],
  ['khoanVayKhac', '  Khoản vay khác'],
  ['laiVayGDKyQuy', '    Lãi vay GD ký quỹ'],
  ['khoanVayGDKyQuy', '    Khoản vay GD ký quỹ'],
  ['phiLuuKyCTCK', '    Phí lưu ký CTCK'],
  ['tongNo', 'II. Tổng nợ'],
  ['tongTsRong', 'III. Tài sản ròng'],
];

export interface Pl5TableIResult {
  readonly rows: Readonly<Record<string, Pl5Pair>>;
  readonly totalStockCurr: Decimal;
  /** preMarketAmount theo itemCode cho chi tiết cổ phiếu */
  readonly preMarket: ReadonlyMap<string, Decimal>;
}

const P0: Pl5Pair = { trong_ky: Z, ky_truoc: Z };
const psum = (xs: readonly Pl5Pair[]): Pl5Pair =>
  xs.reduce((a, x) => ({ trong_ky: a.trong_ky.plus(x.trong_ky), ky_truoc: a.ky_truoc.plus(x.ky_truoc) }), P0);

const cbFinder =
  (cur: Pl5CbDetails, pre: Pl5CbDetails, side: 'phaiThuDetails' | 'phaiTraDetails') =>
  (expense: string, account: string): Pl5Pair => {
    const f = (d: Pl5CbDetails) => d[side].find((e) => e.expenseCatgCode === expense && e.accountCode === account);
    return { trong_ky: num(f(cur)?.amount), ky_truoc: num(f(pre)?.amount) };
  };

export function pl5TableI(
  portfolio: readonly Pl5Holding[],
  portfolioPre: readonly Pl5Holding[],
  cash: { trong_ky: Decimal; ky_truoc: Decimal },
  cb: Pl5CbDetails,
  cbPre: Pl5CbDetails,
): Pl5TableIResult {
  const preMarket = new Map(portfolioPre.map((h) => [h.itemCode, h.marketAmount]));
  let cur = Z;
  let pre = Z;
  for (const h of portfolio) {
    cur = cur.plus(h.marketAmount);
    pre = pre.plus(preMarket.get(h.itemCode) ?? Z);
  }
  const thu = cbFinder(cb, cbPre, 'phaiThuDetails');
  const tra = cbFinder(cb, cbPre, 'phaiTraDetails');
  const tienGuiKhongKyHan: Pl5Pair = cash;
  const tien = psum([tienGuiKhongKyHan, P0]);
  const coPhieu: Pl5Pair = { trong_ky: cur, ky_truoc: pre };
  const phaiThuTuCoTucBangTien = thu('NB503', '02311');
  const phaiThuTuGDBanCK = thu('NB501', '02313');
  const tienThanhToanMuaCK = tra('NB301', '02413');
  const phaiTraNganHangLuuKy = tra('NB604', '02412');
  const phaiTraPhiQldm = tra('NB607', '02411');
  const phaiTraPhiPhanBoMuaBanCK = tra('NB601', '02416');
  const thueTNCNBanCk = tra('NB701', '02414');
  const thueTNCNCoTucBangTienTable1 = tra('NB703', '02414');
  const thueTNCNBanCkLaCoTuc = tra('NB705', '02414');
  const phiMGCTCK = psum([tra('NB501', '02417'), tra('NB914', '02418')]);
  const laiVayGDKyQuy = tra('NB700', '024191');
  const khoanVayGDKyQuy = tra('NB704', '024191');
  const phiLuuKyCTCK = tra('NB710', '024192');
  const khoanVayKhac = psum([laiVayGDKyQuy, khoanVayGDKyQuy, phiLuuKyCTCK]);
  const cacKhoanPhaiTraKhac = psum([
    phaiTraPhiQldm,
    phaiTraNganHangLuuKy,
    phiMGCTCK,
    phaiTraPhiPhanBoMuaBanCK,
    thueTNCNBanCk,
    thueTNCNCoTucBangTienTable1,
    thueTNCNBanCkLaCoTuc,
    khoanVayKhac,
  ]);
  const tongTs = psum([tien, coPhieu, phaiThuTuCoTucBangTien, P0, phaiThuTuGDBanCK, P0, P0]);
  const tongNo = psum([tienThanhToanMuaCK, cacKhoanPhaiTraKhac]);
  return {
    totalStockCurr: cur,
    preMarket,
    rows: {
      tien,
      tienGuiKhongKyHan,
      tienGuiCoKyHan3Thang: P0,
      coPhieu,
      traiPhieu: P0,
      hopDongTienGui1Thang: P0,
      hopDongTienGuiTren3Thang: P0,
      phaiThuTuCoTucBangTien,
      laiDuocNhan: P0,
      phaiThuTuGDBanCK,
      cacKhoanPhaiThuKhac: P0,
      cacLoaiCKKhac: P0,
      tongTs,
      tienThanhToanMuaCK,
      cacKhoanPhaiTraKhac,
      phaiTraPhiQldm,
      phaiTraNganHangLuuKy,
      phiMGCTCK,
      phaiTraPhiPhanBoMuaBanCK,
      thueTNCNBanCk,
      thueTNCNCoTucBangTienTable1,
      thueTNCNBanCkLaCoTuc,
      khoanVayKhac,
      laiVayGDKyQuy,
      khoanVayGDKyQuy,
      phiLuuKyCTCK,
      tongNo,
      tongTsRong: {
        trong_ky: tongTs.trong_ky.minus(tongNo.trong_ky),
        ky_truoc: tongTs.ky_truoc.minus(tongNo.ky_truoc),
      },
    },
  };
}

/** value / total || 0 như JS (0/0 → 0; x/0 → ±Infinity) */
export function jsRatio(value: Decimal, total: Decimal): string {
  if (total.isZero()) return value.isZero() ? '0' : value.isNegative() ? '-Infinity' : 'Infinity';
  return value.div(total).toString();
}

export interface Pl5TableIIIRow {
  readonly key: string;
  readonly label: string;
  readonly closeInventory: Decimal | null;
  readonly value: Decimal;
  readonly ratio: string;
}
export interface Pl5TableIIIResult {
  readonly total: Decimal;
  readonly summary: readonly Pl5TableIIIRow[];
  readonly holdings: readonly { group: string; holding: Pl5Holding; ratio: string }[];
}

export function pl5TableIII(
  portfolio: readonly Pl5Holding[],
  totalStockCurr: Decimal,
  cashCur: Decimal,
  cb: Pl5CbDetails,
  cbPre: Pl5CbDetails,
): Pl5TableIIIResult {
  const cpny = portfolio.filter((e) => e.itemGroupCode === 'CPNY');
  const mucA = cpny.filter((e) => e.stockExchangeCode !== 'UPCOM');
  const dky = cpny.filter((e) => e.stockExchangeCode === 'UPCOM');
  const cpcy = portfolio.filter((e) => e.itemGroupCode === 'CPCY');
  const inv = (xs: readonly Pl5Holding[]) => xs.reduce((a, x) => a.plus(x.closeInventory), Z);
  const mv = (xs: readonly Pl5Holding[]) => xs.reduce((a, x) => a.plus(x.marketAmount), Z);
  const thu = cbFinder(cb, cbPre, 'phaiThuDetails');
  const phaiThuVeGDBanCK = thu('NB501', '02313').trong_ky;
  const coTucBangTien = thu('NB503', '02311').trong_ky;
  const cacKhoanPhaiThu = phaiThuVeGDBanCK.plus(coTucBangTien);
  const tongTsIII = cacKhoanPhaiThu;
  const tongTien = cashCur;
  const total = totalStockCurr.plus(tongTsIII).plus(tongTien);
  const r = (key: string, label: string, value: Decimal, closeInventory: Decimal | null = null): Pl5TableIIIRow => ({
    key,
    label,
    closeInventory,
    value,
    ratio: jsRatio(value, total),
  });
  const zero = (key: string, label: string): Pl5TableIIIRow => ({
    key,
    label,
    closeInventory: Z,
    value: Z,
    ratio: '0',
  });
  return {
    total,
    holdings: [
      ...mucA.map((h) => ({ group: 'ckNiemYet.cpNiemYet', holding: h, ratio: jsRatio(h.marketAmount, total) })),
      ...dky.map((h) => ({ group: 'ckNiemYet.coPhieuDKyGiaoDich', holding: h, ratio: jsRatio(h.marketAmount, total) })),
      ...cpcy.map((h) => ({ group: 'ckChuaNiemYet.coPhieu', holding: h, ratio: jsRatio(h.marketAmount, total) })),
    ],
    summary: [
      r('ckNiemYet', 'I. Chứng khoán niêm yết', mv(mucA).plus(mv(dky)), inv(mucA).plus(inv(dky))),
      r('ckNiemYet.cpNiemYet', '  Cổ phiếu niêm yết', mv(mucA), inv(mucA)),
      r('ckNiemYet.coPhieuDKyGiaoDich', '  Cổ phiếu đăng ký giao dịch', mv(dky), inv(dky)),
      zero('ckNiemYet.ccq', '  Chứng chỉ quỹ'),
      zero('ckNiemYet.traiPhieu', '  Trái phiếu'),
      zero('ckNiemYet.ckKhac', '  Chứng khoán khác'),
      r('ckChuaNiemYet', 'II. Chứng khoán chưa niêm yết', mv(cpcy), inv(cpcy)),
      r('ckChuaNiemYet.coPhieu', '  Cổ phiếu', mv(cpcy), inv(cpcy)),
      zero('ckChuaNiemYet.ccq', '  Chứng chỉ quỹ'),
      zero('ckChuaNiemYet.traiPhieu', '  Trái phiếu'),
      zero('ckChuaNiemYet.ckKhac', '  Chứng khoán khác'),
      zero('taiSanKhac.hopDongTienGuiCoKyHan1Thang', 'III. HĐ tiền gửi có kỳ hạn > 1 tháng'),
      r('taiSanKhac.cacKhoanPhaiThuTableIII', 'IV. Các khoản phải thu', cacKhoanPhaiThu),
      r('taiSanKhac.phaiThuVeGDBanCK', '  Phải thu về GD bán CK', phaiThuVeGDBanCK),
      r('taiSanKhac.coTucBangTien', '  Cổ tức bằng tiền', coTucBangTien),
      zero('taiSanKhac.phaiThuKhac', '  Phải thu khác'),
      r('taiSanKhac.tongTs', 'Tổng tài sản khác', tongTsIII),
      r('tien.tien.tienGuiKhongKyHan', 'V. Tiền gửi không kỳ hạn', cashCur),
      r('tien.tien.tienGuiCoKyHan3Thang', '  Tiền gửi có kỳ hạn ≤ 3 tháng', Z),
      r('tien.tienGuiNganHang', '  Tiền gửi ngân hàng', Z),
      r('tien.tongTien', 'Tổng tiền', tongTien),
      r('tongDMDauTu', 'Tổng giá trị danh mục đầu tư', total),
    ],
  };
}
