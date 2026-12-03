import { type AuthUser, CurrentUser, Roles, TcgfNavManualService } from '@fundcore/core';
import { BadRequestException, Body, Controller, Get, Post, Query } from '@nestjs/common';

@Controller('api/v1/tcgf/nav-manual')
export class TcgfNavManualController {
  constructor(private readonly manuals: TcgfNavManualService) {}

  @Get()
  async list(@Query('dateInt') dateIntRaw?: string) {
    const dateInt = Number(dateIntRaw);
    if (!Number.isFinite(dateInt) || dateInt <= 0) throw new BadRequestException('Thiếu dateInt');
    return { ok: true, data: await this.manuals.list(dateInt) };
  }

  /** Ghi nhập tay NAV – fundcore only, không ghi finsupport. */
  @Roles('admin', 'ops')
  @Post()
  async upsert(
    @Body() body: { dateInt?: number; inputKey?: string; value?: string; label?: string },
    @CurrentUser() user: AuthUser,
  ) {
    if (!body.dateInt || !body.inputKey?.trim() || body.value === undefined || body.value === null)
      throw new BadRequestException('Thiếu dateInt / inputKey / value');
    return {
      ok: true,
      data: await this.manuals.upsert({
        dateInt: body.dateInt,
        inputKey: body.inputKey.trim(),
        value: String(body.value),
        label: body.label,
        email: user.email,
      }),
    };
  }
}
