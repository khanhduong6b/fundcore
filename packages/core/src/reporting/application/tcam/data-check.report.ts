import { Injectable } from '@nestjs/common';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import { DataCheckService } from '../data-check.service';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, optionalText, result } from '../report-kit';

/** Q23 – Danh sách upload data-check trên fundcore (đọc). API ghi/confirm riêng. */
@Injectable()
export class TcamDataCheckUploadsReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.data-check-uploads',
    code: 'Q23',
    fund: 'TCAM-QLDM',
    title: 'Data check – danh sách upload (fundcore)',
    description:
      'Thay data-check finsupport: metadata lưu Mongo fundcore `data_check_uploads`. Không đọc/ghi finsupport.',
    legacyRoutes: ['GET /tcam/data-check/protrade/upload', 'GET /tcam/data-check/confirm-status'],
    params: [{ key: 'kind', label: 'Loại (protrade|cash|nav|trống=tất cả)', type: 'text' }],
    exports: ['xlsx'],
    sources: [],
  };
  constructor(private readonly checks: DataCheckService) {}

  async run(params: ReportParams, _ctx: ReportContext): Promise<ReportResult> {
    const kind = optionalText(params, 'kind');
    const rows = await this.checks.list(kind);
    return result(
      this.definition,
      { kind: kind ?? '' },
      [
        {
          key: 'uploads',
          title: 'Uploads',
          columns: [
            col('id', 'Id'),
            col('kind', 'Loại'),
            col('sourceType', 'Nguồn'),
            col('originalName', 'Tên file'),
            col('confirmed', 'Đã chốt'),
            col('runDateInt', 'Ngày chạy'),
            col('createdAt', 'Tạo lúc'),
            col('createdByEmail', 'Người tạo'),
          ],
          rows: rows.map((r) => ({
            id: r.id,
            kind: r.kind,
            sourceType: r.sourceType,
            originalName: r.originalName,
            confirmed: String(r.confirmed),
            runDateInt: r.runDateInt == null ? '' : String(r.runDateInt),
            createdAt: r.createdAt,
            createdByEmail: r.createdByEmail,
          })),
        },
      ],
      { notes: ['File bytes / đối chiếu Bravo-Flex report: bước sau; confirm qua DataCheckService'] },
    );
  }
}
