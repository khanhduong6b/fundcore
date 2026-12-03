import { Inject, Injectable } from '@nestjs/common';
import { BRAVO_READ_PORT, type BravoReadPort } from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseDate, result } from '../report-kit';
import { P_FROM, P_TO } from './common';

/** Q24a – Mua/bán CK (TongHopNhapXuatTon TCAM). Cache Redis finsupport không port. */
@Injectable()
export class TcamBuySellReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.buy-sell',
    code: 'Q24',
    fund: 'TCAM-QLDM',
    title: 'Tổng hợp mua/bán chứng khoán',
    description: 'Port getTcamBuySell: Bravo usp_Vcd_TongHopNhapXuatTon (không cache Redis).',
    legacyRoutes: ['GET /tcam/buySell'],
    params: [{ ...P_FROM, required: true }, P_TO],
    exports: ['xlsx'],
    sources: ['BRAVO'],
  };
  constructor(@Inject(BRAVO_READ_PORT) private readonly bravo: BravoReadPort) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    if ((await ctx.scope()).kind !== 'all') return result(this.definition, {}, [], { warnings: ['Chỉ admin'] });
    const to = parseDate(params.toDate, 'Đến ngày', ctx.clock.today);
    const from = parseDate(params.fromDate, 'Từ ngày');
    if (from.toDateInt() > to.toDateInt()) throw new ReportParamError('Từ ngày phải trước Đến ngày');
    const rows = (await this.bravo.runReport('TongHopNhapXuatTon', { fromDate: from.iso, toDate: to.iso })).map(
      (r) => ({
        itemCode: String(r.ItemCode ?? ''),
        receiptQuantity: String(r.ReceiptQuantity ?? '0'),
        deliveryQuantity: String(r.DeliveryQuantity ?? '0'),
        receiptAmount: String(r.ReceiptAmount ?? '0'),
        deliveryAmount: String(r.DeliveryAmount ?? '0'),
      }),
    );
    return result(this.definition, { fromDate: from.iso, toDate: to.iso }, [
      {
        key: 'buySell',
        title: `Mua/bán ${from.iso} → ${to.iso}`,
        columns: [
          col('itemCode', 'Mã CK'),
          col('receiptQuantity', 'KL mua', 'decimal', 0),
          col('deliveryQuantity', 'KL bán', 'decimal', 0),
          col('receiptAmount', 'GT mua', 'decimal', 0),
          col('deliveryAmount', 'GT bán', 'decimal', 0),
        ],
        rows,
      },
    ]);
  }
}
