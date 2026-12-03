import type { BusinessDate } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import { AuditService, type JobOutcome, JobRunService } from '../../platform';
import { ReferenceFacade } from '../../reference';
import { FLEX_READ_PORT, type FlexReadPort } from '../domain/ports';

export const SYNC_BUSINESS_DAYS_JOB = 'integration.sync-business-days';

/**
 * Job mẫu idempotent theo businessDate: kéo lịch làm việc [D, D+30] từ Flex (read-only)
 * và upsert vào reference.business_days. Chạy lại cùng ngày => bỏ qua (job_runs).
 */
@Injectable()
export class SyncBusinessDaysJob {
  constructor(
    @Inject(FLEX_READ_PORT) private readonly flex: FlexReadPort,
    private readonly reference: ReferenceFacade,
    private readonly jobRuns: JobRunService,
    private readonly audit: AuditService,
  ) {}

  run(businessDate: BusinessDate, actor = 'system:worker'): Promise<JobOutcome<Record<string, unknown>>> {
    return this.jobRuns.runOnce({ job: SYNC_BUSINESS_DAYS_JOB, entity: 'COMPANY', businessDate }, async () => {
      const to = businessDate.addDays(30);
      const days = await this.flex.getBusinessDays(businessDate.iso, to.iso);
      const res = await this.reference.upsertBusinessDays(days);
      const result = {
        from: businessDate.iso,
        to: to.iso,
        fetched: days.length,
        businessDays: days.filter((d) => d.isBusinessDay).length,
        ...res,
        source: this.flex.system,
      };
      await this.audit.record({ actor, action: SYNC_BUSINESS_DAYS_JOB, entity: 'COMPANY', after: result });
      return result;
    });
  }
}
