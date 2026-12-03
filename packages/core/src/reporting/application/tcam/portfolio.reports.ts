import { BusinessDate, Money } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import { FINSUPPORT_READ_PORT, type FinsupportReadPort, type LegacyTwr } from '../../../integration';
import { inScope } from '../../domain/customer-scope';
import { legacyLocalDateInt } from '../../domain/legacy-date';
import {
  type ReportColumn,
  type ReportDefinition,
  ReportParamError,
  type ReportParams,
  type ReportRow,
} from '../../domain/report-model';
import { CAPITAL_EXPENSE_CODES, computeDanhMucCapital } from '../../domain/tcam/capital';
import { selectContractForQldm } from '../../domain/tcam/contract-selection';
import { listCustomersAt } from '../../domain/tcam/customer-list';
import { enrichTwrWithIndex, twrSinceAnchor } from '../../domain/tcam/twr';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, isoOfInt, m6, optionalText, parseDate, parseIntParam, result } from '../report-kit';
import { customerInScope, P_CUSTOMER, P_DATE, P_FROM, P_TO, sumRows } from './common';

const money = (s: string | null | undefined) => (s === null || s === undefined ? null : m6(Money.of(s)));

/** Q1 – Danh mục khách hàng */
@Injectable()
export class TcamDanhMucReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.danh-muc',
    code: 'Q1',
    fund: 'TCAM-QLDM',
    title: 'Danh mục khách hàng ủy thác',
    description:
      'Port getDanhMucKhachHang (vốn cam kết, vốn hiện tại, HWM) + getDanhMucKhachHangReport (NAV, CP, tiền, CB, phí, TWR từ đầu HĐ từ snapshot job).',
    legacyRoutes: ['GET /tcam/getDanhMucKhachHang', 'GET /tcam/danhmuc/data', 'job jobSaveDanhMucTabData'],
    params: [
      P_DATE,
      {
        key: 'category',
        label: 'Nhóm',
        type: 'select',
        default: 'qldm',
        options: [
          { value: 'qldm', label: 'QLDM' },
          { value: 'all', label: 'Tất cả' },
        ],
      },
    ],
    exports: ['xlsx', 'pdf'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort) {}

  async run(params: ReportParams, ctx: ReportContext) {
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const dateInt = date.toDateInt();
    const category = params.category === 'all' ? 'all' : 'qldm';
    const scope = await ctx.scope();
    const customers = await this.fs.listCustomers();
    const listed = listCustomersAt(customers, dateInt, ctx.clock, { scope, qldmOnly: category === 'qldm' });
    const snapshot = (await this.fs.getDanhMucSnapshot(dateInt)) ?? [];
    const snap = new Map(snapshot.map((s) => [s.clientId, s]));

    // mốc TWR = ngày bắt đầu HĐ hiện hành (getCurrentContract)
    const anchors = listed
      .map((l) => {
        const k = selectContractForQldm(l.customer.contracts, dateInt, ctx.clock);
        return k && l.depositAccountCode
          ? { clientId: l.depositAccountCode, dateInt: legacyLocalDateInt(k.startingDate, ctx.clock) }
          : null;
      })
      .filter((x): x is { clientId: string; dateInt: number } => x !== null);
    const anchorTwr = new Map((await this.fs.findTwrAt(anchors)).map((t) => [t.clientId, t.values.twr]));

    const rows: ReportRow[] = [];
    for (const l of listed) {
      const c = l.customer;
      // finsupport main: chỉ HĐ đã có endingDate VÀ bắt đầu ≤ ngày báo cáo (new Date(startingDate) <= new Date('YYYY-MM-DD'))
      const reportMs = Date.parse(`${date.iso}T00:00:00Z`);
      const contracts = c.contracts.filter(
        (k) => k.endingDate !== null && (k.startingDate === null ? 0 : new Date(k.startingDate).getTime()) <= reportMs,
      );
      const start = l.activeContract?.startingDate ?? null;
      const few = contracts.length <= 1;
      const cap = computeDanhMucCapital({
        customerCode: c.customerCode,
        contracts,
        activeStartingDate: start,
        allCashFlowsUpTo: few
          ? await this.fs.listCashFlows({ customerCode: c.customerCode, toDateInt: dateInt, order: 'natural' })
          : [],
        lastNewNav: few ? null : await this.fs.findLastSubmittedNav({ customerCode: c.customerCode }, dateInt, 'lt'),
        capitalFlowsSinceStart: few
          ? []
          : await this.fs.listCashFlows({
              customerCode: c.customerCode,
              fromDateInt: legacyLocalDateInt(start, ctx.clock),
              toDateInt: dateInt,
              expenseCodes: CAPITAL_EXPENSE_CODES,
              order: 'natural',
            }),
        clock: ctx.clock,
      });
      const s = l.depositAccountCode ? snap.get(l.depositAccountCode) : undefined;
      const v = s?.values ?? {};
      rows.push({
        customerCode: c.customerCode,
        customerName: c.customerName,
        clientId: l.depositAccountCode,
        productType: l.activeContract?.productType ?? null,
        startingDate: start ? isoOfInt(legacyLocalDateInt(start, ctx.clock)) : null,
        endingDate: l.activeContract?.endingDate
          ? isoOfInt(legacyLocalDateInt(l.activeContract.endingDate, ctx.clock))
          : null,
        contractHWM: m6(cap.contractHWM),
        commitedCapital: cap.commitedCapital ? m6(cap.commitedCapital) : null,
        currentCapital: cap.currentCapital ? m6(cap.currentCapital) : null,
        nav: money(v.nav),
        stockValue: money(v.stockValue),
        cashValue: money(v.cashValue),
        cb: money(v.cb),
        managementFee: money(v.managementFee),
        performanceFee: money(v.performanceFee),
        twr:
          l.depositAccountCode && s && inScope(scope, l.depositAccountCode)
            ? twrSinceAnchor(v.twr, anchorTwr.get(l.depositAccountCode))
            : null,
      });
    }
    rows.sort((a, b) => String(a.customerName).localeCompare(String(b.customerName)));
    const moneyKeys = [
      'contractHWM',
      'commitedCapital',
      'currentCapital',
      'nav',
      'stockValue',
      'cashValue',
      'cb',
      'managementFee',
      'performanceFee',
    ];
    return result(
      this.definition,
      { date: date.iso, category },
      [
        {
          key: 'summary',
          title: 'Danh mục khách hàng',
          columns: [
            col('customerCode', 'Mã KH'),
            col('customerName', 'Tên khách hàng'),
            col('clientId', 'TK lưu ký'),
            col('productType', 'Sản phẩm'),
            col('startingDate', 'Bắt đầu HĐ', 'date'),
            col('endingDate', 'Kết thúc HĐ', 'date'),
            col('contractHWM', 'HWM', 'money'),
            col('commitedCapital', 'Vốn cam kết', 'money'),
            col('currentCapital', 'Vốn hiện tại', 'money'),
            col('nav', 'NAV', 'money'),
            col('stockValue', 'Giá trị CP', 'money'),
            col('cashValue', 'Tiền', 'money'),
            col('cb', 'Số dư tiền (CB)', 'money'),
            col('managementFee', 'Phí QL', 'money'),
            col('performanceFee', 'Phí hiệu suất', 'money'),
            col('twr', 'TWR từ đầu HĐ', 'percent', 2),
          ],
          rows,
          totals: sumRows(rows, moneyKeys, { customerName: 'TỔNG' }),
        },
      ],
      {
        subtitle: `Ngày ${date.iso}`,
        warnings: snapshot.length
          ? []
          : ['Chưa có snapshot danh mục (tcam_qlts_report_data) cho ngày này: NAV/phí/TWR để trống.'],
      },
    );
  }
}

