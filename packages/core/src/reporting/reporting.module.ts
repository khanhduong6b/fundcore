import { Module } from '@nestjs/common';
import { IntegrationModule } from '../integration';
import { ReferenceModule } from '../reference';
import { REPORT_HANDLERS, type ReportHandler } from './application/report-handler';
import { ReportingFacade } from './application/reporting.facade';
import { TcamFeesReport, TcamPresumedFeesReport, TcamQldmFeeReport } from './application/tcam/fees.reports';
import { TcamFeeService } from './application/tcam-fee.service';
import { WorkingDays } from './application/working-days';

/** Danh sách handler báo cáo; thêm báo cáo mới = thêm class vào đây */
export const REPORT_HANDLER_CLASSES = [TcamFeesReport, TcamPresumedFeesReport, TcamQldmFeeReport];

@Module({
  imports: [IntegrationModule, ReferenceModule],
  providers: [
    WorkingDays,
    TcamFeeService,
    ...REPORT_HANDLER_CLASSES,
    {
      provide: REPORT_HANDLERS,
      inject: REPORT_HANDLER_CLASSES,
      useFactory: (...handlers: ReportHandler[]) => handlers,
    },
    ReportingFacade,
  ],
  exports: [ReportingFacade, TcamFeeService],
})
export class ReportingModule {}
