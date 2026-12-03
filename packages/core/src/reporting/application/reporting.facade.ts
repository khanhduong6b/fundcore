import { BusinessDate } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import { FINSUPPORT_READ_PORT, type FinsupportReadPort } from '../../integration';
import { APP_CONFIG, type AppConfig, type AuthUser } from '../../platform';
import { ALL_CUSTOMERS, type CustomerScope, scopeOf } from '../domain/customer-scope';
import type { LegacyClock } from '../domain/legacy-date';
import {
  type ExportFormat,
  type ReportDefinition,
  ReportNotFoundError,
  ReportParamError,
  type ReportParams,
  type ReportResult,
} from '../domain/report-model';
import { renderResultHtml } from '../infra/export/html.renderer';
import { htmlToPdf } from '../infra/export/pdf.exporter';
import { exportResultXlsx } from '../infra/export/xlsx.exporter';
import { type ExportedFile, REPORT_HANDLERS, type ReportContext, type ReportHandler } from './report-handler';

export interface RunOptions {
  /** "hôm nay" tiêm vào (test/golden); mặc định theo BUSINESS_TZ */
  readonly today?: BusinessDate;
  /** phạm vi cố định (job hệ thống/test); mặc định suy từ user */
  readonly scope?: CustomerScope;
}

const FUND_ORDER = ['TCAM-QLDM', 'TCAM', 'TCIF', 'TCGF'];

/** Public facade của module reporting */
@Injectable()
export class ReportingFacade {
  private readonly byId: Map<string, ReportHandler>;

  constructor(
    @Inject(REPORT_HANDLERS) handlers: ReportHandler[],
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {
    this.byId = new Map(handlers.map((h) => [h.definition.id, h]));
  }

  catalog(): ReportDefinition[] {
    return [...this.byId.values()]
      .map((h) => h.definition)
      .sort(
        (a, b) =>
          FUND_ORDER.indexOf(a.fund) - FUND_ORDER.indexOf(b.fund) ||
          a.code.localeCompare(b.code, 'en', { numeric: true }),
      );
  }

  definition(id: string): ReportDefinition {
    return this.handler(id).definition;
  }

  async run(id: string, params: ReportParams, user: AuthUser | null, opts: RunOptions = {}): Promise<ReportResult> {
    return this.handler(id).run(params, this.context(user, opts));
  }

  async export(
    id: string,
    format: ExportFormat,
    params: ReportParams,
    user: AuthUser | null,
    opts: RunOptions = {},
  ): Promise<ExportedFile> {
    const h = this.handler(id);
    if (!h.definition.exports.includes(format)) throw new ReportParamError(`Báo cáo ${id} không hỗ trợ xuất ${format}`);
    const ctx = this.context(user, opts);
    const r = await h.run(params, ctx);
    const base = `${r.code}_${r.reportId}_${Object.values(r.params).join('_')}`.replace(/[^\w.-]+/g, '_');
    if (format === 'xlsx') {
      if (h.exportXlsx) return h.exportXlsx(r, ctx);
      return {
        filename: `${base}.xlsx`,
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        body: await exportResultXlsx(r),
      };
    }
    if (format === 'docx') {
      if (!h.exportDocx) throw new ReportParamError(`Báo cáo ${id} chưa có template Word`);
      return h.exportDocx(r, ctx, { browserPath: this.cfg.PDF_BROWSER_PATH });
    }
    if (h.exportPdf) return h.exportPdf(r, ctx, { browserPath: this.cfg.PDF_BROWSER_PATH });
    return {
      filename: `${base}.pdf`,
      contentType: 'application/pdf',
      body: await htmlToPdf(renderResultHtml(r), this.cfg.PDF_BROWSER_PATH),
    };
  }

  private handler(id: string): ReportHandler {
    const h = this.byId.get(id);
    if (!h) throw new ReportNotFoundError(id);
    return h;
  }

  private context(user: AuthUser | null, opts: RunOptions): ReportContext {
    const clock: LegacyClock = {
      tz: this.cfg.FINSUPPORT_LEGACY_TZ,
      today: opts.today ?? BusinessDate.today(this.cfg.BUSINESS_TZ),
    };
    let scope: Promise<CustomerScope> | undefined;
    return {
      user,
      clock,
      scope: () => {
        scope ??= opts.scope
          ? Promise.resolve(opts.scope)
          : !user
            ? Promise.resolve(scopeOf([]))
            : user.roles.includes('admin')
              ? Promise.resolve(ALL_CUSTOMERS)
              : this.fs.getAccessCustomerIds(user.email).then(scopeOf);
        return scope;
      },
    };
  }
}