/** Q5 – NAV khách hàng theo ngày */
@Injectable()
export class TcamNavsReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.navs',
    code: 'Q5',
    fund: 'TCAM-QLDM',
    title: 'NAV khách hàng theo ngày',
    description: 'Port getNavs (/tcam/group/getNavs): NAV, giá trị CP, tiền của khách Active trong phạm vi truy cập.',
    legacyRoutes: ['GET /tcam/group/getNavs'],
    params: [P_DATE],
    exports: ['xlsx', 'pdf'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort) {}

  async run(params: ReportParams, ctx: ReportContext) {
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const scope = await ctx.scope();
    const [navs, customers] = await Promise.all([this.fs.listNavsByDate(date.toDateInt()), this.fs.listCustomers()]);
    // finsupport: Customer.findOne({ depositAccountCode: item.client_id, status: 'Active' })
    const active = new Map(
      customers
        .filter((c) => c.status === 'Active' && c.depositAccountCode)
        .map((c) => [c.depositAccountCode as string, c]),
    );
    const rows: ReportRow[] = navs
      .filter((n) => inScope(scope, n.clientId))
      .flatMap((n) => {
        const c = active.get(n.clientId);
        if (!c) return [];
        return [
          {
            customerCode: c.customerCode,
            customerName: c.customerName,
            clientId: n.clientId,
            bankAccountNo: c.bankAccountNo,
            nav: m6(Money.of(n.nav)),
            stockValue: m6(Money.of(n.stockValue)),
            cashValue: m6(Money.of(n.cashValue)),
            newNav: n.newNav ? m6(Money.of(n.newNav)) : null,
          },
        ];
      });
    return result(
      this.definition,
      { date: date.iso },
      [
        {
          key: 'navs',
          title: 'NAV',
          columns: [
            col('customerCode', 'Mã KH'),
            col('customerName', 'Tên khách hàng'),
            col('clientId', 'TK lưu ký'),
            col('bankAccountNo', 'TK ngân hàng'),
            col('nav', 'NAV', 'money'),
            col('stockValue', 'Giá trị CP', 'money'),
            col('cashValue', 'Tiền', 'money'),
            col('newNav', 'NAV mới (chốt sổ)', 'money'),
          ],
          rows,
          totals: sumRows(rows, ['nav', 'stockValue', 'cashValue'], { customerName: 'TỔNG' }),
        },
      ],
      { subtitle: `Ngày ${date.iso}` },
    );
  }
}

