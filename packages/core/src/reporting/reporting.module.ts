import { Module } from '@nestjs/common';
import { IntegrationModule } from '../integration';
import { ReferenceModule } from '../reference';
import { REPORT_HANDLERS, type ReportHandler } from './application/report-handler';
import { ReportingFacade } from './application/reporting.facade';
import { TcamCustomerReport } from './application/tcam/customer-report.report';
import { TcamFeesReport, TcamPresumedFeesReport, TcamQldmFeeReport } from './application/tcam/fees.reports';
import { TcamCbFactorsReport, TcamGroupPortfolioReport } from './application/tcam/group.reports';
import { TcamInvestmentSummaryReport } from './application/tcam/investment-summary.report';
import { TcamCustomerOverviewReport, TcamNavByMonthReport } from './application/tcam/overview.reports';
import { TcamPcrtReport } from './application/tcam/pcrt.report';
import {
  TcamCashflowReport,
  TcamCurrentCapitalReport,
  TcamDanhMucReport,
  TcamNavsReport,
  TcamTwrReport,
} from './application/tcam/portfolio.reports';
import { TcamProTradeReport } from './application/tcam/pro-trade.report';
import { TcamTradeSummaryReport } from './application/tcam/trade-summary.report';
import { TcamTotalTransValueReport } from './application/tcam/transvalue.report';
import { TcamFeeService } from './application/tcam-fee.service';
import { WorkingDays } from './application/working-days';

/** Danh sách handler báo cáo; thêm báo cáo mới = thêm class vào đây */
export const REPORT_HANDLER_CLASSES = [
  TcamDanhMucReport,
  TcamFeesReport,
  TcamPresumedFeesReport,
  TcamQldmFeeReport,
  TcamNavsReport,
  TcamTwrReport,
  TcamCurrentCapitalReport,
  TcamCashflowReport,
  TcamTotalTransValueReport,
  TcamPcrtReport,
  TcamProTradeReport,
  TcamCustomerReport,
  TcamGroupPortfolioReport,
  TcamCbFactorsReport,
  TcamInvestmentSummaryReport,
  TcamTradeSummaryReport,
  TcamCustomerOverviewReport,
  TcamNavByMonthReport,
];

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
