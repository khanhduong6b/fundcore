import { Inject, Injectable } from '@nestjs/common';
import { FINSUPPORT_READ_PORT, type FinsupportReadPort } from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseDate, result } from '../report-kit';
import { P_DATE } from './common';

/** Q21 – Phân bổ kết quả GD theo ngày (đọc). Gửi email ngân hàng: ngoài phạm vi. */
@Injectable()
export class TcamAllocationReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.allocation',
    code: 'Q21',
    fund: 'TCAM-QLDM',
    title: 'Phân bổ kết quả giao dịch theo ngày',
    description: 'Port getAllocationsByDate: đọc tcam_qlts_allocation. Không gửi email / không ghi.',
    legacyRoutes: ['GET /tcam/allocation/getByDate'],
    params: [P_DATE],
    exports: ['xlsx'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    if ((await ctx.scope()).kind !== 'all')
      return result(this.definition, {}, [], { warnings: ['Chỉ admin xem phân bổ toàn công ty'] });
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const rows = (await this.fs.listAllocations(date.toDateInt())).map((a) => ({
      customerCode: a.customerCode,
      customerName: a.customerName ?? '',
      bankAccountNo: a.bankAccountNo ?? '',
      stockCode: a.stockCode,
      companyId: a.companyId ?? '',
      allocationType: a.allocationType,
      volume: a.volume,
      amount: a.amount,
    }));
    return result(
      this.definition,
      { date: date.iso },
      [
        {
          key: 'allocations',
          title: `Phân bổ ${date.iso}`,
          columns: [
            col('customerCode', 'Mã KH'),
            col('customerName', 'Tên'),
            col('bankAccountNo', 'STK'),
            col('stockCode', 'Mã CK'),
            col('companyId', 'CTCK'),
            col('allocationType', 'Loại'),
            col('volume', 'KL', 'decimal', 0),
            col('amount', 'Giá trị', 'decimal', 0),
          ],
          rows,
        },
      ],
      { notes: ['Email phân bổ ngân hàng: ngoài phạm vi'] },
    );
  }
}
