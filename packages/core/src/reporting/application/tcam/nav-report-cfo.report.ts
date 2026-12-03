import { Injectable } from '@nestjs/common';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseDate, result } from '../report-kit';
import { TcamNavReportService } from '../tcam-nav-report.service';
import { P_DATE } from './common';

/** C3 – NAV report TCAM (getReportNAV): bản đã xác nhận, hoặc số đang tính cho người dùng tài chính */
@Injectable()
export class TcamNavReportCfoReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.nav-report-cfo',
    code: 'C3',
    fund: 'TCAM',
    title: 'TCAM – NAV report (CFO)',
    description:
      'Port getReportNAV/buildNAVReportData: cân đối TK TCAM + Pro.trade (giá vốn + lãi/lỗ chưa thực hiện) + nhập tay R17/R14; xác nhận lưu snapshot fundcore.',
    legacyRoutes: ['GET /cfo/tcam/nav-report'],
    params: [P_DATE],
    exports: ['xlsx'],
    sources: ['BRAVO', 'FINSUPPORT'],
  };
  constructor(private readonly nav: TcamNavReportService) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const v = await this.nav.get(date.toDateInt(), ctx.user);
    const warnings: string[] = [];
    if (!v.finVerified && !v.canConfirm) warnings.push('NAV report ngày này chưa được tài chính xác nhận');
    return result(
      this.definition,
      {
        date: date.iso,
        finVerified: String(v.finVerified),
        canConfirm: String(v.canConfirm),
        confirmedAt: v.confirmedAt ?? '',
      },
      [
        {
          key: 'nav',
          title: `NAV report ${date.iso}${v.finVerified ? ' (đã xác nhận)' : ''}`,
          columns: [
            col('key', 'Mã'),
            col('name', 'Chỉ tiêu'),
            col('value', 'Giá trị', 'decimal', 0),
            col('pct', '%', 'decimal', 2),
            col('level', 'Cấp'),
            col('editReason', 'Lý do nhập tay'),
          ],
          rows: v.lines.map((l) => ({
            key: l.key,
            name: l.name,
            value: l.value,
            pct: l.pct,
            level: String(l.level),
            editReason: l.editReason ?? '',
          })),
        },
      ],
      {
        notes: [
          'Nhập tay / xác nhận: POST /api/v1/tcam/nav-report/{setting,confirm} (role admin/accountant), lưu collection fundcore',
        ],
        warnings,
      },
    );
  }
}
