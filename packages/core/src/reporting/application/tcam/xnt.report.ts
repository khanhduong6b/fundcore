import { Inject, Injectable } from '@nestjs/common';
import { FINSUPPORT_READ_PORT, type FinsupportReadPort } from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseDate, result } from '../report-kit';
import { P_DATE } from './common';

/** Q24b – Tổng hợp xuất nhập tồn đã lưu (Mongo). Reload từ Bravo / email: ngoài phạm vi lần này. */
@Injectable()
export class TcamXntReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.xnt',
    code: 'Q24',
    fund: 'TCAM-QLDM',
    title: 'Tổng hợp xuất nhập tồn (đã lưu)',
    description: 'Port getTcamPortfolioData (đọc): tcam_qlts_tong_hop_xuat_nhap_ton theo ngày.',
    legacyRoutes: ['GET /tcam/tonghopxuatnhapton'],
    params: [P_DATE],
    exports: ['xlsx'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    if ((await ctx.scope()).kind !== 'all') return result(this.definition, {}, [], { warnings: ['Chỉ admin'] });
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const rows = (await this.fs.listSavedXuatNhapTon(date.toDateInt())).map((r) => ({
      itemCode: String(r.ItemCode ?? r.itemCode ?? ''),
      itemName: String(r.ItemName ?? r.itemName ?? ''),
      closeInventory: String(r.CloseInventory ?? r.closeInventory ?? '0'),
      closeAmount: String(r.CloseAmount ?? r.closeAmount ?? '0'),
    }));
    return result(
      this.definition,
      { date: date.iso },
      [
        {
          key: 'xnt',
          title: `XNT ${date.iso}`,
          columns: [
            col('itemCode', 'Mã'),
            col('itemName', 'Tên'),
            col('closeInventory', 'Tồn KL', 'decimal', 0),
            col('closeAmount', 'Tồn GT', 'decimal', 0),
          ],
          rows,
        },
      ],
      { notes: ['reload-tonghopxuatnhapton / portfolioByMonth / sendPortfolioEmail: chưa port hoặc ngoài phạm vi'] },
    );
  }
}
