import { Decimal } from '@fundcore/kernel';
import { describe, expect, it } from 'vitest';
import { TcamNavReportService } from '../../src/reporting/application/tcam-nav-report.service';
import { buildNavReport, resolveNavManual } from '../../src/reporting/domain/tcam/nav-report';

const bal = [
  { Account: '11216', DebitBal2: 100 },
  { Account: '11211', DebitBal2: 50 },
  { Account: '11214', DebitBal2: 25 },
  { Account: '1281', DebitBal2: 200 },
  { Account: '1311', DebitBal2: 75 },
  { Account: '1324', DebitBal2: 9 },
  { Account: '3351', CreditBal2: 4 },
  { Account: '1283', DebitBal2: 10 },
];

describe('C3 NAV report', () => {
  it('nhập tay (finsupport main): bản mới nhất ≤ ngày; phiTuVan trống → 0, không lấy TK 1324', () => {
    const list = [
      { dateInt: 20261101, phaiThuPhaiTraKhac: '5', phiTuVan: null, reasonR17: 'a', reasonR14: '' },
      { dateInt: 20261120, phaiThuPhaiTraKhac: '7', phiTuVan: '3', reasonR17: 'b', reasonR14: 'c' },
      { dateInt: 20261201, phaiThuPhaiTraKhac: '99', phiTuVan: '99', reasonR17: 'z', reasonR14: 'z' },
    ];
    const m = resolveNavManual(list, 20261125);
    expect(m.manualR17.toFixed()).toBe('7');
    expect(m.manualR14?.toFixed()).toBe('3');
    expect(resolveNavManual(list, 20261110).manualR14?.toFixed()).toBe('0');
    expect(resolveNavManual([], 20261110).manualR17.toFixed()).toBe('0');
  });
  it('dòng + tổng + % làm tròn 2 số', () => {
    const lines = buildNavReport(
      bal,
      { closeAmount: new Decimal(500), unrealized: new Decimal(-50) },
      { manualR17: new Decimal(1), manualR14: null, reasonR17: 'lý do', reasonR14: '' },
    );
    const v = (k: string) => lines.find((l) => l.key === k);
    expect(v('R2')?.value.toFixed()).toBe('375');
    expect(v('R9')?.value.toFixed()).toBe('450');
    expect(v('R10')?.value.toFixed()).toBe('5');
    expect(v('R1')?.value.toFixed()).toBe('916');
    expect(v('R2')?.pct.toFixed()).toBe('40.94');
    expect(v('R17')?.pct.toFixed()).toBe('0.11');
    expect(v('R1')?.pct.toFixed()).toBe('100');
    expect(v('R10')?.pct.toFixed()).toBe('0');
    expect(v('R17')?.editReason).toBe('lý do');
  });
  it('quyền: role khác chỉ thấy bản đã xác nhận; tài chính tính trực tiếp và xác nhận', async () => {
    let snap: unknown = null;
    const model = (getter: () => unknown) => ({
      findOne: () => ({ lean: async () => getter(), sort: () => ({ lean: async () => null }) }),
      find: () => ({ lean: async () => [] }),
      updateOne: async (_q: unknown, u: { $set: unknown }) => {
        snap = u.$set;
      },
    });
    const svc = new TcamNavReportService(
      {
        runReport: async (name: string) => {
          expect(name).toBe('CanDoiTaiKhoanTCAMLevel9');
          return bal;
        },
      } as never,
      { compute: async () => ({ totals: { closeAmount: new Decimal(0), unrealized: new Decimal(0) } }) } as never,
      model(() => null) as never,
      model(() => snap) as never,
    );
    const viewer = { id: 'v', email: 'v@x', roles: ['viewer'], funds: ['*'] } as never;
    const fin = { id: 'f', email: 'f@x', roles: ['accountant'], funds: ['*'] } as never;
    expect(await svc.get(20261130, viewer)).toMatchObject({ lines: [], finVerified: false, canConfirm: false });
    const live = await svc.get(20261130, fin);
    expect(live.canConfirm).toBe(true);
    expect(live.lines.find((l) => l.key === 'R1')?.value).toBe('456'); // R14 = 0 (main), không cộng TK 1324 = 9
    await svc.confirm(20261130, 'f@x');
    const after = await svc.get(20261130, viewer);
    expect(after.finVerified).toBe(true);
    expect(after.canConfirm).toBe(false);
    expect(after.lines).toHaveLength(17);
  });
});
