import { type AuthUser, CurrentUser, DataCheckService, Roles } from '@fundcore/core';
import { BadRequestException, Body, Controller, Get, Param, Post, Query } from '@nestjs/common';

@Controller('api/v1/data-check')
export class DataCheckController {
  constructor(private readonly checks: DataCheckService) {}

  @Get('uploads')
  async list(@Query('kind') kind?: string) {
    return { ok: true, data: await this.checks.list(kind?.trim() || undefined) };
  }

  /** Đăng ký metadata (+ optional file bytes base64) – lưu fundcore, không ghi finsupport. */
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
      fileBytesBase64?: string;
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
        fileBytesBase64: body.fileBytesBase64,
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

  @Get('uploads/:id/bytes')
  async bytes(@Param('id') id: string) {
    const file = await this.checks.getFileBytes(id);
    if (!file) throw new BadRequestException('Không có file bytes');
    return { ok: true, data: { sha256: file.sha256, byteLength: file.byteLength, base64: file.base64 } };
  }

  @Roles('admin', 'ops')
  @Post('uploads/:id/reconcile')
  async reconcile(@Param('id') id: string, @Body() body: { expectedSha256?: string; notes?: string }) {
    const rec = await this.checks.reconcile(id, body);
    if (!rec) throw new BadRequestException('Không tìm thấy bản ghi');
    return { ok: true, data: rec };
  }
}
