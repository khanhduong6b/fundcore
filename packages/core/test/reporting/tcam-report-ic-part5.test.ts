import { Decimal } from '@fundcore/kernel';
import { describe, expect, it } from 'vitest';
import { buildPortfolioByMonth } from '../../src/reporting/domain/shared/portfolio-by-month';
import {
  aumByMonth,
  bookVsFair,
  doanhThuKdCompare,
  navsMaxMonth,
  tcamVsVnindex,
  twrMonths,
} from '../../src/reporting/domain/tcam/report-ic-charts';
import {
  financialSpotlight,
  incomeMonthsForYear,
  kqkdSpotlight,
  spotlightMetrics,
  spotlightPct,
} from '../../src/reporting/domain/tcam/report-ic-spotlight';

const D = (v: number | string) => new Decimal(v);
const B = 1_000_000_000;

describe('C4 phần 5 – biểu đồ', () => {
  it('doanh thu KD so cùng kỳ: nhãn theo thứ tự tháng hiện tại', () => {
    const r = doanhThuKdCompare({ tuDoanh: D(3 * B), doanhThuQuanLyQuy: D(5 * B) }, { tuDoanh: D(B) });
    expect(r[0]).toMatchObject({ label: 'DT từ hoạt động QLQ' });
    expect(r[0]?.cur.toFixed()).toBe('5');
    expect(r[1]?.prev.toFixed()).toBe('1');
  });

  it('GTHL/GTSS bỏ tháng rỗng; vs VN-Index tháng đầu so T12 năm trước, mẫu 0 → 0', () => {
    const s = (c: number, m: number) => ({ totalCost: D(c), totalMarketValue: D(m) }) as never;
    const bf = bookVsFair([
      { month: 2, summary: s(2 * B, 3 * B) },
      { month: 1, summary: s(0, 0) },
    ]);
    expect(bf.map((x) => x.label)).toEqual(['T2']);
    const v = tcamVsVnindex(
      [1, 2],
      new Map([
        [1, { fair: D(110), vnindex: D(1100) }],
        [2, { fair: D(99), vnindex: D(0) }],
      ]),
      { fair: D(100), vnindex: D(0) },
    );
    expect(v[0]?.tcam.toFixed()).toBe('10');
    expect(v[0]?.vnindex.toFixed()).toBe('0');
    expect(v[1]?.tcam.toFixed()).toBe('-10');
    expect(twrMonths([20251231, 20260105, 20260131, 20260302], 2026)).toEqual([1, 3]);
  });

  it('AUM: TC/CN theo tiền tố mã KH, bỏ tháng tổng 0, tháng ≤ kỳ', () => {
    const nav = (c: string, v: number) => ({ clientId: c, customerCode: c, nav: String(v) }) as never;
    const r = aumByMonth(
      [
        { month: 2, data: [nav('tc1', 2 * B), nav('CN2', B), nav('XX', 9 * B)] },
        { month: 1, data: [nav('XX', B)] },
        { month: 3, data: [nav('TC1', B)] },
      ],
      2,
      2026,
    );
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ label: 'T2/2026' });
    expect(r[0]?.total.toFixed()).toBe('3');
    expect(navsMaxMonth(2026, '2026-12-03')).toBe(11);
    expect(navsMaxMonth(2025, '2026-12-03')).toBe(12);
  });

  it('giá CCQ TCAM (finsupport main): TCIF = giá vốn BQ, TCGF = UnitNAV, theo ngày bỏ tồn 0', () => {
    const inv = [
      { ItemCode: 'TCIF', CloseInventory: 100, UnitCost: 10.005, OriginalCloseAmount: 999 },
      { ItemCode: 'TCGF', CloseInventory: 10, UnitCost: 11, OriginalCloseAmount: 110 },
      { ItemCode: 'AAA', CloseInventory: 0, UnitCost: 5, OriginalCloseAmount: 0 },
    ];
    const prices = [{ ticker: 'TCGF', close: '50' }];
    const m = buildPortfolioByMonth(inv, prices as never, [], {
      codeKey: 'ItemCode',
      tcamEquity: { tcgfUnitNav: D(12), tcgfFallback: 'avgCost' },
    });
    const tcif = m.rows.find((r) => r.itemCode === 'TCIF');
    expect(tcif?.marketValue.toFixed()).toBe('1001'); // giá vốn BQ làm tròn 2 số 10.01 × 100
    const tcgf = m.rows.find((r) => r.itemCode === 'TCGF');
    expect(tcgf?.marketValue.toFixed()).toBe('120'); // 110 + (12 − 11) × 10
    expect(m.rows.map((r) => r.itemCode)).toEqual(['AAA', 'TCGF', 'TCIF']);
    const d = buildPortfolioByMonth(inv, prices as never, [], {
      codeKey: 'ItemCode',
      tcamEquity: { tcgfUnitNav: null, tcgfFallback: 'close', dropZero: true },
    });
    expect(d.rows.map((r) => r.itemCode)).toEqual(['TCGF', 'TCIF']);
    expect(d.rows[0]?.marketValue.toFixed()).toBe('500'); // 110 + (50 − 11) × 10
  });
});

