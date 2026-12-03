import { Decimal } from '@fundcore/kernel';
import { describe, expect, it } from 'vitest';
import { TcamReportIcReport } from '../../src/reporting/application/tcam/report-ic.report';
import { fundNavGrowth, tcgfTaiSanRongSeries, tcgfVsIndexMonthly } from '../../src/reporting/domain/tcam/report-ic';

describe('C4 BC KQKD gửi IC – phần quỹ', () => {
  it('NAV so với gốc (tỷ)', () => {
    const g = fundNavGrowth('55000000000', new Decimal(50));
    expect(g.nav.toFixed()).toBe('55');
    expect(g.growthPercent.toFixed()).toBe('10');
    expect(g.trend).toBe('tăng trưởng');
    expect(fundNavGrowth('45290000000', new Decimal('50.33')).trend).toBe('giảm');
  });
  it('chuỗi tài sản ròng TCGF: tháng thiếu = 0', () => {
    const s = tcgfTaiSanRongSeries(
      [
        { month: 2, TaiSanRongCuaQuy: 7 },
        { month: 9, TaiSanRongCuaQuy: 1 },
      ],
      2026,
      3,
    );
    expect(s.map((x) => x.taiSanRongCuaQuy.toFixed())).toEqual(['0', '7', '0']);
  });
  it('TCGF vs VN-Index: điểm cuối tháng, % so với tháng đầu', () => {
    const r = tcgfVsIndexMonthly(
      [
        { dateInt: 20260115, value: new Decimal(10) },
        { dateInt: 20260130, value: new Decimal(10) },
        { dateInt: 20260227, value: new Decimal(11) },
        { dateInt: 20260331, value: new Decimal(12) },
      ],
      [
        { dateInt: 20260130, value: new Decimal(1000) },
        { dateInt: 20260227, value: new Decimal(1100) },
      ],
    );
    expect(r.map((x) => x.dateInt)).toEqual([20260130, 20260227]);
    expect(r[1]?.tcgfPct.toFixed()).toBe('10');
    expect(r[1]?.vnindexPct.toFixed()).toBe('10');
  });
  it('handler ghép báo cáo có sẵn', async () => {
    const res = (tables: Record<string, Record<string, string>[]>) => ({
      run: async () => ({ tables: Object.entries(tables).map(([key, rows]) => ({ key, rows })), warnings: [] }),
    });
    const h = new TcamReportIcReport(
      {
        listTcgfTaiSanRong: async () => [{ month: 11, TaiSanRongCuaQuy: 60_400_000_000 }],
        listTwr: async () => [{ dateInt: 20261031 }, { dateInt: 20261130 }],
        findLatestNavDateInt: async () => 20261130,
        listNavReportsByDate: async () => [
          { clientId: 'A', customerCode: 'TC01', nav: '2000000000' },
          { clientId: 'B', customerCode: 'CN01', nav: '1000000000' },
        ],
      } as never,
      {
        findOne: () => ({
          lean: async () => ({
            originNavTCIF: '50',
            originNavTCGF: '50.33',
            keHoachLnttNam: '30',
            keHoachLnttQuy: '2.6',
            keHoachLnttThang: '1.17',
          }),
        }),
      } as never,
      res({ d27: [{ year: '2026', month: '11', d27: '60000000000' }] }) as never,
      res({ luyke: [{ year: '2026', month: '11', percentDM: '0.12', percentVNIndex: '0.05' }] }) as never,
      res({ navccq: [], index: [] }) as never,
      { compute: async () => ({ chiPhiList: [], doanhThu: {}, dataByMonth: [] }) } as never,
      {
        compute: async () => ({ dataTaiSan: [], dataNguonVon: [], dataAssetScope: [], dataFinancialSpotlight: [] }),
      } as never,
      {
        compute: async (_y: number, m: number) => ({
          dateEnd: { iso: 'x' },
          built: {
            rows: [],
            summary: { totalCost: new Decimal(m * 1e9), totalMarketValue: new Decimal(m * 1.1e9) },
          },
        }),
        vnindexClose: async () => new Decimal(1200),
        computeDaily: async () => ({
          rows: [{ itemCode: 'AAA', marketValue: new Decimal(3e9) }],
          summary: {},
        }),
      } as never,
    );
    const r = await h.run({ month: '11', year: '2026' }, { clock: { today: { iso: '2026-12-03' } } } as never);
    const nav = r.tables.find((t) => t.key === 'navFunds')?.rows ?? [];
    expect(nav[0]).toMatchObject({ fund: 'TCIF', nav: '60', growthPercent: '20' });
    expect(nav[1]).toMatchObject({ fund: 'TCGF', nav: '60.4', trend: 'tăng trưởng' });
    expect(r.tables.find((t) => t.key === 'tcifPerformance')?.rows[0]).toMatchObject({
      label: 'T11 2026',
      percentDM: '12',
    });
    expect(r.tables.find((t) => t.key === 'info')?.rows.find((x) => x.key === 'lastDateOfPreMonthStr')?.value).toBe(
      '31/10/2026',
    );
    expect(r.tables.find((t) => t.key === 'info')?.rows.find((x) => x.key === 'nearestQuarterText')?.value).toBe('III');
    expect(r.tables.find((t) => t.key === 'roaeRoaa')?.rows).toHaveLength(4);
    expect(r.tables.map((t) => t.key)).toEqual(expect.arrayContaining(['quyMoTsVcsh', 'coCauTaiSan', 'coCauNguonVon']));
    const t = (k: string) => r.tables.find((x) => x.key === k)?.rows ?? [];
    expect(t('aum')[10]).toMatchObject({ label: 'T11/2026', tc: '2', cn: '1', total: '3' });
    expect(t('danhMucCk')).toEqual([{ symbol: 'AAA', marketValue: '3000000000' }]);
    expect(t('gthlGtss')).toHaveLength(11);
    // T10 so với T9: 11/9.9 − 1; T11: 12.1/11 − 1 ; VN-Index không đổi
    expect(t('danhMucVsVnindex').map((x) => x.label)).toEqual(['T10', 'T11']);
    expect(t('danhMucVsVnindex')[1]).toMatchObject({ tcam: '10', vnindex: '0' });
    expect(t('tieuDiemKqkd')).toHaveLength(23);
    expect(t('tieuDiemBctc')).toHaveLength(20);
    expect(r.warnings.some((w) => w.includes('aumExcludeClientIds'))).toBe(true);
  });
});
