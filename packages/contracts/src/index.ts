/** Chuỗi số thập phân (vd "1234567.89"). Không bao giờ là JS number. */
export type DecimalString = string;
/** YYYY-MM-DD */
export type IsoDate = string;

/** Sổ/quỹ trong 1 công ty: TCAM-QLDM, TCIF, TCGF (không multi-tenant). */
export type FundCode = 'TCAM-QLDM' | 'TCIF' | 'TCGF' | (string & {});
export type FundKind = 'discretionary' | 'investment_company' | 'open_ended_fund';

export interface FundDto {
  code: FundCode;
  name: string;
  kind: FundKind;
  baseCurrency: 'VND' | 'USD';
  legacySource: 'BRAVO' | 'MISA' | 'NONE';
  active: boolean;
}

export type SecurityType = 'STOCK' | 'BOND' | 'FUND_CERT' | 'DEPOSIT' | 'CW' | 'ETF' | 'OTHER';
export interface SecurityDto {
  symbol: string;
  name: string;
  type: SecurityType;
  exchange?: 'HOSE' | 'HNX' | 'UPCOM' | 'OTC';
  isin?: string;
  sector?: string;
  active: boolean;
}

export interface BusinessDayDto {
  date: IsoDate;
  isBusinessDay: boolean;
  calendar: string;
  source: string;
  note?: string;
}

export interface AccountDto {
  fundCode: FundCode;
  code: string;
  name: string;
  type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE' | 'OFF_BALANCE';
  parentCode?: string;
  postable: boolean;
}

export interface ClosePriceDto {
  symbol: string;
  date: IsoDate;
  close: DecimalString;
  source: string;
}

export type JobRunStatus = 'running' | 'succeeded' | 'failed';
export interface JobRunDto {
  job: string;
  entity: string;
  businessDate: IsoDate;
  status: JobRunStatus;
  attempt: number;
  startedAt: string;
  finishedAt?: string;
  error?: string;
  result?: Record<string, unknown>;
}

/** Envelope API thống nhất (tương tự finsupport {s,msg,data} nhưng rõ nghĩa). */
export interface ApiResponse<T> {
  ok: boolean;
  data?: T;
  error?: { code: string; message: string };
}
