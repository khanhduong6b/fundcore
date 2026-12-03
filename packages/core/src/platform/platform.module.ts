import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditService } from './application/audit.service';
import { JobRunService } from './application/job-run.service';
import { AuthGuard } from './infra/auth.guard';
import { APP_CONFIG, loadConfig } from './infra/config';
import { AUDIT_LOG_MODEL, AuditLogSchema } from './infra/schemas/audit-log.schema';
import { JOB_RUN_MODEL, JobRunSchema } from './infra/schemas/job-run.schema';

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: JOB_RUN_MODEL, schema: JobRunSchema },
      { name: AUDIT_LOG_MODEL, schema: AuditLogSchema },
    ]),
  ],
  providers: [{ provide: APP_CONFIG, useFactory: () => loadConfig() }, JobRunService, AuditService, AuthGuard],
  exports: [APP_CONFIG, JobRunService, AuditService, AuthGuard],
})
export class PlatformModule {}
