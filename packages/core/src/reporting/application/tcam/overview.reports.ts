import { BusinessDate, Decimal } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import { FINSUPPORT_READ_PORT, type FinsupportReadPort } from '../../../integration';
import { ALL_CUSTOMERS } from '../../domain/customer-scope';
import { legacyLocalDateInt } from '../../domain/legacy-date';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import { listCustomersAt } from '../../domain/tcam/customer-list';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, isoOfInt, parseIntParam, result } from '../report-kit';

/** khách bị loại khỏi báo cáo định kỳ/tổng quan (finsupport hard-code) */
export const DINHKY_EXCLUDED: ReadonlySet<string> = new Set(['TC-00012', 'TC-00011', 'CN-00011']);
const D = (v: string | null | undefined) => new Decimal(v ?? '0');
const adminOnly = 'Báo cáo tổng hợp toàn công ty – chỉ admin';

/** Q20a – Tổng quan khách hàng theo năm (getTongQuanKhachHang) */
@Injectable()
export class TcamCustomerOverviewReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.customer-overview',
    code: 'Q20',
    fund: 'TCAM-QLDM',
    title: 'Tổng quan khách hàng theo năm',
    description:
      'Port getTongQuanKhachHang: tổng NAV (nav_report ngày cuối có dữ liệu), AUM tăng mới (NB101+NB102), số KH mới trong năm.',
    legacyRoutes: ['GET /tcam/report/tongQuanKhachHang'],
    params: [{ key: 'year', label: 'Năm', type: 'int', required: true }],
    exports: ['xlsx', 'pdf'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const year = parseIntParam(params.year, Number(ctx.clock.today.iso.slice(0, 4)), 2000, 2100);
    if ((await ctx.scope()).kind !== 'all') return result(this.definition, {}, [], { warnings: [adminOnly] });
    const from = year * 10000 + 101;
    const latest = await this.fs.findLatestNavDateInt('navReport', from, year * 10000 + 1231);
    let totalNav = new Decimal(0);
    let aum = new Decimal(0);
    let newCustomers = 0;
    if (latest) {
      const [navs, flows, customers] = await Promise.all([
        this.fs.listNavReportsByDate(latest),
        this.fs.listCashFlowsInRange({
          fromDateInt: from,
          toDateInt: latest,
          expenseCodes: ['NB101', 'NB102'],
          excludeCustomerCodes: [...DINHKY_EXCLUDED],
        }),
        this.fs.listCustomers(),
      ]);
      totalNav = navs.reduce((a, n) => a.plus(D(n.nav)), totalNav);
      aum = flows.reduce((a, f) => a.plus(D(f.amount)), aum);
      // KH mới: có HĐ gốc (không phải phụ lục 'PL?' ở 3 ký tự cuối) bắt đầu sau 01/01 (D11)
      newCustomers = customers.filter(
        (c) =>
          !DINHKY_EXCLUDED.has(c.customerCode) &&
          c.contracts.some(
            (k) =>
              k.docNo !== null &&
              !k.docNo.slice(-3).startsWith('PL') &&
              k.startingDate !== null &&
              legacyLocalDateInt(k.startingDate, ctx.clock) > from,
          ),
      ).length;
    }
    return result(
      this.definition,
      { year: String(year) },
      [
        {
          key: 'summary',
          title: latest ? `Số liệu đến ${isoOfInt(latest)}` : 'Chưa có NAV báo cáo trong năm',
          columns: [col('label', 'Chỉ tiêu'), col('value', 'Giá trị', 'decimal', 0)],
          rows: [
            { label: 'Tổng NAV', value: totalNav.toFixed() },
            { label: 'AUM tăng mới', value: aum.toFixed() },
            { label: 'Số KH mới', value: newCustomers },
          ],
        },
      ],
      { notes: ['D11: KH mới tính theo ngày bắt đầu HĐ (giờ VN) > 01/01; finsupport so thời điểm > 00:00 01/01.'] },
    );
  }
}

/** Q20b – NAV khách hàng cuối tháng (getNavByMonth) */
@Injectable()
export class TcamNavByMonthReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.nav-by-month',
    code: 'Q20',
    fund: 'TCAM-QLDM',
    title: 'NAV khách hàng theo tháng',
    description: 'Port getNavByMonth: NAV ngày cuối tháng có dữ liệu của các khách đang có HĐ.',
    legacyRoutes: ['GET /tcam/report/nav-by-month'],
    params: [
      { key: 'year', label: 'Năm', type: 'int', required: true },
      { key: 'month', label: 'Tháng', type: 'int', required: true },
    ],
    exports: ['xlsx', 'pdf'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const year = parseIntParam(params.year, Number(ctx.clock.today.iso.slice(0, 4)), 2000, 2100);
    const month = parseIntParam(params.month, Number(ctx.clock.today.iso.slice(5, 7)), 1, 12);
    if ((await ctx.scope()).kind !== 'all') return result(this.definition, {}, [], { warnings: [adminOnly] });
    const base = year * 10000 + month * 100;
    const last = await this.fs.findLatestNavDateInt('nav', base + 1, base + 31);
    const p = { year: String(year), month: String(month) };
    if (!last) return result(this.definition, p, [{ key: 'navs', title: 'Không có NAV', columns: [], rows: [] }]);
    const listed = listCustomersAt(await this.fs.listCustomers(), last, ctx.clock, {
      scope: ALL_CUSTOMERS,
      qldmOnly: false,
    });
    const codes = new Set(listed.map((l) => l.customer.customerCode).filter((c) => !DINHKY_EXCLUDED.has(c)));
    const names = new Map(listed.map((l) => [l.customer.customerCode, l.customer.customerName]));
    const navs = (await this.fs.listNavsByDate(last)).filter((n) => codes.has(n.customerCode));
    return result(this.definition, p, [
      {
        key: 'navs',
        title: `NAV ngày ${BusinessDate.fromDateInt(last).iso}`,
        columns: [
          col('clientId', 'Số TK'),
          col('customerCode', 'Mã KH'),
          col('customerName', 'Tên KH'),
          col('nav', 'NAV', 'money'),
          col('stockValue', 'Giá trị CK', 'money'),
          col('cashValue', 'Tiền', 'money'),
        ],
        rows: navs.map((n) => ({
          clientId: n.clientId,
          customerCode: n.customerCode,
          customerName: names.get(n.customerCode) ?? null,
          nav: n.nav,
          stockValue: n.stockValue,
          cashValue: n.cashValue,
        })),
      },
    ]);
  }
}
