import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { IntegrationModule } from '../integration';
import { ReferenceModule } from '../reference';
import { DataCheckService } from './application/data-check.service';
import { PeriodCloseService } from './application/period-close.service';
import { REPORT_HANDLERS, type ReportHandler } from './application/report-handler';
import { ReportingFacade } from './application/reporting.facade';
import {
  TcamPortfolioByMonthReport,
  TcgfPortfolioByMonthReport,
  TcifPortfolioByMonthReport,
} from './application/shared/portfolio-by-month.report';
import { TcamAllocationReport } from './application/tcam/allocation.report';
import { TcamKqhdkdBalanceReport } from './application/tcam/balance-sheet-1125.report';
import { TcamBangKeTncnReport } from './application/tcam/bangke-tncn.report';
import { TcamBchdReport } from './application/tcam/bchd.report';
import { TcamBuySellReport } from './application/tcam/buy-sell.report';
import { TcamEkycEsignReport, TcamQtrrReport } from './application/tcam/cfo.reports';
import { TcamCustomerReport } from './application/tcam/customer-report.report';
import { TcamDataCheckUploadsReport } from './application/tcam/data-check.report';
import { TcamDinhKyReport } from './application/tcam/dinh-ky.report';
import { TcamFeesReport, TcamPresumedFeesReport, TcamQldmFeeReport } from './application/tcam/fees.reports';
import { TcamCbFactorsReport, TcamGroupPortfolioReport } from './application/tcam/group.reports';
import { TcamInvestmentSummaryReport } from './application/tcam/investment-summary.report';
import { TcamKqhdkdReport } from './application/tcam/kqhdkd.report';
import { TcamKsnbReport } from './application/tcam/ksnb.report';
import { TcamMngtFeeCustomersReport } from './application/tcam/mngt-fee-customers.report';
import { TcamNavReportCfoReport } from './application/tcam/nav-report-cfo.report';
import { TcamOpexReport } from './application/tcam/opex.report';
import { TcamCustomerOverviewReport, TcamNavByMonthReport } from './application/tcam/overview.reports';
import { TcamPcrtReport } from './application/tcam/pcrt.report';
import { TcamPeriodCloseStatusReport } from './application/tcam/period-close.report';
import { TcamPl5Report } from './application/tcam/pl5.report';
import { TcamPl7Report } from './application/tcam/pl7.report';
import {
  TcamCashflowReport,
  TcamCurrentCapitalReport,
  TcamDanhMucReport,
  TcamNavsReport,
  TcamTwrReport,
} from './application/tcam/portfolio.reports';
import { TcamProTradeReport } from './application/tcam/pro-trade.report';
import { TcamReportIcReport } from './application/tcam/report-ic.report';
import { TcamTradeSummaryReport } from './application/tcam/trade-summary.report';
import { TcamTotalTransValueReport } from './application/tcam/transvalue.report';
import { TcamXntReport } from './application/tcam/xnt.report';
import { TcamFeeService } from './application/tcam-fee.service';
import { TcamNavReportService } from './application/tcam-nav-report.service';
import { TcgfCommissionReport, TcgfLimitedIndicatorsReport } from './application/tcgf/commission.report';
import { TcgfKqhdkdReport, TcgfNavCcqReport, TcgfTradingResultReport } from './application/tcgf/extra.reports';
import { TcgfInvestorCcqReport } from './application/tcgf/investor-ccq.report';
import { TcgfMonthlyReport } from './application/tcgf/monthly.report';
import { TcgfNavDailyReport } from './application/tcgf/nav-daily.report';
import { TcgfProTradeReport } from './application/tcgf/pro-trade.report';
import { TcgfWeeklyReport } from './application/tcgf/weekly.report';
import { TcgfXntCcqReport, TcgfXntReport } from './application/tcgf/xnt.report';
import { TcgfNavManualService } from './application/tcgf-nav-manual.service';
import { TcifAssetScopeReport, TcifAssetStructureReport, TcifD27SeriesReport } from './application/tcif/asset.reports';
import { TcifKqhdkdReport, TcifRoaRoaeReport } from './application/tcif/extra.reports';
import { TcifInvestmentActivitiesReport } from './application/tcif/investment-activities.report';
import { TcifNavDailyReport } from './application/tcif/nav-daily.report';
import { TcifPerformanceLuyKeReport, TcifPerformanceReport } from './application/tcif/performance.report';
import { TcifProTradeService } from './application/tcif/pro-trade.service';
import { TcifReportIcReport } from './application/tcif/report-ic.report';
import { TcifIncomeStatementSpotlightReport, TcifSpotlightReport } from './application/tcif/spotlight.report';
import { TcifProTradeReport, TcifXntReport } from './application/tcif/xnt.report';
import { WorkingDays } from './application/working-days';
import { DATA_CHECK_UPLOAD_MODEL, DataCheckUploadSchema } from './infra/schemas/data-check-upload.schema';
import { PERIOD_CLOSE_MODEL, PeriodCloseSchema } from './infra/schemas/period-close.schema';
import { TCAM_CUSTODIAN_MODEL, TcamCustodianNameSchema } from './infra/schemas/tcam-custodian-name.schema';
import { TCAM_IC_SETTING_MODEL, TcamIcReportSettingSchema } from './infra/schemas/tcam-ic-report-setting.schema';
import {
  TCAM_NAV_REPORT_SETTING_MODEL,
  TCAM_NAV_REPORT_SNAPSHOT_MODEL,
  TcamNavReportSettingSchema,
  TcamNavReportSnapshotSchema,
} from './infra/schemas/tcam-nav-report.schema';
import { TCAM_OPEX_DEPT_MODEL, TcamOpexDeptSettingSchema } from './infra/schemas/tcam-opex-dept-setting.schema';
import { TCGF_CTV_DEFAULT_MODEL, TcgfCtvDefaultSettingSchema } from './infra/schemas/tcgf-ctv-default-setting.schema';
import { TCGF_NAV_MANUAL_MODEL, TcgfNavManualSchema } from './infra/schemas/tcgf-nav-manual.schema';
import {
  TCIF_PERF_BASELINE_MODEL,
  TcifPerformanceBaselineSchema,
} from './infra/schemas/tcif-performance-baseline.schema';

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
  TcamPl5Report,
  TcifNavDailyReport,
  TcifXntReport,
  TcifProTradeReport,
  TcifPortfolioByMonthReport,
  TcifKqhdkdReport,
  TcifInvestmentActivitiesReport,
  TcifAssetStructureReport,
  TcifAssetScopeReport,
  TcifD27SeriesReport,
  TcifPerformanceReport,
  TcifPerformanceLuyKeReport,
  TcifRoaRoaeReport,
  TcifSpotlightReport,
  TcifIncomeStatementSpotlightReport,
  TcifReportIcReport,
  TcamDataCheckUploadsReport,
  TcgfNavDailyReport,
  TcgfXntCcqReport,
  TcgfXntReport,
  TcgfInvestorCcqReport,
  TcgfProTradeReport,
  TcgfPortfolioByMonthReport,
  TcgfMonthlyReport,
  TcgfWeeklyReport,
  TcgfKqhdkdReport,
  TcgfNavCcqReport,
  TcgfTradingResultReport,
  TcgfCommissionReport,
  TcgfLimitedIndicatorsReport,
  TcamXntReport,
  TcamBuySellReport,
  TcamPortfolioByMonthReport,
  TcamMngtFeeCustomersReport,
  TcamAllocationReport,
  TcamBangKeTncnReport,
  TcamCustomerOverviewReport,
  TcamNavByMonthReport,
  TcamEkycEsignReport,
  TcamOpexReport,
  TcamNavReportCfoReport,
  TcamReportIcReport,
  TcamQtrrReport,
  TcamBchdReport,
  TcamKqhdkdBalanceReport,
  TcamKqhdkdReport,
  TcamKsnbReport,
];

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: PERIOD_CLOSE_MODEL, schema: PeriodCloseSchema },
      { name: DATA_CHECK_UPLOAD_MODEL, schema: DataCheckUploadSchema },
      { name: TCGF_NAV_MANUAL_MODEL, schema: TcgfNavManualSchema },
      { name: TCIF_PERF_BASELINE_MODEL, schema: TcifPerformanceBaselineSchema },
      { name: TCGF_CTV_DEFAULT_MODEL, schema: TcgfCtvDefaultSettingSchema },
      { name: TCAM_CUSTODIAN_MODEL, schema: TcamCustodianNameSchema },
      { name: TCAM_OPEX_DEPT_MODEL, schema: TcamOpexDeptSettingSchema },
      { name: TCAM_IC_SETTING_MODEL, schema: TcamIcReportSettingSchema },
      { name: TCAM_NAV_REPORT_SETTING_MODEL, schema: TcamNavReportSettingSchema },
      { name: TCAM_NAV_REPORT_SNAPSHOT_MODEL, schema: TcamNavReportSnapshotSchema },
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
    TcgfNavManualService,
    TcamNavReportService,
    ...REPORT_HANDLER_CLASSES,
    {
      provide: REPORT_HANDLERS,
      inject: REPORT_HANDLER_CLASSES,
      useFactory: (...handlers: ReportHandler[]) => handlers,
    },
    ReportingFacade,
  ],
  exports: [
    PeriodCloseService,
    DataCheckService,
    TcgfNavManualService,
    TcamNavReportService,
    ReportingFacade,
    TcamFeeService,
  ],
})
export class ReportingModule {}
