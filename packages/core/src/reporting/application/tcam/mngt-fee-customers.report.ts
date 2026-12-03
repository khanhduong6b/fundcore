import { Inject, Injectable } from '@nestjs/common';
import { FINSUPPORT_READ_PORT, type FinsupportReadPort } from '../../../integration';
import { legacyLocalDateInt } from '../../domain/legacy-date';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, isoOfInt, result } from '../report-kit';

/** Q22 – Danh sách KH gửi email phí quản lý (chỉ danh sách). Gửi email: ngoài phạm vi. */
@Injectable()
export class TcamMngtFeeCustomersReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.mngt-fee-customers',
    code: 'Q22',
    fund: 'TCAM-QLDM',
    title: 'Danh sách KH phí quản lý',
    description: 'Port getCustomerListForMngtFee: mã/tên + ngày bắt đầu HĐ mới nhất. Không gửi email.',
    legacyRoutes: ['GET /tcam/mngt-fee/customers'],
    params: [],
    exports: ['xlsx'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort) {}

  async run(_params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    if ((await ctx.scope()).kind !== 'all') return result(this.definition, {}, [], { warnings: ['Chỉ admin'] });
    const rows = (await this.fs.listCustomers()).map((c) => {
      const contracts = [...c.contracts].filter(
        (x): x is typeof x & { startingDate: NonNullable<typeof x.startingDate> } => x.startingDate != null,
      );
      contracts.sort(
        (a, b) => legacyLocalDateInt(b.startingDate, ctx.clock) - legacyLocalDateInt(a.startingDate, ctx.clock),
      );
      const start = contracts[0]?.startingDate
        ? isoOfInt(legacyLocalDateInt(contracts[0].startingDate, ctx.clock))
        : null;
      return {
        customerCode: c.customerCode,
        customerName: c.customerName,
        startDate: start ?? '',
      };
    });
    return result(
      this.definition,
      {},
      [
        {
          key: 'customers',
          title: 'KH phí quản lý',
          columns: [col('customerCode', 'Mã'), col('customerName', 'Tên'), col('startDate', 'HĐ mới nhất')],
          rows,
        },
      ],
      { notes: ['POST send-email phí QL: ngoài phạm vi'] },
    );
  }
}
