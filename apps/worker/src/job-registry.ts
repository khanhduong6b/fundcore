import { type JobOutcome, SYNC_BUSINESS_DAYS_JOB, SyncBusinessDaysJob } from '@fundcore/core';
import type { BusinessDate } from '@fundcore/kernel';
import { Injectable } from '@nestjs/common';

export type JobHandler = (businessDate: BusinessDate) => Promise<JobOutcome<Record<string, unknown>>>;

/** Danh mục job EOD. Thêm job mới: đăng ký tên -> handler (handler phải idempotent qua JobRunService). */
@Injectable()
export class JobRegistry {
  private readonly handlers: Map<string, JobHandler>;

  constructor(syncBusinessDays: SyncBusinessDaysJob) {
    this.handlers = new Map<string, JobHandler>([[SYNC_BUSINESS_DAYS_JOB, (d) => syncBusinessDays.run(d)]]);
  }

  names(): string[] {
    return [...this.handlers.keys()];
  }

  get(name: string): JobHandler {
    const h = this.handlers.get(name) ?? this.handlers.get(`integration.${name}`);
    if (!h) throw new Error(`Job không tồn tại: ${name}. Có: ${this.names().join(', ')}`);
    return h;
  }
}
