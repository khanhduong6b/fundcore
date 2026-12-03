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
