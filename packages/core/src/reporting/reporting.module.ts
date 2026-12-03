import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { IntegrationModule } from '../integration';
import { ReferenceModule } from '../reference';
import { DataCheckService } from './application/data-check.service';
import { PeriodCloseService } from './application/period-close.service';
import { REPORT_HANDLERS, type ReportHandler } from './application/report-handler';
import { ReportingFacade } from './application/reporting.facade';
import { TcamAllocationReport } from './application/tcam/allocation.report';
import { TcamBangKeTncnReport } from './application/tcam/bangke-tncn.report';
import { TcamBuySellReport } from './application/tcam/buy-sell.report';
import { TcamCustomerReport } from './application/tcam/customer-report.report';
import { TcamDataCheckUploadsReport } from './application/tcam/data-check.report';
import { TcamDinhKyReport } from './application/tcam/dinh-ky.report';
import { TcamFeesReport, TcamPresumedFeesReport, TcamQldmFeeReport } from './application/tcam/fees.reports';
import { TcamCbFactorsReport, TcamGroupPortfolioReport } from './application/tcam/group.reports';
import { TcamInvestmentSummaryReport } from './application/tcam/investment-summary.report';
import { TcamMngtFeeCustomersReport } from './application/tcam/mngt-fee-customers.report';
import { TcamCustomerOverviewReport, TcamNavByMonthReport } from './application/tcam/overview.reports';
import { TcamPcrtReport } from './application/tcam/pcrt.report';
import { TcamPeriodCloseStatusReport } from './application/tcam/period-close.report';
import { TcamPl7Report } from './application/tcam/pl7.report';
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
import { TcamXntReport } from './application/tcam/xnt.report';
import { TcamFeeService } from './application/tcam-fee.service';
import { TcgfNavDailyReport, TcgfXntCcqReport, TcgfXntReport } from './application/tcgf/xnt.report';
import { TcifNavDailyReport } from './application/tcif/nav-daily.report';
import { TcifProTradeService } from './application/tcif/pro-trade.service';
import { TcifProTradeReport, TcifXntReport } from './application/tcif/xnt.report';
import { WorkingDays } from './application/working-days';
import { DATA_CHECK_UPLOAD_MODEL, DataCheckUploadSchema } from './infra/schemas/data-check-upload.schema';
import { PERIOD_CLOSE_MODEL, PeriodCloseSchema } from './infra/schemas/period-close.schema';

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
  TcamPeriodCloseStatusReport,
  TcamDinhKyReport,
  TcamPl7Report,
  TcifNavDailyReport,
  TcifXntReport,
  TcifProTradeReport,
  TcamDataCheckUploadsReport,
  TcgfNavDailyReport,
  TcgfXntCcqReport,
  TcgfXntReport,
  TcamXntReport,
  TcamBuySellReport,
  TcamMngtFeeCustomersReport,
  TcamAllocationReport,
  TcamBangKeTncnReport,
  TcamCustomerOverviewReport,
  TcamNavByMonthReport,
];

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: PERIOD_CLOSE_MODEL, schema: PeriodCloseSchema },
      { name: DATA_CHECK_UPLOAD_MODEL, schema: DataCheckUploadSchema },
    ]),
    IntegrationModule,
    ReferenceModule,
  ],
  providers: [
    WorkingDays,
    TcamFeeService,
    PeriodCloseService,
    TcifProTradeService,
    DataCheckService,
    ...REPORT_HANDLER_CLASSES,
    {
      provide: REPORT_HANDLERS,
      inject: REPORT_HANDLER_CLASSES,
      useFactory: (...handlers: ReportHandler[]) => handlers,
    },
    ReportingFacade,
  ],
  exports: [PeriodCloseService, DataCheckService, ReportingFacade, TcamFeeService],
})
export class ReportingModule {}