/** Q6 – TWR */
@Injectable()
export class TcamTwrReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.twr',
    code: 'Q6',
    fund: 'TCAM-QLDM',
    title: 'TWR khách hàng / nhóm / toàn TCAM so với VN-Index',
    description: 'Port getAllTwrByCustomer + enrichTwrWithVnindexRaw (/tcam/customer/twr/all).',
    legacyRoutes: ['GET /tcam/customer/twr/all'],
    params: [{ key: 'clientId', label: 'TK lưu ký / tên nhóm / TCAM (trống = mọi khách)', type: 'text' }, P_FROM, P_TO],
    exports: ['xlsx', 'pdf'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort) {}

  async run(params: ReportParams, ctx: ReportContext) {
    const to = parseDate(params.toDate, 'Đến ngày', ctx.clock.today);
    const from = params.fromDate ? parseDate(params.fromDate, 'Từ ngày') : null;
    const clientId = optionalText(params, 'clientId');
    const scope = await ctx.scope();
    const toInt = to.toDateInt();
    const customers = await this.fs.listCustomers();
    const series: { clientId: string; start: number }[] = [];
    if (clientId) {
      const groups = await this.fs.listGroupNames();
      if (clientId === 'TCAM' || clientId === 'EXCLUDED_TCSC' || groups.includes(clientId)) {
        if (scope.kind !== 'all') throw new ReportParamError('Chỉ admin xem TWR nhóm/toàn TCAM');
        series.push({
          clientId,
          start: from?.toDateInt() ?? BusinessDate.parse(`${ctx.clock.today.iso.slice(0, 4)}-01-01`).toDateInt(),
        });
      } else {
        const l = listCustomersAt(customers, toInt, ctx.clock, { scope, qldmOnly: false }).find(
          (x) => x.depositAccountCode === clientId,
        );
        if (!l)
          return result(this.definition, { clientId, toDate: to.iso }, [], {
            warnings: ['Không tìm thấy khách hàng (hoặc ngoài phạm vi truy cập)'],
          });
        series.push({
          clientId,
          start: from?.toDateInt() ?? legacyLocalDateInt(l.activeContract?.startingDate ?? null, ctx.clock),
        });
      }
    } else {
      for (const l of listCustomersAt(customers, toInt, ctx.clock, { scope, qldmOnly: false })) {
        if (!l.depositAccountCode) continue;
        series.push({
          clientId: l.depositAccountCode,
          start: from?.toDateInt() ?? legacyLocalDateInt(l.activeContract?.startingDate ?? null, ctx.clock),
        });
      }
    }
    const all: LegacyTwr[] = [];
    for (const s of series) all.push(...(await this.fs.listTwr(s.clientId, s.start, toInt)));
    const minDate = Math.min(toInt, ...all.map((t) => t.dateInt));
    const enriched = enrichTwrWithIndex(all, await this.fs.listIndex('VNINDEX', minDate, toInt));
    const keys = [...new Set(enriched.flatMap((e) => Object.keys(e.values)))].filter((k) => k !== 'client_id');
    const pct = new Set(['twr', 'vnindex', 'twr_nav', 'interest']);
    const columns: ReportColumn[] = [
      col('clientId', 'TK / nhóm'),
      col('date', 'Ngày', 'date'),
      ...keys.map((k) => col(k, k, 'decimal', pct.has(k) ? 6 : 2)),
    ];
    const rows = enriched.map((e) => ({ clientId: e.clientId, date: isoOfInt(e.dateInt), ...e.values }));
    return result(
      this.definition,
      { ...(clientId ? { clientId } : {}), ...(from ? { fromDate: from.iso } : {}), toDate: to.iso },
      [{ key: 'twr', title: 'TWR', columns, rows }],
    );
  }
}

