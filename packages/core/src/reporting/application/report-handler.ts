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
}

export const REPORT_HANDLERS = Symbol('REPORT_HANDLERS');
