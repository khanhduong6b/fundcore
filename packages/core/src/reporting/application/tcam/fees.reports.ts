import { Money } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import {
  FINSUPPORT_READ_PORT,
  type FinsupportReadPort,
  type LegacyCustomer,
  type LegacyStoredFee,
} from '../../../integration';
import { inScope } from '../../domain/customer-scope';
import type { ReportDefinition, ReportParams, ReportRow, ReportTable } from '../../domain/report-model';
import { listCustomersAt } from '../../domain/tcam/customer-list';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, d10, isoOfInt, m6, optionalText, parseDate, result } from '../report-kit';
import type { FeeRun } from '../tcam-fee.service';
import { TcamFeeService } from '../tcam-fee.service';

const DATE_PARAM = { key: 'date', label: 'Ngày', type: 'date', required: true, default: 'today' } as const;
const CUSTOMER_PARAM = { key: 'customerCode', label: 'Mã khách hàng (để trống = tất cả)', type: 'text' } as const;

const SUMMARY_COLUMNS = [
  col('customerCode', 'Mã KH'),
  col('customerName', 'Tên khách hàng'),
  col('clientId', 'TK lưu ký'),
  col('docNo', 'Số HĐ'),
  col('navDate', 'Ngày NAV', 'date'),
  col('nav', 'NAV', 'money'),
  col('totalDeposit', 'Tổng vốn', 'money'),
  col('totalProfit', 'Lợi nhuận', 'money'),
  col('profitHope', 'LN kỳ vọng', 'money'),
  col('excessProfit', 'LN vượt', 'money'),
  col('resultFee', 'Phí hiệu suất', 'money'),
  col('managementFee', 'Phí quản lý', 'money'),
  col('totalFee', 'Tổng phí', 'money'),
];

const STORED_COLUMNS = [
  col('storedTotalFee', 'Tổng phí (finsupport đã lưu)', 'money'),
  col('diffTotalFee', 'Chênh lệch', 'money'),
];

const LINE_COLUMNS = [
  col('expenseCode', 'Khoản mục'),
  col('docDate', 'Ngày chứng từ', 'date'),
  col('amount', 'Số tiền', 'money'),
  col('countDays', 'Số ngày', 'int'),
  col('horizon', 'Kỳ hạn (năm)', 'decimal', 6),
  col('profitsHopeRate', 'LS kỳ vọng', 'percent', 2),
  col('managementFeeRate', 'Tỷ lệ phí QL', 'percent', 2),
  col('resultsBonusRate', 'Tỷ lệ thưởng', 'percent', 2),
  col('profitHope', 'LN kỳ vọng', 'money'),
  col('managementFee', 'Phí quản lý', 'money'),
];

function summaryRow(run: FeeRun, clientId: string | null): Record<string, string | number | null> {
  const s = run.computation.summary;
  return {
    customerCode: run.customer.customerCode,
    customerName: run.customer.customerName,
    clientId,
    docNo: run.contract.docNo,
    navDate: isoOfInt(run.navDateInt),
    nav: m6(s.nav),
    totalDeposit: m6(s.totalDeposit),
    totalProfit: m6(s.totalProfit),
    profitHope: m6(s.profitHope),
    excessProfit: m6(s.excessProfit),
    resultFee: m6(s.resultFee),
    managementFee: m6(s.managementFee),
    totalFee: m6(s.totalFee),
  };
}

/** getFeeDetails: VonKyMoi lên đầu, giữ thứ tự còn lại */
function lineRows(run: FeeRun): ReportRow[] {
  const lines = [...run.computation.lines].sort((a, b) =>
    a.expenseCode === 'VonKyMoi' && b.expenseCode !== 'VonKyMoi'
      ? -1
      : b.expenseCode === 'VonKyMoi' && a.expenseCode !== 'VonKyMoi'
        ? 1
        : 0,
  );
  return lines.map((l) => ({
    expenseCode: l.expenseCode,
    docDate: l.docDate?.iso ?? null,
    amount: m6(l.amount),
    countDays: l.countDays,
    horizon: l.horizon ? d10(l.horizon) : null,
    profitsHopeRate: d10(run.rates.profitsHopeRate),
    managementFeeRate: d10(run.rates.managementFeeRate),
    resultsBonusRate: d10(run.rates.resultsBonusRate),
    profitHope: m6(l.profitHope),
    managementFee: m6(l.managementFee),
  }));
}

function totalsOf(rows: readonly ReportRow[], keys: readonly string[], label: Record<string, string>): ReportRow {
  const out: Record<string, string> = { ...label };
  for (const k of keys) out[k] = Money.sum(rows.map((r) => Money.of(String(r[k] ?? '0')))).toString();
  return out;
}