/** Q7 – Vốn hiện tại theo thời gian */
@Injectable()
export class TcamCurrentCapitalReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.current-capital',
    code: 'Q7',
    fund: 'TCAM-QLDM',
    title: 'Tổng vốn hiện tại theo ngày',
    description: 'Port getCurrentCapital (/tcam/getCurrentCapital).',
    legacyRoutes: ['GET /tcam/getCurrentCapital'],
    params: [{ ...P_FROM, required: true }, P_TO],
    exports: ['xlsx', 'pdf'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort) {}

  async run(params: ReportParams, ctx: ReportContext) {
    const from = parseDate(params.fromDate, 'Từ ngày');
    const to = parseDate(params.toDate, 'Đến ngày', ctx.clock.today);
    const data = await this.fs.listCurrentCapital(from.toDateInt(), to.toDateInt());
    return result(this.definition, { fromDate: from.iso, toDate: to.iso }, [
      {
        key: 'capital',
        title: 'Vốn hiện tại',
        columns: [col('date', 'Ngày', 'date'), col('total', 'Tổng vốn hiện tại', 'money')],
        rows: data.map((d) => ({ date: isoOfInt(d.dateInt), total: m6(Money.of(d.total)) })),
      },
    ]);
  }
}

/** Q8 – Dòng tiền Bravo v2 */
@Injectable()
export class TcamCashflowReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.cashflow',
    code: 'Q8',
    fund: 'TCAM-QLDM',
    title: 'Dòng tiền khách hàng (Bravo cashflow v2)',
    description:
      'Port getCashflowReport (/tcam/cashflow-v2): lọc theo ngày, khách hàng, tài khoản, khoản mục; phân trang tối đa 200 dòng.',
    legacyRoutes: ['GET /tcam/cashflow-v2', 'GET /tcam/cashflow-v2/filter-options'],
    params: [
      P_FROM,
      { ...P_TO, required: false, default: undefined },
      P_CUSTOMER,
      { key: 'account', label: 'Tài khoản', type: 'text' },
      { key: 'expenseCatgCode', label: 'Khoản mục', type: 'text' },
      { key: 'page', label: 'Trang', type: 'int', default: '1' },
      { key: 'size', label: 'Số dòng/trang', type: 'int', default: '50' },
    ],
    exports: ['xlsx', 'pdf'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort) {}

  async run(params: ReportParams, ctx: ReportContext) {
    const from = params.fromDate ? parseDate(params.fromDate, 'Từ ngày') : undefined;
    const to = params.toDate ? parseDate(params.toDate, 'Đến ngày') : undefined;
    const size = parseIntParam(params.size, 50, 1, 200);
    let page = parseIntParam(params.page, 1, 1, 1_000_000);
    const scope = await ctx.scope();
    const customerCode = optionalText(params, 'customerCode');
    if (scope.kind !== 'all') {
      // finsupport không giới hạn route này theo GroupAccess; fundcore chỉ cho admin xem toàn bộ, user khác phải chọn KH trong phạm vi
      const c = customerCode ? await this.fs.findCustomer(customerCode) : null;
      if (!c || !customerInScope(c, scope)) {
        return result(this.definition, {}, [], { warnings: ['Chọn mã khách hàng trong phạm vi truy cập của bạn'] });
      }
    }
    const q = {
      ...(from ? { fromDateInt: from.toDateInt() } : {}),
      ...(to ? { toDateInt: to.toDateInt() } : {}),
      ...(customerCode ? { customerCode } : {}),
      ...(optionalText(params, 'account') ? { account: optionalText(params, 'account') as string } : {}),
      ...(optionalText(params, 'expenseCatgCode')
        ? { expenseCatgCode: optionalText(params, 'expenseCatgCode') as string }
        : {}),
    };
    const first = await this.fs.listCashFlowsV2({ ...q, page, size });
    const totalPage = Math.max(1, Math.ceil(first.total / size));
    const safe = Math.min(page, totalPage);
    const data = safe === page ? first : await this.fs.listCashFlowsV2({ ...q, page: safe, size });
    page = safe;
    const rows = data.rows.map((r) => ({
      date: isoOfInt(r.dateInt),
      docDate: r.docDate ? isoOfInt(legacyLocalDateInt(r.docDate, ctx.clock)) : null,
      customerCode: r.customerCode,
      customerName: r.customerName,
      account: (r.extra.Account as string | undefined) ?? null,
      expenseCatgCode: (r.extra.ExpenseCatgCode as string | undefined) ?? r.expenseCode,
      description: (r.extra.Description as string | undefined) ?? null,
      amount: m6(Money.of(r.amount)),
    }));
    return result(
      this.definition,
      {
        ...Object.fromEntries(Object.entries(q).map(([k, v]) => [k, String(v)])),
        page: String(page),
        size: String(size),
      },
      [
        {
          key: 'cashflow',
          title: `Trang ${page}/${totalPage} · ${data.total} bản ghi`,
          columns: [
            col('date', 'Ngày', 'date'),
            col('docDate', 'Ngày CT', 'date'),
            col('customerCode', 'Mã KH'),
            col('customerName', 'Tên KH'),
            col('account', 'Tài khoản'),
            col('expenseCatgCode', 'Khoản mục'),
            col('description', 'Diễn giải'),
            col('amount', 'Số tiền', 'money'),
          ],
          rows,
          totals: sumRows(rows, ['amount'], { customerName: 'TỔNG TRANG' }),
        },
      ],
    );
  }
}
