import { Injectable } from '@nestjs/common';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import { PeriodCloseService } from '../period-close.service';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, result } from '../report-kit';

/** Q20 – Trạng thái chốt sổ (getChotSoStatus). Ghi chốt sổ qua POST /api/v1/period-close (Mongo fundcore). */
@Injectable()
export class TcamPeriodCloseStatusReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.period-close-status',
    code: 'Q20',
    fund: 'TCAM-QLDM',
    title: 'Trạng thái chốt sổ kỳ báo cáo',
    description:
      'Port getChotSoStatus: đọc bản ghi chốt sổ trên Mongo fundcore (period_closes). Không đọc/ghi finsupport.',
    legacyRoutes: ['GET /tcam/report/chotSo/status'],
    params: [
      { key: 'tabName', label: 'Tab (meeting|dinh-ky|…)', type: 'text', required: true },
      { key: 'periodKey', label: 'Kỳ (vd 2026-09 hoặc 30/09/2026)', type: 'text', required: true },
    ],
    exports: ['xlsx'],
    sources: [],
  };
  constructor(private readonly closes: PeriodCloseService) {}

  async run(params: ReportParams, _ctx: ReportContext): Promise<ReportResult> {
    const tabName = (params.tabName ?? '').trim();
    const periodKey = (params.periodKey ?? '').trim();
    if (!tabName || !periodKey) throw new ReportParamError('Thiếu tabName hoặc periodKey');
    const rec = await this.closes.status(tabName, periodKey);
    return result(
      this.definition,
      { tabName, periodKey },
      [
        {
          key: 'status',
          title: `${tabName} / ${periodKey}`,
          columns: [col('field', 'Trường'), col('value', 'Giá trị')],
          rows: rec
            ? [
                { field: 'isCheckedByFin', value: String(rec.isCheckedByFin) },
                { field: 'checkedAt', value: rec.checkedAt },
                { field: 'checkedByEmail', value: rec.checkedByEmail },
                { field: 'checkedByName', value: rec.checkedByName },
              ]
            : [{ field: 'status', value: 'chưa chốt' }],
        },
      ],
      { notes: ['Bản ghi lưu trên fundcore.period_closes – không ghi finsupport'] },
    );
  }
}
