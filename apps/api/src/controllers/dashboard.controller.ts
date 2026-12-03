import { type AuthUser, CurrentUser, JobRunService, ReferenceFacade } from '@fundcore/core';
import { BusinessDate } from '@fundcore/kernel';
import { Controller, Get, Render } from '@nestjs/common';

@Controller()
export class DashboardController {
  constructor(
    private readonly reference: ReferenceFacade,
    private readonly jobRuns: JobRunService,
  ) {}

  @Get()
  @Render('dashboard')
  async dashboard(@CurrentUser() user: AuthUser) {
    const today = BusinessDate.today();
    const [funds, runs, isBiz, prev] = await Promise.all([
      this.reference.listFunds(),
      this.jobRuns.recent(10),
      this.reference.isBusinessDay(today),
      this.reference.previousBusinessDay(today),
    ]);
    return {
      title: 'Tổng quan',
      user,
      today: today.iso,
      isBusinessDay: isBiz,
      previousBusinessDay: prev?.iso,
      funds,
      runs,
    };
  }
}