describe('C4 phần 5 – tiêu điểm', () => {
  const month = (o: { dt?: Record<string, number>; cp?: Record<string, number>; thue?: number }) => ({
    month: 1,
    doanhThu: D(0),
    chiPhi: D(0),
    loiNhuanTT: D(0),
    thue: D(o.thue ?? 0),
    doanhThuDetail: Object.fromEntries(Object.entries(o.dt ?? {}).map(([k, v]) => [k, D(v)])),
    chiPhiDetail: Object.fromEntries(Object.entries(o.cp ?? {}).map(([k, v]) => [k, D(v)])),
  });

  it('metrics: doanh thu ưu tiên tổng hợp, chi phí cộng theo tháng', () => {
    const m = spotlightMetrics({
      chiPhiList: [],
      doanhThu: {
        doanhThuQuanLyQuy: D(10),
        laiCKKD: D(4),
        doanhThuQuanLyNguonVon: D(7),
        doanhThuChungChiTienGui: D(2),
      },
      dataByMonth: [
        month({
          dt: { doanhThuQLDM_Detail: 5, thuNhapKhac: 1 },
          cp: { cpPhaiThuKhoDoi: 3, LoKD: 1, chiPhiQuanLyDN: 2 },
        }),
        month({ cp: { chiPhiHoatDong: 0, chiPhiKhac_bangke: 4 }, thue: 1 }),
      ],
    });
    expect(m.doanhThuBanHang.toFixed()).toBe('15');
    expect(m.doanhThuTienGui.toFixed()).toBe('5');
    expect(m.doanhThuTaiChinh.toFixed()).toBe('11');
    expect(m.chiPhiHoatDong.toFixed()).toBe('3'); // ?? : 0 ở tháng 2 vẫn được giữ
    expect(m.loiNhuanThuanHdKd.toFixed()).toBe('20'); // 15 + 11 − 3 − 1 − 2
    expect(m.loiNhuanTruocThue.toFixed()).toBe('17');
    expect(m.loiNhuanSauThue.toFixed()).toBe('16');
  });

  it('pct + bảng KQKD + bảng BCTC', () => {
    expect(spotlightPct(D(0), D(0))?.toFixed()).toBe('0');
    expect(spotlightPct(D(1), D(0))).toBeNull();
    expect(spotlightPct(D(-1), D(-2))?.toFixed()).toBe('50');
    const zero = spotlightMetrics(null);
    const one = spotlightMetrics({ chiPhiList: [], doanhThu: { doanhThuKhac: D(2 * B) }, dataByMonth: [] });
    const k = kqkdSpotlight(one, zero, one, one);
    expect(k[0]).toMatchObject({ key: 'doanhThuBanHang' });
    expect(k[0]?.monthCurrent.toFixed()).toBe('2');
    expect(k[0]?.monthChange).toBeNull();
    expect(k[0]?.yearChange?.toFixed()).toBe('0');

    const bs = (year: number, item: string, v: number) => ({ year, ItemNo: item, CloseAmount: v });
    const rows = [
      bs(2023, '270', 80 * B),
      bs(2023, '400', 40 * B),
      bs(2024, '270', 100 * B),
      bs(2024, '400', 60 * B),
      bs(2026, '110', 5 * B),
      bs(2026, '300', 20 * B),
      bs(2026, '270', 120 * B),
      bs(2026, '400', 100 * B),
    ];
    const inc = new Map([
      [2026, spotlightMetrics({ chiPhiList: [], doanhThu: { doanhThuKhac: D(11 * B) }, dataByMonth: [] })],
    ]);
    const f = financialSpotlight([2024, 2025, 2026], rows, inc);
    const by = (l: string) => f.find((r) => r.label === l);
    expect(by('Tiền và tương đương tiền')?.currentYear?.toFixed()).toBe('5');
    expect(by('Tiền và tương đương tiền')?.change).toBeNull(); // năm trước thiếu → 0 → null
    expect(by('Tổng Tài sản')?.previousYear1).toBeNull();
    expect(by('Tổng Nợ/ Vốn chủ sở hữu')?.currentYear?.toFixed()).toBe('20');
    expect(by('Nợ ròng (*)/ Vốn chủ sở hữu')?.currentYear?.toFixed()).toBe('15');
    // ROAA 2026: năm trước 2025 thiếu → bình quân = giá trị năm nay
    expect(by('ROAA')?.currentYear?.toFixed()).toBe(new Decimal(11).div(120).times(100).toFixed());
    // ROAE 2024: (60 + 40)/2 = 50; không có KQKD năm 2024 → tử số 0
    expect(by('ROAE')?.previousYear2?.toFixed()).toBe('0');
    expect(by('Lợi nhuận sau thuế')?.currentYear?.toFixed()).toBe('11');
    expect(by('Lợi nhuận sau thuế')?.previousYear1).toBeNull();
    expect(by('GTSS/ Cổ phiếu (VND)')?.currentYear?.toFixed()).toBe('5000');
    expect(incomeMonthsForYear(2026, '2026-01-15')).toEqual([1]);
    expect(incomeMonthsForYear(2025, '2026-12-03')).toHaveLength(12);
  });
});
