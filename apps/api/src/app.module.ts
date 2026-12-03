import { AuthGuard, FundcoreCoreModule } from '@fundcore/core';
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { DashboardController } from './controllers/dashboard.controller';
import { HealthController } from './controllers/health.controller';
import { JobsController } from './controllers/jobs.controller';
import { ReferenceController } from './controllers/reference.controller';

@Module({
  imports: [FundcoreCoreModule.forRoot()],
  controllers: [HealthController, DashboardController, ReferenceController, JobsController],
  providers: [{ provide: APP_GUARD, useExisting: AuthGuard }],
})
export class AppModule {}
