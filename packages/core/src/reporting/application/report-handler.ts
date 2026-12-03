import type { AuthUser } from '../../platform';
import type { CustomerScope } from '../domain/customer-scope';
import type { LegacyClock } from '../domain/legacy-date';
import type { ReportDefinition, ReportParams, ReportResult } from '../domain/report-model';

export interface ReportContext {
  readonly user: AuthUser | null;
  readonly clock: LegacyClock;
  /** phạm vi khách hàng (GroupAccess); lười vì chỉ báo cáo TCAM-QLDM cần */
  scope(): Promise<CustomerScope>;
}

/** File xuất đặc thù (theo template finsupport). Không khai báo => dùng exporter chung. */
export interface ExportedFile {
  readonly filename: string;
  readonly contentType: string;
  readonly body: Buffer;
}

export interface ReportHandler {
  readonly definition: ReportDefinition;
  run(params: ReportParams, ctx: ReportContext): Promise<ReportResult>;
  /** Excel theo template riêng (vd 'template_QLDM_THỐNG KÊ GIAO DỊCH.xlsx') */
  exportXlsx?(result: ReportResult, ctx: ReportContext): Promise<ExportedFile>;
  /** PDF theo template riêng (vd báo cáo khách hàng có biểu đồ) */
  exportPdf?(result: ReportResult, ctx: ReportContext, opts: { browserPath?: string }): Promise<ExportedFile>;
  /** Word theo template riêng (docxtemplater) – bắt buộc khi definition.exports có 'docx' */
  exportDocx?(result: ReportResult, ctx: ReportContext, opts: { browserPath?: string }): Promise<ExportedFile>;
}

export const REPORT_HANDLERS = Symbol('REPORT_HANDLERS');
