import {
  type AuthUser,
  CurrentUser,
  type ExportFormat,
  PdfUnavailableError,
  ReportingFacade,
  ReportNotFoundError,
  ReportParamError,
  type ReportParams,
  SourceNotConfiguredError,
} from '@fundcore/core';
import {
  BadRequestException,
  Controller,
  Get,
  HttpException,
  NotFoundException,
  Param,
  Query,
  Render,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Response } from 'express';

/** Đổi lỗi nghiệp vụ báo cáo sang HTTP */
export function toHttpError(e: unknown): HttpException {
  if (e instanceof HttpException) return e;
  if (e instanceof ReportNotFoundError) return new NotFoundException(e.message);
  if (e instanceof ReportParamError) return new BadRequestException(e.message);
  if (e instanceof SourceNotConfiguredError || e instanceof PdfUnavailableError)
    return new ServiceUnavailableException(e.message);
  throw e;
}

const asParams = (q: Record<string, unknown>): ReportParams =>
  Object.fromEntries(Object.entries(q).filter(([, v]) => typeof v === 'string')) as ReportParams;

async function sendFile(res: Response, f: { filename: string; contentType: string; body: Buffer }) {
  const enc = encodeURIComponent(f.filename);
  res.setHeader('Content-Type', f.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${enc}"; filename*=UTF-8''${enc}`);
  res.send(f.body);
}

const FORMATS: readonly ExportFormat[] = ['xlsx', 'pdf', 'docx'];
function formatOf(s: string): ExportFormat {
  const f = s as ExportFormat;
  if (!FORMATS.includes(f)) throw new BadRequestException(`Định dạng không hỗ trợ: ${s}`);
  return f;
}

@Controller('api/v1/reports')
export class ReportsApiController {
  constructor(private readonly reports: ReportingFacade) {}

  @Get()
  catalog() {
    return { ok: true, data: this.reports.catalog() };
  }

  @Get(':id')
  async run(@Param('id') id: string, @Query() q: Record<string, unknown>, @CurrentUser() user: AuthUser) {
    try {
      return { ok: true, data: await this.reports.run(id, asParams(q), user) };
    } catch (e) {
      throw toHttpError(e);
    }
  }

  @Get(':id/export.:format')
  async export(
    @Param('id') id: string,
    @Param('format') format: string,
    @Query() q: Record<string, unknown>,
    @CurrentUser() user: AuthUser,
    @Res() res: Response,
  ) {
    try {
      await sendFile(res, await this.reports.export(id, formatOf(format), asParams(q), user));
    } catch (e) {
      throw toHttpError(e);
    }
  }
}

@Controller('reports')
export class ReportsPageController {
  constructor(private readonly reports: ReportingFacade) {}

  @Get()
  @Render('reports/index')
  index(@CurrentUser() user: AuthUser) {
    const catalog = this.reports.catalog();
    const funds = [...new Set(catalog.map((d) => d.fund))].map((fund) => ({
      fund,
      reports: catalog.filter((d) => d.fund === fund),
    }));
    return { title: 'Báo cáo', user, funds };
  }

  @Get(':id')
  @Render('reports/show')
  async show(@Param('id') id: string, @Query() q: Record<string, unknown>, @CurrentUser() user: AuthUser) {
    let def: ReturnType<ReportingFacade['definition']>;
    try {
      def = this.reports.definition(id);
    } catch (e) {
      throw toHttpError(e);
    }
    const params = asParams(q);
    const submitted = params.run === '1';
    const query = new URLSearchParams(
      Object.entries(params).filter(([k, v]) => k !== 'run' && v) as [string, string][],
    ).toString();
    let result = null;
    let error: string | null = null;
    if (submitted) {
      try {
        result = await this.reports.run(id, params, user);
      } catch (e) {
        error = toHttpError(e).message;
      }
    }
    return { title: def.title, user, def, params, result, error, query };
  }

  @Get(':id/export.:format')
  async export(
    @Param('id') id: string,
    @Param('format') format: string,
    @Query() q: Record<string, unknown>,
    @CurrentUser() user: AuthUser,
    @Res() res: Response,
  ) {
    try {
      await sendFile(res, await this.reports.export(id, formatOf(format), asParams(q), user));
    } catch (e) {
      throw toHttpError(e);
    }
  }
}
