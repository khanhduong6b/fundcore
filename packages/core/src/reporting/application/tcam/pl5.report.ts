import { Injectable } from '@nestjs/common';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseDate, result } from '../report-kit';
import { P_CUSTOMER, P_DATE } from './common';

/**
 * Q17 PL5 – getDataReportNDTUyThac (~600 dòng, nhiều SP Bravo + Flex).
 * Giữ handler catalog để lộ diện ⛔; chưa implement đầy đủ.
 */
@Injectable()
export class TcamPl5Report implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.pl5',
    code: 'Q17',
    fund: 'TCAM-QLDM',
    title: 'TCAM – PL5 NĐT ủy thác (UBCK)',
    description: 'Blocked/partial: getDataReportNDTUyThac cần nhiều SP Bravo (chi tiết HĐ/NAV/phí) chưa allowlist đủ.',
    legacyRoutes: ['GET /tcam/report/pl5'],
    params: [P_DATE, P_CUSTOMER],
    exports: ['xlsx'],
    sources: ['BRAVO', 'FINSUPPORT', 'FLEX'],
  };
  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    return result(
      this.definition,
      { date: date.iso, customerCode: params.customerCode ?? '' },
      [
        {
          key: 'blocked',
          title: 'PL5 chưa port',
          columns: [col('note', 'Ghi chú')],
          rows: [
            {
              note: 'Q17 PL5 ⛔ – cần port tiếp các SP Bravo trong getDataReportNDTUyThac; PL7 đã có (tcam.pl7)',
            },
          ],
        },
      ],
      { warnings: ['PL5 blocked pending Bravo SP allowlist expansion'] },
    );
  }
}
