import { BusinessDate, Decimal } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import { FINSUPPORT_READ_PORT, type FinsupportReadPort } from '../../../integration';
import { ALL_CUSTOMERS } from '../../domain/customer-scope';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import { listCustomersAt } from '../../domain/tcam/customer-list';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseDate, result } from '../report-kit';
import { TcamFeeService } from '../tcam-fee.service';
import { WorkingDays } from '../working-days';
import { P_DATE } from './common';
import { DINHKY_EXCLUDED } from './overview.reports';

const D = (v: string | null | undefined) => new Decimal(v ?? '0');
const EXCL = [...DINHKY_EXCLUDED];

/** Cuối tháng (month 1–12) */
function monthEnd(year: number, month: number): BusinessDate {
  const dt = new Date(Date.UTC(year, month, 0));
  return BusinessDate.parse(dt.toISOString().slice(0, 10));
}

/**
 * Q20 – Báo cáo định kỳ (getDinhKyData).
 * D14: finsupport dùng getPrevBusDate(monthEnd, 2)[1] cho tháng trước/trước nữa (= ngày LV ngay trước ngày LV cuối tháng);
 * fundcore giữ đúng quirks đó.
 */
@Injectable()
export class TcamDinhKyReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.dinh-ky',
    code: 'Q20',
    fund: 'TCAM-QLDM',
    title: 'Báo cáo định kỳ',
    description:
      'Port getDinhKyData: KH/NAV/AUM/phải trả tại ngày LV báo cáo, cuối tháng trước, cuối tháng trước nữa; AUM dòng tiền; doanh thu dự kiến từ QLTS report data.',
    legacyRoutes: ['GET /tcam/report/dinhky/data'],
    params: [P_DATE],
    exports: ['xlsx', 'pdf'],
    sources: ['FINSUPPORT'],
  };
  constructor(
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
    private readonly workingDays: WorkingDays,
    private readonly fees: TcamFeeService,
  ) {}

  private async quirkMonthEnd(end: BusinessDate): Promise<BusinessDate> {
    const onOrBefore = await this.workingDays.recentOnOrBefore(end);
    return (await this.workingDays.lastBefore(onOrBefore)) ?? onOrBefore; // = getPrevBusDate(..., 2)[1]
  }

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    if ((await ctx.scope()).kind !== 'all')
      return result(this.definition, {}, [], { warnings: ['Báo cáo định kỳ – chỉ admin'] });
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const [y, m] = date.iso.split('-').map(Number) as [number, number];
    const current = await this.workingDays.recentOnOrBefore(date); // [0]
    const prevMonthEnd = monthEnd(m === 1 ? y - 1 : y, m === 1 ? 12 : m - 1);
    const prev2MonthEnd = monthEnd(m <= 2 ? y - 1 : y, m === 1 ? 11 : m === 2 ? 12 : m - 2);
    const prev = await this.quirkMonthEnd(prevMonthEnd);
    const prev2 = await this.quirkMonthEnd(prev2MonthEnd);
    const dateInt = current.toDateInt();
    const prevInt = prev.toDateInt();
    const prev2Int = prev2.toDateInt();
    const yearStart = y * 10000 + 101;
    const customers = await this.fs.listCustomers();
    const listAt = (di: number) =>
      listCustomersAt(customers, di, ctx.clock, { scope: ALL_CUSTOMERS, qldmOnly: false }).filter(
        (c) => !DINHKY_EXCLUDED.has(c.customer.customerCode),
      );
    const [currList, prevList, prev2List, startList] = [
      listAt(dateInt),
      listAt(prevInt),
      listAt(prev2Int),
      listAt(yearStart),
    ];
    const codes = (xs: typeof currList) => xs.map((c) => c.customer.customerCode);
    const [navs, navsPrev, navsPrev2, cbs, cbsPrev, cbsPrev2, aumCurrent, aumPrevMonth, aumYear, qlts, qltsPrev] =
      await Promise.all([
        this.fs.listNavReportsByDate(dateInt),
        this.fs.listNavReportsByDate(prevInt),
        this.fs.listNavReportsByDate(prev2Int),
        this.fs.listCbFactorsByDate(dateInt),
        this.fs.listCbFactorsByDate(prevInt),
        this.fs.listCbFactorsByDate(prev2Int),
        this.fs.listCashFlowsInRange({
          fromDateInt: prevInt,
          toDateInt: dateInt,
          expenseCodes: ['NB101', 'NB102', 'NB201'],
          excludeCustomerCodes: EXCL,
        }),
        this.fs.listCashFlowsInRange({
          fromDateInt: prev2Int,
          toDateInt: prevInt,
          expenseCodes: ['NB101', 'NB102', 'NB201'],
          excludeCustomerCodes: EXCL,
        }),
        this.fs.listCashFlowsInRange({
          fromDateInt: yearStart,
          toDateInt: dateInt,
          expenseCodes: ['NB101', 'NB102', 'NB201'],
          excludeCustomerCodes: EXCL,
        }),
        this.fs.findQltsReportData(dateInt),
        this.fs.findQltsReportData(prevInt),
      ]);
    const navMap = (rows: typeof navs) => new Map(rows.map((n) => [n.customerCode, D(n.nav)]));
    const cbMap = (rows: typeof cbs) => new Map(rows.map((c) => [c.customerCode, D(c.phaiTra)]));
    const nm = navMap(navs);
    const npm = navMap(navsPrev);
    const np2 = navMap(navsPrev2);
    const cm = cbMap(cbs);
    const cpm = cbMap(cbsPrev);
    const cp2 = cbMap(cbsPrev2);
    // AUM theo calculateFees (tổng amount listFees) tại ngày hiện tại – khớp finsupport
    const aumByCus = new Map<string, Decimal>();
    for (const listed of currList) {
      const run = await this.fees.actual(listed.customer, dateInt, ctx.clock);
      const aum = run
        ? run.computation.lines.reduce((a, l) => a.plus(l.amount.amount), new Decimal(0))
        : new Decimal(0);
      aumByCus.set(listed.customer.customerCode, aum);
    }
    const rowOf = (
      listed: (typeof currList)[0],
      navsM: Map<string, Decimal>,
      cbsM: Map<string, Decimal>,
      withAum: boolean,
    ) => {
      const code = listed.customer.customerCode;
      const nav = navsM.get(code) ?? new Decimal(0);
      const phaiTra = code === 'CN-10001' ? new Decimal(0) : (cbsM.get(code) ?? new Decimal(0));
      return {
        customerCode: code,
        customerName: listed.customer.customerName,
        clientId: listed.customer.depositAccountCode ?? '',
        nav: nav.minus(phaiTra).toFixed(),
        ...(withAum ? { aum: (aumByCus.get(code) ?? new Decimal(0)).toFixed() } : {}),
      };
    };
    const sumFlow = (flows: Awaited<ReturnType<FinsupportReadPort['listCashFlowsInRange']>>) =>
      flows.reduce((a, f) => a.plus(D(f.amount)), new Decimal(0)).toFixed();
    const doanhThu = (q: { managementFee: string; performanceFee: string } | null) =>
      q ? D(q.managementFee).plus(D(q.performanceFee)).toFixed() : '0';
    return result(
      this.definition,
      { date: current.iso },
      [
        {
          key: 'meta',
          title: 'Kỳ',
          columns: [col('key', 'Khóa'), col('value', 'Giá trị')],
          rows: [
            { key: 'date', value: current.iso },
            { key: 'prevMonth', value: prev.iso },
            { key: 'prev2Month', value: prev2.iso },
            { key: 'customersCurrent', value: String(currList.length) },
            { key: 'customersPrevMonth', value: String(prevList.length) },
            { key: 'customersPrev2Month', value: String(prev2List.length) },
            { key: 'customersStartYear', value: String(startList.length) },
            { key: 'aumCurrent', value: sumFlow(aumCurrent) },
            { key: 'aumPrevMonth', value: sumFlow(aumPrevMonth) },
            { key: 'aumYear', value: sumFlow(aumYear) },
            { key: 'doanhThuDuKien', value: doanhThu(qlts) },
            { key: 'doanhThuDuKienPrevMonth', value: doanhThu(qltsPrev) },
          ],
        },
        {
          key: 'customersCurrent',
          title: `KH ngày ${current.iso}`,
          columns: [
            col('customerCode', 'Mã KH'),
            col('customerName', 'Tên'),
            col('clientId', 'TKLK'),
            col('nav', 'NAV', 'decimal', 0),
            col('aum', 'AUM phí', 'decimal', 0),
          ],
          rows: currList.map((c) => rowOf(c, nm, cm, true)),
        },
        {
          key: 'customersPrevMonth',
          title: `KH ${prev.iso}`,
          columns: [
            col('customerCode', 'Mã KH'),
            col('customerName', 'Tên'),
            col('clientId', 'TKLK'),
            col('nav', 'NAV', 'decimal', 0),
            col('aum', 'AUM phí', 'decimal', 0),
          ],
          rows: prevList.map((c) => rowOf(c, npm, cpm, true)),
        },
        {
          key: 'customersPrev2Month',
          title: `KH ${prev2.iso}`,
          columns: [
            col('customerCode', 'Mã KH'),
            col('customerName', 'Tên'),
            col('clientId', 'TKLK'),
            col('nav', 'NAV', 'decimal', 0),
          ],
          rows: prev2List.map((c) => rowOf(c, np2, cp2, false)),
        },
      ],
      {
        notes: [
          `D14: ngày LV tháng trước/trước nữa = getPrevBusDate(cuối tháng, 2)[1] → ${prev.iso}, ${prev2.iso}`,
          `Mã loại trừ: ${codes(currList).length ? EXCL.join(', ') : EXCL.join(', ')}`,
        ],
      },
    );
  }
}
