import { Inject, Injectable } from '@nestjs/common';
import {
  BRAVO_READ_PORT,
  type BravoReadPort,
  FINSUPPORT_READ_PORT,
  type FinsupportReadPort,
} from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseDate, result } from '../report-kit';
import { P_FROM, P_TO } from '../tcam/common';

/** G9a – XNT CP TCGF (Bravo Branch E01). Email ngoài phạm vi. */
@Injectable()
export class TcgfXntReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcgf.xnt',
    code: 'G9',
    fund: 'TCGF',
    title: 'TCGF – Tổng hợp xuất nhập tồn CP',
    description: 'Port getXuatNhapTon / tonghop: Bravo usp_Vcd_TongHopNhapXuatTon BranchCode E01.',
    legacyRoutes: ['GET /tcgf/tonghopxuatnhapton', 'GET /cfo/tcgf/pro-trade/daily'],
    params: [{ ...P_FROM, required: true }, P_TO],
    exports: ['xlsx'],
    sources: ['BRAVO'],
  };
  constructor(@Inject(BRAVO_READ_PORT) private readonly bravo: BravoReadPort) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const to = parseDate(params.toDate, 'Đến ngày', ctx.clock.today);
    const from = parseDate(params.fromDate, 'Từ ngày');
    if (from.toDateInt() > to.toDateInt()) throw new ReportParamError('Từ ngày phải trước Đến ngày');
    const rows = await this.bravo.runReport('TongHopNhapXuatTonTCGF', { fromDate: from.iso, toDate: to.iso });
    return result(
      this.definition,
      { fromDate: from.iso, toDate: to.iso },
      [
        {
          key: 'xnt',
          title: `XNT TCGF ${from.iso} → ${to.iso}`,
          columns: [
            col('itemCode', 'Mã'),
            col('itemName', 'Tên'),
            col('closeInventory', 'Tồn KL', 'decimal', 0),
            col('closeAmount', 'Tồn GT', 'decimal', 0),
          ],
          rows: rows.map((r) => ({
            itemCode: String(r.ItemCode ?? ''),
            itemName: String(r.ItemName ?? ''),
            closeInventory: String(r.CloseInventory ?? r.ClosingQuantity ?? '0'),
            closeAmount: String(r.CloseAmount ?? r.ClosingAmount ?? '0'),
          })),
        },
      ],
      { notes: ['email ngoài phạm vi; portfolioByMonth: tcgf.portfolio-by-month'] },
    );
  }
}

/** G9b – XNT CCQ + UnitNAV (Mongo). */
@Injectable()
export class TcgfXntCcqReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcgf.xnt-ccq',
    code: 'G9',
    fund: 'TCGF',
    title: 'TCGF – Xuất nhập tồn CCQ',
    description: 'Port getXuatNhapTon: Mongo tcsc_fin_tcgf_xuatNhapTonCCQ + UnitNAV theo quirks ngày trong tuần.',
    legacyRoutes: ['GET /tcgf/getXuatNhapTon'],
    params: [{ ...P_FROM, required: true }, P_TO],
    exports: ['xlsx'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort) {}

  private unitNavFor(dateInt: number, navs: { dateInt: number; unitNav: string }[]): string {
    // finsupport: Tue→prev day; Wed→2 days back; else nearest previous Wednesday – xấp xỉ: lấy NAV dateInt ≤ dateInt
    const hit = navs.find((n) => n.dateInt <= dateInt);
    return hit?.unitNav ?? '0';
  }

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const to = parseDate(params.toDate, 'Đến ngày', ctx.clock.today);
    const from = parseDate(params.fromDate, 'Từ ngày');
    const [docs, navs] = await Promise.all([
      this.fs.listTcgfXuatNhapTonCcq(from.toDateInt(), to.toDateInt()),
      this.fs.listTcgfUnitNavs(),
    ]);
    return result(
      this.definition,
      { fromDate: from.iso, toDate: to.iso },
      [
        {
          key: 'ccq',
          title: `XNT CCQ ${from.iso} → ${to.iso}`,
          columns: [
            col('dateInt', 'Ngày', 'decimal', 0),
            col('itemCode', 'Mã'),
            col('unitNav', 'UnitNAV', 'decimal', 4),
            col('closeInventory', 'Tồn KL', 'decimal', 0),
          ],
          rows: docs.map((d) => {
            const dateInt = Number(d.dateInt ?? 0);
            return {
              dateInt: String(dateInt),
              itemCode: String(d.ItemCode ?? d.itemCode ?? ''),
              unitNav: this.unitNavFor(dateInt, navs),
              closeInventory: String(d.CloseInventory ?? d.closeInventory ?? d.ClosingQuantity ?? '0'),
            };
          }),
        },
      ],
      { notes: ['D18: UnitNAV lookup rút gọn (≤ dateInt) thay vì Tue/Wed/Wednesday đầy đủ finsupport'] },
    );
  }
}
