import { Decimal } from '@fundcore/kernel';
import { describe, expect, it } from 'vitest';
import { parseMonths, TcamKqhdkdReport } from '../../src/reporting/application/tcam/kqhdkd.report';
import { computeTcamKqhdkd } from '../../src/reporting/domain/tcam/kqhdkd';
import {
  coCauChiPhi,
  expenseBreakdown,
  kqhdkdTable,
  revenueBreakdown,
} from '../../src/reporting/domain/tcam/report-ic-kqhdkd';

const bk = (DebitAccount: string, CreditAccount: string, Amount: number) => ({ DebitAccount, CreditAccount, Amount });
const B = 1e9;

describe('C7 KQHĐKD TCAM (getDataKqHdKd)', () => {
  const chiPhi = [
    { ExpenseCatgCode: 'CP101', ExpenseCatgName: 'Lương', Amount: 1 * B, month: 1, year: 2026 },
    { ExpenseCatgCode: 'CP101', ExpenseCatgName: 'Lương', Amount: 1 * B, month: 2, year: 2026 },
    { ExpenseCatgCode: 'CP503', ExpenseCatgName: 'Thuê VP', Amount: 0.5 * B, month: 2, year: 2026 },
    { ExpenseCatgCode: 'XX', ExpenseCatgName: 'không tính', Amount: 9 * B, month: 2, year: 2026 },
  ];
  const bangKe = new Map([
    [1, [bk('5111', '911', 3 * B), bk('5151', '911', 1 * B), bk('911', '6351', 0.2 * B), bk('911', '8211', 0.1 * B)]],
    [
      2,
      [
        bk('5112', '911', 2 * B),
        bk('5114', '911', 1 * B),
        bk('51541', '911', 1 * B),
        bk('911', '5155', 0.25 * B),
        bk('911', '6352', 0.3 * B),
      ],
    ],
  ]);
  const d = computeTcamKqhdkd(2026, [1, 2], chiPhi, bangKe);

  it('doanh thu / chi phí / LNTT theo tháng', () => {
    const [t1, t2] = d.dataByMonth;
    // T1: QLQ 3 + lãi CK 1 = 4; CP: lương 1 + lỗ KD (Nợ 911/Có 6351) 0.2
    expect(t1?.doanhThu.div(B).toFixed()).toBe('4');
    expect(t1?.chiPhi.div(B).toFixed()).toBe('1.2');
    expect(t1?.thue.div(B).toFixed()).toBe('0.1');
    // T2: QLDM 3 + nguồn vốn (1 − 0.25) = 3.75; CP: 1 + 0.5 + đánh giá chênh lệch 0.3 (mã XX không tính)
    expect(t2?.doanhThu.div(B).toFixed()).toBe('3.75');
    expect(t2?.chiPhi.div(B).toFixed()).toBe('1.8');
    expect(t2?.loiNhuanTT.div(B).toFixed()).toBe('1.95');
    expect(t2?.doanhThuDetail.doanhThuQuanLyDanhMuc?.div(B).toFixed()).toBe('2');
    expect(t2?.chiPhiDetail.cpThueVPP?.div(B).toFixed()).toBe('0.5');
  });
  it('tổng doanh thu + chiPhiList gồm 6352-911', () => {
    expect(d.doanhThu.doanhThuQuanLyDanhMuc?.div(B).toFixed()).toBe('3');
    expect(d.doanhThu.tuDoanh?.div(B).toFixed()).toBe('1');
    // finsupport main: doanhThuChungChiTienGui = Σ(Nợ 5155/Có 911) − Σ(Nợ 911/Có 5155)
    expect(d.doanhThu.doanhThuChungChiTienGui?.div(B).toFixed()).toBe('-0.25');
    const cp = Object.fromEntries(d.chiPhiList.map((x) => [x.ExpenseCatgCode, x.Amount.div(B).toFixed()]));
    expect(cp).toEqual({ CP101: '2', CP503: '0.5', XX: '9', '6351-911': '0.2', '6352-911': '0.3' });
  });
  it('C4 tab: bảng tháng + KPI so với kế hoạch', () => {
    const keHoach = { lnttNam: new Decimal(30), lnttQuy: new Decimal('2.6'), lnttThang: new Decimal('1.17') };
    const t = kqhdkdTable(d.dataByMonth, keHoach);
    expect(t.rows.map((r) => r.luyKeNam.div(B).toFixed())).toEqual(['2.8', '4.75']);
    expect(t.rows[1]?.luyKeQuy.div(B).toFixed()).toBe('4.75');
    expect(t.rows[0]?.pctKeHoach.toFixed(4)).toBe('9.3333');
    expect(t.kpi.lnttThang.toFixed()).toBe('1.95');
    expect(t.kpi.lnttThangVariance.toFixed()).toBe('0.78');
    expect(t.kpi.lnttQuyVariancePct.toFixed(2)).toBe('82.69');
    expect(t.total.pctKeHoach.toFixed(4)).toBe('15.8333');
    expect(kqhdkdTable([], keHoach).kpi.lnttNam.toFixed()).toBe('0');
  });
  it('C4 tab: cơ cấu doanh thu / chi phí / chi phí theo tháng', () => {
    expect(revenueBreakdown(d.doanhThu).map((x) => [x.label, x.value.toFixed()])[0]).toEqual([
      'DT từ hoạt động QLQ',
      '3',
    ]);
    const e = expenseBreakdown(d.chiPhiList);
    expect(e.map((x) => x.label)).toEqual([
      'CP lương CBNV',
      'CP thuê văn phòng',
      'CP đánh giá chênh lệch tài sản tài chính',
      'Lỗ Kinh doanh',
    ]);
    const cc = coCauChiPhi(d.dataByMonth);
    expect(cc[1]?.values.DanhGiaChenhLech?.toFixed()).toBe('0.3');
    expect(cc[1]?.total.toFixed()).toBe('1.8');
  });
  it('handler: gọi Bravo theo từng tháng với ngày đầu/cuối tháng', async () => {
    const calls: unknown[] = [];
    const h = new TcamKqhdkdReport(
      {
        runReport: async (n: string, p: unknown) => {
          calls.push([n, p]);
          return [];
        },
      } as never,
      { listTcamChiPhi: async () => [] } as never,
    );
    const r = await h.run({ months: '2,1,x,13', year: '2024' }, {} as never);
    expect(calls).toEqual([
      ['TransactionListingAll', { fromDate: '2024-02-01', toDate: '2024-02-29' }],
      ['TransactionListingAll', { fromDate: '2024-01-01', toDate: '2024-01-31' }],
    ]);
    expect(r.tables.find((t) => t.key === 'dataByMonth')?.rows).toHaveLength(2);
    expect(parseMonths('1, 1,3')).toEqual([1, 3]);
  });
});
