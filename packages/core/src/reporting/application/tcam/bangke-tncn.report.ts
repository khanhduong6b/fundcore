import { Decimal } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import { FINSUPPORT_READ_PORT, type FinsupportReadPort } from '../../../integration';
import { inScope } from '../../domain/customer-scope';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import { listCustomersAt } from '../../domain/tcam/customer-list';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseIntParam, result } from '../report-kit';

const D = (v: string | null | undefined) => new Decimal(v ?? '0');
const pad2 = (n: number) => String(n).padStart(2, '0');

/** Q18 – Bảng kê thuế TNCN (PS2). Email gửi ra ngoài: ngoài phạm vi. */
@Injectable()
export class TcamBangKeTncnReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.bangke-tncn',
    code: 'Q18',
    fund: 'TCAM-QLDM',
    title: 'Bảng kê thuế TNCN khách hàng ủy thác',
    description:
      'Port getBangKeTNCN: PS2 trong tháng; NB701 → thuế chuyển nhượng; NB703/NB705 → thuế đầu tư. Không gửi email.',
    legacyRoutes: ['GET /tcam/bangke-tncn'],
    params: [
      { key: 'month', label: 'Tháng', type: 'int', required: true },
      { key: 'year', label: 'Năm', type: 'int', required: true },
    ],
    exports: ['xlsx', 'pdf'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const month = parseIntParam(params.month, 0, 1, 12);
    const year = parseIntParam(params.year, 0, 2000, 2100);
    if (!month || !year) throw new ReportParamError('Thiếu tháng/năm hợp lệ');
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const fromDateInt = year * 10000 + month * 100 + 1;
    const toDateInt = year * 10000 + month * 100 + lastDay;
    const scope = await ctx.scope();
    const listed = listCustomersAt(await this.fs.listCustomers(), toDateInt, ctx.clock, {
      scope,
      qldmOnly: true,
    }).filter((c) => String(c.activeContract?.productType ?? '').toUpperCase() === 'PS2');
    const codes = new Set(
      listed.filter((c) => inScope(scope, c.customer.depositAccountCode)).map((c) => c.customer.customerCode),
    );
    const flows = codes.size
      ? await this.fs.listCashFlowsInRange({
          fromDateInt,
          toDateInt,
          expenseCodes: ['NB701', 'NB703', 'NB705'],
        })
      : [];
    const map = new Map<string, { section: string; code: string; name: string; amount: Decimal }>();
    const nameOf = new Map(listed.map((c) => [c.customer.customerCode, c.customer.customerName]));
    for (const f of flows) {
      if (!codes.has(f.customerCode)) continue;
      const section = f.expenseCode === 'NB701' ? 'transferTax' : 'investmentTax';
      const key = `${section}:${f.customerCode}`;
      const cur = map.get(key) ?? {
        section,
        code: f.customerCode,
        name: nameOf.get(f.customerCode) ?? '',
        amount: new Decimal(0),
      };
      cur.amount = cur.amount.plus(D(f.amount).abs());
      map.set(key, cur);
    }
    const rows = [...map.values()]
      .sort((a, b) => a.section.localeCompare(b.section) || a.code.localeCompare(b.code))
      .map((r) => ({
        section: r.section === 'transferTax' ? 'Thuế chuyển nhượng' : 'Thuế đầu tư',
        customerCode: r.code,
        customerName: r.name,
        amount: r.amount.toDecimalPlaces(0).toFixed(),
      }));
    const total = rows.reduce((a, r) => a.plus(r.amount), new Decimal(0));
    return result(
      this.definition,
      { month: String(month), year: String(year) },
      [
        {
          key: 'tncn',
          title: `Bảng kê thuế TNCN ${pad2(month)}/${year}`,
          columns: [
            col('section', 'Nhóm'),
            col('customerCode', 'Mã KH'),
            col('customerName', 'Tên KH'),
            col('amount', 'Số tiền', 'decimal', 0),
          ],
          rows: [...rows, { section: 'TỔNG', customerCode: '', customerName: '', amount: total.toFixed() }],
        },
      ],
      { notes: ['Email gửi bảng kê: ngoài phạm vi port'] },
    );
  }
}
