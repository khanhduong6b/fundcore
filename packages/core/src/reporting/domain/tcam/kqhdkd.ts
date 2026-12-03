import { Decimal } from '@fundcore/kernel';

/** C7 – TCAMReportController.getDataKqHdKd (Bravo usp_Kct_TransactionListing + tcam_qlts_chi_phis) */
const Z = new Decimal(0);
const num = (v: unknown): Decimal => {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return Z;
  const s = String(v).trim();
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : Z;
};
type Row = Readonly<Record<string, unknown>>;

/** nhóm mã khoản mục chi phí (finsupport hard-code) */
export const TCAM_EXPENSE_GROUPS = {
  luongCBNV: ['CP101', 'CP104', 'CP105', 'CP106', 'CP199', 'CP814', 'CP103'],
  cpThueVPP: ['CP503'],
  cpKhac: [
    'CP501',
    'CP707',
    'CP806',
    'CP811.1',
    'CP801',
    'CP802',
    'CP803',
    'CP508',
    'CP804',
    'CP817',
    'CP899',
    'CP108',
    'CP816',
  ],
  cpGiaoDichCKTDTCAM: ['CP900', 'CP007'],
  cpDichVuMuaNgoai: [
    'CP706',
    'CP717',
    'CP815',
    'CP809',
    'CP701',
    'CP702',
    'CP713',
    'CP405',
    'CP812',
    'CP920',
    'CP302',
    'CP921',
    'CP819',
    'CP922',
    'CP923',
  ],
  cpLuuKyCKTDTCAM: ['CP818', 'CP008'],
  cpPhaiThuKhoDoi: ['CP637'],
  cpKhauHao: ['CP402'],
} as const;
/** danh sách mã tính vào chiPhi tháng (đúng thứ tự finsupport; = hợp các nhóm) */
const CHI_PHI_CODES: ReadonlySet<string> = new Set(Object.values(TCAM_EXPENSE_GROUPS).flat());

export interface ChiPhiItem {
  readonly ExpenseCatgCode: string;
  readonly ExpenseCatgName: string;
  Amount: Decimal;
}
export interface KqhdkdMonth {
  readonly month: number; // allow-number: tháng
  readonly doanhThu: Decimal;
  readonly chiPhi: Decimal;
  readonly thue: Decimal;
  readonly loiNhuanTT: Decimal;
  readonly chiPhiDetail: Readonly<Record<string, Decimal>>;
  readonly doanhThuDetail: Readonly<Record<string, Decimal>>;
}
export interface KqhdkdData {
  readonly chiPhiList: ChiPhiItem[];
  readonly doanhThu: Readonly<Record<string, Decimal>>;
  readonly dataByMonth: KqhdkdMonth[];
}

/** sum Amount theo điều kiện TK nợ / có */
const makeSum =
  (rows: readonly Row[]) =>
  (pred: (d: string, c: string) => boolean): Decimal =>
    rows.reduce(
      (a, r) => (pred(String(r.DebitAccount ?? ''), String(r.CreditAccount ?? '')) ? a.plus(num(r.Amount)) : a),
      Z,
    );

/** = aggregate $group theo ExpenseCatgCode ($first tên, $sum Amount) */
export function groupChiPhi(rows: readonly Row[]): ChiPhiItem[] {
  const by = new Map<string, ChiPhiItem>();
  for (const r of rows) {
    const code = String(r.ExpenseCatgCode ?? '');
    const cur = by.get(code);
    if (cur) cur.Amount = cur.Amount.plus(num(r.Amount));
    else
      by.set(code, { ExpenseCatgCode: code, ExpenseCatgName: String(r.ExpenseCatgName ?? ''), Amount: num(r.Amount) });
  }
  return [...by.values()];
}

const addOrPush = (list: ChiPhiItem[], code: string, name: string, amount: Decimal) => {
  const f = list.find((x) => x.ExpenseCatgCode === code);
  if (f) f.Amount = f.Amount.plus(amount);
  else list.push({ ExpenseCatgCode: code, ExpenseCatgName: name, Amount: amount });
};

/**
 * Port nguyên getDataKqHdKd: chiPhiRows = tcam_qlts_chi_phis {year, month ∈ months}; bangKe(month) = bảng kê chứng từ Bravo tháng đó.
 * Giữ nguyên các điểm lạ của finsupport (LoKD lấy Có 6351/Nợ 911 nhưng doanh thu trừ Nợ 6351/Có 911; tuVan = 0).
 */