const customerInScope = (c: LegacyCustomer, scope: Awaited<ReturnType<ReportContext['scope']>>) =>
  scope.kind === 'all' ||
  inScope(scope, c.depositAccountCode) ||
  c.contracts.some((k) => inScope(scope, k.depositAccountCode));

abstract class FeeReportBase implements ReportHandler {
  abstract readonly definition: ReportDefinition;
  protected abstract readonly kind: 'fee' | 'presumed';
  constructor(
    protected readonly fs: FinsupportReadPort,
    protected readonly fees: TcamFeeService,
  ) {}

  protected abstract compute(c: LegacyCustomer, dateInt: number, ctx: ReportContext): Promise<FeeRun | null>;

  async run(params: ReportParams, ctx: ReportContext) {
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const dateInt = date.toDateInt();
    const code = optionalText(params, 'customerCode');
    const scope = await ctx.scope();
    // job finsupport: Customer.find({ status: 'Active' })
    const all = code ? [await this.fs.findCustomer(code)] : await this.fs.listCustomers();
    const customers = all.filter((c): c is LegacyCustomer => !!c && c.status === 'Active' && customerInScope(c, scope));
    const stored = await this.fs.listStoredFees(this.kind, { dateInt, ...(code ? { customerCode: code } : {}) });
    const storedBy = new Map<string, LegacyStoredFee>();
    for (const s of stored) storedBy.set(s.customerCode ?? s.clientId ?? '', s);

    const rows: ReportRow[] = [];
    const warnings: string[] = [];
    let detail: FeeRun | null = null;
    for (const c of customers) {
      const run = await this.compute(c, dateInt, ctx);
      if (!run) continue;
      if (run.computation.incomplete)
        warnings.push(`${c.customerCode}: thiếu ngày chứng từ/ngày kết thúc HĐ – finsupport cho kết quả NaN`);
      const row = summaryRow(run, c.depositAccountCode);
      const st =
        storedBy.get(c.customerCode) ?? (c.depositAccountCode ? storedBy.get(c.depositAccountCode) : undefined);
      const storedTotal = st?.values.totalFee;
      rows.push({
        ...row,
        storedTotalFee: storedTotal ?? null,
        diffTotalFee:
          storedTotal !== undefined ? Money.of(String(row.totalFee)).minus(Money.of(storedTotal)).toString() : null,
      });
      if (code) detail = run;
    }
    rows.sort((a, b) => String(a.customerName).localeCompare(String(b.customerName), 'vi'));
    const moneyKeys = [
      'nav',
      'totalDeposit',
      'totalProfit',
      'profitHope',
      'excessProfit',
      'resultFee',
      'managementFee',
      'totalFee',
    ];
    const tables: ReportTable[] = [
      {
        key: 'summary',
        title: 'Tổng hợp theo khách hàng',
        columns: [...SUMMARY_COLUMNS, ...STORED_COLUMNS],
        rows,
        totals: rows.length ? totalsOf(rows, moneyKeys, { customerName: 'TỔNG' }) : undefined,
      } as ReportTable,
    ];
    if (detail) {
      tables.push({
        key: 'lines',
        title: `Chi tiết dòng vốn – ${detail.customer.customerCode}`,
        columns: LINE_COLUMNS,
        rows: lineRows(detail),
      });
    }
    return result(this.definition, { date: date.iso, ...(code ? { customerCode: code } : {}) }, tables, {
      subtitle: `Ngày ${date.iso}`,
      warnings,
      notes: [
        'Số liệu được fundcore tính lại bằng Decimal theo đúng công thức finsupport; cột "đã lưu" đọc từ job finsupport để đối soát.',
        'Phí QL chỉ được tính khi lợi nhuận > 80% lợi nhuận kỳ vọng; phí hiệu suất = max(LN vượt × tỷ lệ thưởng, 0).',
      ],
    });
  }
}

@Injectable()
export class TcamFeesReport extends FeeReportBase {
  protected readonly kind = 'fee' as const;
  readonly definition: ReportDefinition = {
    id: 'tcam.fees',
    code: 'Q2',
    fund: 'TCAM-QLDM',
    title: 'Phí quản lý & thưởng hiệu suất (theo ngày)',
    description:
      'Port calculateFees + /tcam/fee/details: tính lại phí từng khách hàng và đối chiếu với số finsupport đã lưu.',
    legacyRoutes: ['GET /tcam/fee/details', 'job jobSaveCustomerFee'],
    params: [DATE_PARAM, CUSTOMER_PARAM],
    exports: ['xlsx', 'pdf'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) fs: FinsupportReadPort, fees: TcamFeeService) {
    super(fs, fees);
  }
  protected compute(c: LegacyCustomer, dateInt: number, ctx: ReportContext) {
    return this.fees.actual(c, dateInt, ctx.clock);
  }
}

