import type { BusinessDate } from '@fundcore/kernel';

export type JobRunStatus = 'running' | 'succeeded' | 'failed';

/** Khóa idempotency: 1 job chỉ chạy thành công 1 lần cho (entity, businessDate). */
export interface JobKey {
  readonly job: string;
  /** Sổ/quỹ (TCAM-QLDM, TCIF, TCGF) hoặc 'COMPANY' cho job toàn công ty */
  readonly entity: string;
  readonly businessDate: BusinessDate;
}

export type JobOutcome<T> =
  | { outcome: 'executed'; status: 'succeeded'; attempt: number; result: T }
  | { outcome: 'executed'; status: 'failed'; attempt: number; error: string }
  | { outcome: 'skipped'; reason: 'already-succeeded' | 'in-progress' };
