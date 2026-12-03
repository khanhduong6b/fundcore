// Public facade của module reporting

export { DataCheckService, type DataCheckUploadRecord } from './application/data-check.service';
export { type PeriodCloseRecord, PeriodCloseService } from './application/period-close.service';
export type { ExportedFile, ReportContext, ReportHandler } from './application/report-handler';
export { ReportingFacade, type RunOptions } from './application/reporting.facade';
export { type FeeRun, type QldmFeeRun, TcamFeeService } from './application/tcam-fee.service';
export {
  isNavReportFinUser,
  NAV_REPORT_FIN_ROLES,
  TcamNavReportService,
} from './application/tcam-nav-report.service';
export { type TcgfNavManualRecord, TcgfNavManualService } from './application/tcgf-nav-manual.service';
export { ALL_CUSTOMERS, type CustomerScope, scopeOf } from './domain/customer-scope';
export { formatCell, formatDecimalVi, isNumericColumn } from './domain/format';
export { countDaysV2, type LegacyClock, legacyLocalDateInt, legacyUtcDateInt, localDate } from './domain/legacy-date';
export {
  type CellValue,
  type ColumnType,
  type ExportFormat,
  type ReportColumn,
  type ReportDefinition,
  ReportNotFoundError,
  type ReportParam,
  ReportParamError,
  type ReportParams,
  type ReportResult,
  type ReportRow,
  type ReportTable,
} from './domain/report-model';
export { computeFees, type FeeLineInput, type FeeRates, type FeeSummary } from './domain/tcam/fee-calculator';
export { renderResultHtml } from './infra/export/html.renderer';
export { PdfUnavailableError } from './infra/export/pdf.exporter';
export { exportResultXlsx } from './infra/export/xlsx.exporter';
export { ReportingModule } from './reporting.module';
