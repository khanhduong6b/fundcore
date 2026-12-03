// Public facade của module platform. Module khác CHỈ import từ file này.
export { AuditService } from './application/audit.service';
export { JobRunService } from './application/job-run.service';
export type { AuditEvent } from './domain/audit-event';
export type { JobKey, JobOutcome, JobRunStatus } from './domain/job-run';
export type { AuthUser, Role } from './domain/user';
export { AuthGuard, CurrentUser, Public, Roles } from './infra/auth.guard';
export { APP_CONFIG, type AppConfig, loadConfig } from './infra/config';
export { runInTransaction } from './infra/mongo-transaction';
export { AUDIT_LOG_MODEL, AuditLogSchema } from './infra/schemas/audit-log.schema';
export { JOB_RUN_MODEL, type JobRunDoc, JobRunSchema } from './infra/schemas/job-run.schema';
export { PlatformModule } from './platform.module';
