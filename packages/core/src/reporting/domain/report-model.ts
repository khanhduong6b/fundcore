import type { DecimalString, FundCode } from '@fundcore/contracts';

/** Kiểu cột quyết định cách hiển thị (Pug) và định dạng ô (Excel/PDF). */
export type ColumnType = 'text' | 'money' | 'decimal' | 'percent' | 'ratio' | 'int' | 'date';

export interface ReportColumn {
  readonly key: string;
  readonly label: string;
  readonly type: ColumnType;
  /** số lẻ khi hiển thị (decimal/percent) */
  readonly scale?: number;
}

/** Giá trị ô: tiền/số là DecimalString (không bao giờ là JS number), int cho bộ đếm, ISO cho ngày */
export type CellValue = DecimalString | string | number | null;
export type ReportRow = Readonly<Record<string, CellValue>>;

export interface ReportTable {
  readonly key: string;
  readonly title?: string;
  readonly columns: readonly ReportColumn[];
  readonly rows: readonly ReportRow[];
  readonly totals?: ReportRow;
}

export type ParamType = 'date' | 'text' | 'int' | 'select';

export interface ReportParam {
  readonly key: string;
  readonly label: string;
  readonly type: ParamType;
  readonly required?: boolean;
  /** 'today' | 'startOfYear' | giá trị cố định */
  readonly default?: string;
  readonly options?: readonly { value: string; label: string }[];
}

export type ExportFormat = 'xlsx' | 'pdf' | 'docx';
export type SourceSystem = 'FINSUPPORT' | 'BRAVO' | 'MISA' | 'FLEX';

export interface ReportDefinition {
  /** id ổn định dùng trong URL, vd 'tcam.fees' */
  readonly id: string;
  /** mã trong docs/reports-inventory.md, vd 'Q2' */
  readonly code: string;
  readonly fund: FundCode;
  readonly title: string;
  readonly description: string;
  readonly legacyRoutes: readonly string[];
  readonly params: readonly ReportParam[];
  readonly exports: readonly ExportFormat[];
  readonly sources: readonly SourceSystem[];
}

export interface ReportResult {
  readonly reportId: string;
  readonly code: string;
  readonly fund: FundCode;
  readonly title: string;
  readonly subtitle?: string;
  readonly params: Readonly<Record<string, string>>;
  readonly generatedAt: string;
  readonly tables: readonly ReportTable[];
  readonly notes: readonly string[];
  readonly warnings: readonly string[];
  /** dữ liệu phụ cho bộ xuất file riêng của báo cáo (vd JSON dữ liệu PDF khách hàng) */
  readonly meta?: Readonly<Record<string, string>>;
}

export type ReportParams = Readonly<Record<string, string | undefined>>;

export class ReportParamError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReportParamError';
  }
}

export class ReportNotFoundError extends Error {
  constructor(id: string) {
    super(`Không có báo cáo '${id}'`);
    this.name = 'ReportNotFoundError';
  }
}
