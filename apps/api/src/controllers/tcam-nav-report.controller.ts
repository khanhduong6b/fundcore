import { type AuthUser, CurrentUser, Roles, TcamNavReportService } from '@fundcore/core';
import { BadRequestException, Body, Controller, Get, Post, Query } from '@nestjs/common';

const dateIntOf = (v: unknown) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 19000101 || n > 29991231) throw new BadRequestException('dateInt is required');
  return n;
};

/** C3 NAV report: xem / nhập tay R17-R14 / xác nhận – ghi collection fundcore, không ghi finsupport. */
@Controller('api/v1/tcam/nav-report')
export class TcamNavReportController {
  constructor(private readonly nav: TcamNavReportService) {}

  @Get()
  async get(@Query('dateInt') dateInt: string | undefined, @CurrentUser() user: AuthUser) {
    return { ok: true, data: await this.nav.get(dateIntOf(dateInt), user) };
  }

  @Roles('admin', 'accountant')
  @Post('setting')
  async setting(
    @Body()
    body: {
      dateInt?: number;
      phaiThuPhaiTraKhac?: string | number;
      phiTuVan?: string | number;
      reason?: string;
      rowKey?: string;
    },
    @CurrentUser() user: AuthUser,
  ) {
    await this.nav.saveSetting({ ...body, dateInt: dateIntOf(body.dateInt), email: user.email });
    return { ok: true };
  }

  @Roles('admin', 'accountant')
  @Post('confirm')
  async confirm(@Body() body: { dateInt?: number }, @CurrentUser() user: AuthUser) {
    await this.nav.confirm(dateIntOf(body.dateInt), user.email);
    return { ok: true };
  }
}
