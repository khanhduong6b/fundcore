import { type AuthUser, CurrentUser, PeriodCloseService, Roles } from '@fundcore/core';
import { BadRequestException, Body, Controller, Get, Post, Query } from '@nestjs/common';

@Controller('api/v1/period-close')
export class PeriodCloseController {
  constructor(private readonly closes: PeriodCloseService) {}

  @Get('status')
  async status(@Query('tabName') tabName?: string, @Query('periodKey') periodKey?: string) {
    if (!tabName?.trim() || !periodKey?.trim()) throw new BadRequestException('Thiếu tabName hoặc periodKey');
    return { ok: true, data: await this.closes.status(tabName.trim(), periodKey.trim()) };
  }

  /** Chốt sổ kỳ – ghi Mongo fundcore (không ghi finsupport). */
  @Roles('admin', 'ops')
  @Post()
  async close(@Body() body: { tabName?: string; periodKey?: string; name?: string }, @CurrentUser() user: AuthUser) {
    const tabName = body.tabName?.trim() ?? '';
    const periodKey = body.periodKey?.trim() ?? '';
    if (!tabName || !periodKey) throw new BadRequestException('Thiếu tabName hoặc periodKey');
    return {
      ok: true,
      data: await this.closes.close({ tabName, periodKey, email: user.email, name: body.name ?? user.email }),
    };
  }
}
