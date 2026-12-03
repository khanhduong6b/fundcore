import { Decimal } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import { FINSUPPORT_READ_PORT, type FinsupportReadPort } from '../../../integration';
import { inScope, scopeOf } from '../../domain/customer-scope';
import { legacyLocalDateInt } from '../../domain/legacy-date';
import {
  type ReportDefinition,
  ReportParamError,
  type ReportParams,
  type ReportResult,
} from '../../domain/report-model';
import { listCustomersAt } from '../../domain/tcam/customer-list';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, isoOfInt, parseDate, result } from '../report-kit';
import { WorkingDays } from '../working-days';
import { P_DATE } from './common';

const D = (v: string | null | undefined) => new Decimal(v ?? '0');

/** Q15 – Tổng hợp đầu tư của khách (getCustomerInvestmentSummary) */
@Injectable()
export class TcamInvestmentSummaryReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.investment-summary',
    code: 'Q15',
    fund: 'TCAM-QLDM',
    title: 'Tổng hợp đầu tư khách hàng',
    description:
      'Port getCustomerInvestmentSummary: NAV đầu kỳ (lần chốt sổ gần nhất), kỳ trước, kỳ này, lợi nhuận kỳ/lũy kế, VNINDEX đầu kỳ/kỳ trước/kỳ này.',
    legacyRoutes: ['GET /tcam/customer/investmentSummary'],
    params: [{ key: 'clientId', label: 'Số TK lưu ký khách hàng', type: 'text', required: true }, P_DATE],
    exports: ['xlsx', 'pdf'],
    sources: ['FINSUPPORT'],
  };
  constructor(
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
    private readonly workingDays: WorkingDays,
  ) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const clientId = (params.clientId ?? '').trim();
    if (!clientId) throw new ReportParamError('Thiếu số TK lưu ký khách hàng');
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    if (!inScope(await ctx.scope(), clientId))
      return result(this.definition, {}, [], { warnings: ['Không có quyền xem khách hàng này'] });
    const bus = await this.workingDays.recentOnOrBefore(date);
    const dateInt = bus.toDateInt();
    const prevInt = (await this.workingDays.lastBefore(bus))?.toDateInt() ?? 0;
    const listed = listCustomersAt(await this.fs.listCustomers(), dateInt, ctx.clock, {
      scope: scopeOf([clientId]),
      qldmOnly: false,
    })[0];
    if (!listed) throw new ReportParamError(`Không tìm thấy khách hàng: ${clientId}`);
    const code = listed.customer.customerCode;
    const [lastNew, nav, prevNav, vni, vniPrev, flows] = await Promise.all([
      this.fs.findLastSubmittedNav({ clientId }, 99_991_231, 'lte'),
      this.fs.findNav(code, dateInt, 'eq'),
      this.fs.findNav(code, prevInt, 'eq'),
      this.fs.listIndex('VNINDEX', dateInt, dateInt),
      this.fs.listIndex('VNINDEX', prevInt, prevInt),
      this.fs.listCashFlows({
        customerCode: code,
        fromDateInt: dateInt,
        toDateInt: dateInt,
        expenseCodes: ['NB101', 'NB201', 'NB102'],
      }),
    ]);
    const start = listed.activeContract?.startingDate
      ? legacyLocalDateInt(listed.activeContract.startingDate, ctx.clock)
      : dateInt;
    let bench = lastNew ? lastNew.dateInt : start;
    const bd = parseDate(isoOfInt(bench) ?? bus.iso, 'Ngày');
    if (!(await this.workingDays.isWorkingDay(bd)))
      bench = (await this.workingDays.lastBefore(bd))?.toDateInt() ?? bench;
    const vniBench = (await this.fs.listIndex('VNINDEX', bench, bench))[0];
    const totalCf = flows.reduce((a, f) => a.plus(D(f.amount)), new Decimal(0));
    const warnings: string[] = [];
    // finsupport: navKyNay = nav || prevNav + cf (NaN khi thiếu cả hai) – fundcore để trống + cảnh báo
    const navKyTruoc = prevNav ? D(prevNav.nav).plus(totalCf) : null;
    const navNow = nav && !D(nav.nav).isZero() ? D(nav.nav) : navKyTruoc;
    if (!navNow) warnings.push('Không có NAV ngày báo cáo và ngày làm việc trước');
    const navDauKy = lastNew?.newNav ? D(lastNew.newNav) : null;
    const v = (d: Decimal | null) => (d ? d.toFixed() : null);
    const rows = [
      { key: 'navDauKy', label: 'NAV đầu kỳ (chốt sổ gần nhất)', value: v(navDauKy) },
      { key: 'navKyTruoc', label: 'NAV kỳ trước', value: v(navKyTruoc ?? new Decimal(0)) },
      { key: 'navKyNay', label: 'NAV kỳ này', value: v(navNow) },
      { key: 'loiNhuanKyNay', label: 'Lợi nhuận kỳ này', value: v(navNow ? navNow.minus(navKyTruoc ?? 0) : null) },
      { key: 'loiNhuanLuyKe', label: 'Lợi nhuận lũy kế', value: v(navNow ? navNow.minus(navDauKy ?? 0) : null) },
      { key: 'vnindexDauKy', label: 'VNINDEX đầu kỳ', value: vniBench?.value ?? null },
      { key: 'vnindexKyTruoc', label: 'VNINDEX kỳ trước', value: vniPrev[0]?.value ?? null },
      { key: 'vnindexKyNay', label: 'VNINDEX kỳ này', value: vni[0]?.value ?? null },
    ];
    return result(
      this.definition,
      { clientId, date: bus.iso },
      [
        {
          key: 'summary',
          title: `${listed.customer.customerName} – HĐ từ ${isoOfInt(start)}`,
          columns: [col('label', 'Chỉ tiêu'), col('value', 'Giá trị', 'decimal', 2)],
          rows,
        },
      ],
      { warnings },
    );
  }
}
