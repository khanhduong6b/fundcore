import { AuthGuard, FundcoreCoreModule } from '@fundcore/core';
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { DashboardController } from './controllers/dashboard.controller';
import { DataCheckController } from './controllers/data-check.controller';
import { HealthController } from './controllers/health.controller';
import { JobsController } from './controllers/jobs.controller';
import { PeriodCloseController } from './controllers/period-close.controller';
import { ReferenceController } from './controllers/reference.controller';
import { ReportsApiController, ReportsPageController } from './controllers/reports.controller';
import { TcamNavReportController } from './controllers/tcam-nav-report.controller';
import { TcgfNavManualController } from './controllers/tcgf-nav-manual.controller';

@Module({
  imports: [FundcoreCoreModule.forRoot()],
  controllers: [
    HealthController,
    DashboardController,
    ReferenceController,
    JobsController,
    PeriodCloseController,
    DataCheckController,
    TcgfNavManualController,
    TcamNavReportController,
    ReportsApiController,
    ReportsPageController,
  ],
  providers: [{ provide: APP_GUARD, useExisting: AuthGuard }],
})
export class AppModule {}
