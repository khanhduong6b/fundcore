import { type AuthUser, CurrentUser, DataCheckService, Roles } from '@fundcore/core';
import { BadRequestException, Body, Controller, Get, Param, Post, Query } from '@nestjs/common';

@Controller('api/v1/data-check')
export class DataCheckController {
  constructor(private readonly checks: DataCheckService) {}

  @Get('uploads')
  async list(@Query('kind') kind?: string) {
    return { ok: true, data: await this.checks.list(kind?.trim() || undefined) };
  }

  /** Đăng ký metadata upload – lưu fundcore, không ghi finsupport. */
  @Roles('admin', 'ops')
  @Post('uploads')
  async register(
    @Body()
    body: {
      kind?: 'protrade' | 'cash' | 'nav';
      sourceType?: string;
      originalName?: string;
      storedPath?: string;
      runDateInt?: number;
    },
    @CurrentUser() user: AuthUser,
  ) {
    if (!body.kind || !body.sourceType?.trim()) throw new BadRequestException('Thiếu kind hoặc sourceType');
    return {
      ok: true,
      data: await this.checks.register({
        kind: body.kind,
        sourceType: body.sourceType.trim(),
        originalName: body.originalName,
        storedPath: body.storedPath,
        runDateInt: body.runDateInt,
        email: user.email,
      }),
    };
  }

  @Roles('admin', 'ops')
  @Post('uploads/:id/confirm')
  async confirm(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    const rec = await this.checks.confirm(id, user.email);
    if (!rec) throw new BadRequestException('Không tìm thấy bản ghi');
    return { ok: true, data: rec };
  }
}