export function computeTcamKqhdkd(
  year: number, // allow-number: năm
  months: readonly number[],
  chiPhiRows: readonly Row[],
  bangKeByMonth: ReadonlyMap<number, readonly Row[]>,
): KqhdkdData {
  const chiPhiList = groupChiPhi(chiPhiRows);
  let laiCKKD = Z;
  let coTuc = Z;
  let doanhThuQuanLyQuy = Z;
  let doanhThuQuanLyNguonVon = Z;
  let doanhThuQuanLyDanhMuc = Z;
  let doanhThuKhac = Z;
  let doanhThuQLDM_Detail = Z;
  let doanhThuTuVan_Detail = Z;
  let doanhThuChungChiTienGui = Z;
  const dataByMonth: KqhdkdMonth[] = [];
  const isNV = (a: string) => a === '51541' || a === '51542' || a === '5155';
  for (const month of months) {
    const s = makeSum(bangKeByMonth.get(month) ?? []);
    const detailRows = chiPhiRows.filter((r) => Number(r.month) === month && Number(r.year) === year);
    const sumCodes = (codes: readonly string[]) =>
      detailRows.reduce((a, r) => (codes.includes(String(r.ExpenseCatgCode ?? '')) ? a.plus(num(r.Amount)) : a), Z);

    const LoKD = s((d, c) => c === '6351' && d === '911');
    if (LoKD.gt(0)) addOrPush(chiPhiList, '6351-911', 'Lỗ kinh doanh CK', LoKD);
    const Thue = s((d, c) => d === '911' && c === '8211').minus(s((d, c) => c === '911' && d === '8211'));
    const DanhGiaChenhLech = s((d, c) => d === '911' && c === '6352').minus(s((d, c) => d === '6352' && c === '911'));
    if (!DanhGiaChenhLech.isZero()) addOrPush(chiPhiList, '6352-911', 'Danh gia chenh lech', DanhGiaChenhLech);

    const dtQLQ = s((d, c) => d === '5111' && c === '911');
    const dtQLDM = s((d, c) => (d === '5112' || d === '5114') && c === '911');
    const dtNV = s((d, c) => isNV(d) && c === '911').minus(s((d, c) => isNV(c) && d === '911'));
    const dtKhac = s((d, c) => c === '911' && (d === '5116' || d === '5118'));
    const lai = s((d, c) => d === '5151' && c === '911');
    const ct = s((d, c) => d === '5152' && c === '911');
    const lo6351 = s((d, c) => d === '6351' && c === '911');
    const qldm5112 = s((d, c) => d === '5112' && c === '911');
    const tv5114 = s((d, c) => d === '5114' && c === '911');

    laiCKKD = laiCKKD.plus(lai);
    coTuc = coTuc.plus(ct);
    doanhThuQuanLyQuy = doanhThuQuanLyQuy.plus(dtQLQ);
    doanhThuQuanLyDanhMuc = doanhThuQuanLyDanhMuc.plus(dtQLDM);
    doanhThuQuanLyNguonVon = doanhThuQuanLyNguonVon.plus(dtNV);
    doanhThuKhac = doanhThuKhac.plus(dtKhac);
    doanhThuQLDM_Detail = doanhThuQLDM_Detail.plus(qldm5112);
    doanhThuTuVan_Detail = doanhThuTuVan_Detail.plus(tv5114);
    doanhThuChungChiTienGui = doanhThuChungChiTienGui.plus(
      s((d, c) => d === '5155' && c === '911').minus(s((d, c) => d === '911' && c === '5155')),
    );

    const doanhThu = dtQLQ.plus(dtQLDM).plus(dtKhac).plus(lai).minus(lo6351).plus(ct).plus(dtNV);
    const chiPhi = detailRows
      .filter((r) => CHI_PHI_CODES.has(String(r.ExpenseCatgCode ?? '')))
      .reduce((a, r) => a.plus(num(r.Amount)), Z)
      .plus(LoKD)
      .plus(DanhGiaChenhLech);
    const g = TCAM_EXPENSE_GROUPS;
    dataByMonth.push({
      month,
      doanhThu,
      chiPhi,
      thue: Thue,
      loiNhuanTT: doanhThu.minus(chiPhi),
      chiPhiDetail: {
        chiPhiHoatDong: s((d, c) => c.startsWith('637') && d === '911').minus(
          s((d, c) => d.startsWith('637') && c === '911'),
        ),
        chiPhiQuanLyDN: s((d, c) => c.startsWith('642') && d === '911').minus(
          s((d, c) => c === '911' && d.startsWith('642')),
        ),
        chiPhiKhac_bangke: s((d, c) => c.startsWith('811') && d === '911'),
        chiPhiTaiChinhKhac: s((d, c) => (c === '6353' || c === '6355' || c === '6356') && d === '911'),
        LoKD,
        DanhGiaChenhLech,
        luongCBNV: sumCodes(g.luongCBNV),
        cpThueVPP: sumCodes(g.cpThueVPP),
        cpKhac: sumCodes(g.cpKhac),
        cpGiaoDichCKTDTCAM: sumCodes(g.cpGiaoDichCKTDTCAM),
        cpDichVuMuaNgoai: sumCodes(g.cpDichVuMuaNgoai),
        cpLuuKyCKTDTCAM: sumCodes(g.cpLuuKyCKTDTCAM),
        cpPhaiThuKhoDoi: sumCodes(g.cpPhaiThuKhoDoi),
        cpKhauHao: sumCodes(g.cpKhauHao),
      },
      doanhThuDetail: {
        doanhThuQuanLyQuy: dtQLQ,
        doanhThuQuanLyDanhMuc: qldm5112,
        laiCKKD: lai,
        coTuc: ct,
        tuDoanh: lai.minus(lo6351).plus(ct),
        doanhThuQuanLyNguonVon: dtNV,
        doanhThuKhac: dtKhac,
        doanhThuQLDM_Detail: qldm5112,
        doanhThuTuVan_Detail: tv5114,
        thuNhapKhac: s((d, c) => c === '911' && (d === '7118' || d === '7119')),
      },
    });
  }
  return {
    chiPhiList,
    doanhThu: {
      doanhThuQuanLyQuy,
      doanhThuQuanLyDanhMuc,
      tuDoanh: laiCKKD.plus(coTuc),
      laiCKKD,
      coTuc,
      doanhThuKhac,
      doanhThuQuanLyNguonVon,
      doanhThuQLDM_Detail,
      doanhThuTuVan_Detail,
      tuVan: Z,
      /** finsupport main trả thêm trường này (nhánh tcam tính nhưng không trả) */
      doanhThuChungChiTienGui,
    },
    dataByMonth,
  };
}