@Injectable()
export class TcamPresumedFeesReport extends FeeReportBase {
  protected readonly kind = 'presumed' as const;
  readonly definition: ReportDefinition = {
    id: 'tcam.presumed-fees',
    code: 'Q3',
    fund: 'TCAM-QLDM',
    title: 'Phí giả định đến ngày kết thúc hợp đồng',
    description:
      'Port calculatePresumedFees + /tcam/presumedFee/details (profitHope làm tròn từng dòng như finsupport).',
    legacyRoutes: ['GET /tcam/presumedFee/details', 'job jobSaveCustomerPresumedFee'],
    params: [DATE_PARAM, CUSTOMER_PARAM],
    exports: ['xlsx', 'pdf'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) fs: FinsupportReadPort, fees: TcamFeeService) {
    super(fs, fees);
  }
  protected compute(c: LegacyCustomer, dateInt: number, ctx: ReportContext) {
    return this.fees.presumed(c, dateInt, ctx.clock);
  }
}

@Injectable()
export class TcamQldmFeeReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.fee-qldm',
    code: 'Q4',
    fund: 'TCAM-QLDM',
    title: 'Phí tại kỳ chốt sổ (NAV mới sau phí)',
    description:
      'Port getDataFeeQLDM (POST /tcam/qldm/dataFee) + getFeeDetailQLDM: phí khi chốt sổ, cộng NB607 cùng ngày, NAV mới = NAV − tổng phí.',
    legacyRoutes: ['POST /tcam/qldm/dataFee', 'GET /tcam/qldm/feeDetail'],
    params: [DATE_PARAM, CUSTOMER_PARAM],
    exports: ['xlsx', 'pdf'],
    sources: ['FINSUPPORT'],
  };
  constructor(
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
    private readonly fees: TcamFeeService,
  ) {}

  async run(params: ReportParams, ctx: ReportContext) {
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const dateInt = date.toDateInt();
    const code = optionalText(params, 'customerCode');
    const scope = await ctx.scope();
    const codes = code
      ? [code]
      : listCustomersAt(await this.fs.listCustomers(), dateInt, ctx.clock, { scope, qldmOnly: true }).map(
          (l) => l.customer.customerCode,
        );
    const rows: ReportRow[] = [];
    let detail: FeeRun | null = null;
    for (const cc of codes) {
      const run = await this.fees.qldm(cc, dateInt, ctx.clock);
      if (!run || !customerInScope(run.customer, scope)) continue;
      rows.push({
        ...summaryRow(run, run.contract.depositAccountCode ?? run.customer.depositAccountCode),
        nb607: m6(run.nb607),
        newNav: m6(run.newNav),
        lastSubmitDate: isoOfInt(run.lastSubmitDateInt),
        profitsHopeRate: d10(run.rates.profitsHopeRate),
        managementFeeRate: d10(run.rates.managementFeeRate),
        resultsBonusRate: d10(run.rates.resultsBonusRate),
      });
      if (code) detail = run;
    }
    const tables: ReportTable[] = [
      {
        key: 'summary',
        title: 'Phí chốt sổ',
        columns: [
          ...SUMMARY_COLUMNS,
          col('nb607', 'NB607 cùng ngày', 'money'),
          col('newNav', 'NAV mới', 'money'),
          col('lastSubmitDate', 'Chốt sổ gần nhất', 'date'),
          col('profitsHopeRate', 'LS kỳ vọng', 'percent', 2),
          col('managementFeeRate', 'Tỷ lệ phí QL', 'percent', 2),
          col('resultsBonusRate', 'Tỷ lệ thưởng', 'percent', 2),
        ],
        rows,
      },
    ];
    if (detail)
      tables.push({
        key: 'lines',
        title: `Chi tiết dòng vốn – ${detail.customer.customerCode}`,
        columns: LINE_COLUMNS,
        rows: lineRows(detail),
      });
    return result(this.definition, { date: date.iso, ...(code ? { customerCode: code } : {}) }, tables, {
      subtitle: `Ngày chốt ${date.iso}`,
      notes: [
        'Có lần chốt trước: dòng vốn từ ngày chốt trước + dòng NB101 tổng hợp = round(NAV mới lần trước) tại ngày hiệu lực HĐ.',
      ],
    });
  }
}
