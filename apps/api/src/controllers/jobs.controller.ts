import { type AuthUser, CurrentUser, JobRunService, Roles, SyncBusinessDaysJob } from '@fundcore/core';
import { BusinessDate } from '@fundcore/kernel';
import { BadRequestException, Controller, Get, Post, Query } from '@nestjs/common';

@Controller('api/v1/jobs')
export class JobsController {
  constructor(
    private readonly jobRuns: JobRunService,
    private readonly syncBusinessDays: SyncBusinessDaysJob,
  ) {}

  @Get('runs')
  async runs() {
    return { ok: true, data: await this.jobRuns.recent(50) };
  }

  /** Chạy tay (backfill) job mẫu. Idempotent: gọi lại cùng ngày -> skipped. */
  @Roles('admin', 'ops')
  @Post('sync-business-days')
  async runSync(@Query('date') date: string | undefined, @CurrentUser() user: AuthUser) {
    let d: BusinessDate;
    try {
      d = date ? BusinessDate.parse(date) : BusinessDate.today();
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    return { ok: true, data: await this.syncBusinessDays.run(d, user.email) };
  }
}
