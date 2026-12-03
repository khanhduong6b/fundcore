import { Money } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import { FINSUPPORT_READ_PORT, type FinsupportReadPort } from '../../../integration';
import { ALL_CUSTOMERS } from '../../domain/customer-scope';
import { legacyLocalDateInt } from '../../domain/legacy-date';
import type { ReportDefinition, ReportParams, ReportResult, ReportRow } from '../../domain/report-model';
import { listCustomersAt } from '../../domain/tcam/customer-list';
import {
  countByKey,
  largeTransactions,
  PCRT_EXCLUDED_CUSTOMERS,
  type PcrtStat,
  pcrtChanges,
} from '../../domain/tcam/pcrt';
import { loadTemplate, TEMPLATES, XLSX_CONTENT_TYPE } from '../../infra/export/templates';
import type { ExportedFile, ReportContext, ReportHandler } from '../report-handler';
import { col, isoOfInt, m6, parseDate, result } from '../report-kit';
import { P_TO } from './common';

const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const ratio = (v: number, total: number) => (total === 0 ? '0' : (v / total).toString());

/** Q10 – Báo cáo PCRT (phòng chống rửa tiền) */
@Injectable()
export class TcamPcrtReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.pcrt',
    code: 'Q10',
    fund: 'TCAM-QLDM',
    title: 'Báo cáo QLDM – Phòng chống rửa tiền (PCRT)',
    description:
      'Port getDataReportQLDM_PCRT + downloadReportQLDM_PCRT: số KH đầu/cuối kỳ, tăng/giảm, giao dịch > 400 triệu, STR.',
    legacyRoutes: ['GET /tcam/report/PCRT', 'GET /tcam/report/PCRT/download'],
    params: [
      { key: 'fromDate', label: 'Từ ngày', type: 'date', required: true },
      P_TO,
      { key: 'strValue', label: 'Số STR đã báo cáo', type: 'int', default: '0' },
    ],
    exports: ['xlsx', 'pdf'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const from = parseDate(params.fromDate, 'Từ ngày');
    const to = parseDate(params.toDate, 'Đến ngày', ctx.clock.today);
    if ((await ctx.scope()).kind !== 'all')
      return result(this.definition, {}, [], { warnings: ['Báo cáo PCRT chỉ dành cho admin (toàn bộ khách hàng)'] });
    const fromInt = from.toDateInt();
    const toInt = to.toDateInt();
    const all = (await this.fs.listCustomers()).filter(
      (c) => !(PCRT_EXCLUDED_CUSTOMERS as readonly string[]).includes(c.customerCode),
    );
    const pre = listCustomersAt(all, fromInt, ctx.clock, { scope: ALL_CUSTOMERS, qldmOnly: false });
    const curr = listCustomersAt(all, toInt, ctx.clock, { scope: ALL_CUSTOMERS, qldmOnly: false });
    const sPre = countByKey(pre.map((l) => l.customer));
    const sCurr = countByKey(curr.map((l) => l.customer));
    const ch = pcrtChanges(all, fromInt, toInt, ctx.clock);
    const flows = await this.fs.listCashFlowsInRange({
      fromDateInt: fromInt,
      toDateInt: toInt,
      expenseCodes: ['NB101', 'NB102', 'NB201'],
      excludeCustomerCodes: PCRT_EXCLUDED_CUSTOMERS,
    });
    const large = largeTransactions(flows);
    const strValue = Number.parseInt(params.strValue ?? '0', 10) || 0;
    const total = (s: PcrtStat) => s.CN_TN + s.CN_NN + s.TC_TN + s.TC_NN;
    const nCurr = total(sCurr);
    const line = (label: string, f: (s: PcrtStat) => number): ReportRow => ({
      label,
      pre: f(sPre),
      increase: f(ch.increaseStat),
      decrease: f(ch.decreaseStat),
      curr: f(sCurr),
      ratio: ratio(f(sCurr), nCurr),
    });
    const changeRows = (xs: typeof ch.increase) =>
      xs.map((x) => ({
        customerCode: x.customer.customerCode,
        customerName: x.customer.customerName,
        docNo: x.contract.docNo,
        docNoOrigin: x.docNoOrigin,
        productType: x.contract.productType,
        startingDate: x.contract.startingDate ? isoOfInt(legacyLocalDateInt(x.contract.startingDate, ctx.clock)) : null,
        finishedDate: x.contract.finishedDate ? isoOfInt(legacyLocalDateInt(x.contract.finishedDate, ctx.clock)) : null,
        group: x.key,
      }));
    const changeCols = [
      col('customerCode', 'Mã KH'),
      col('customerName', 'Tên KH'),
      col('docNo', 'Số HĐ'),
      col('docNoOrigin', 'HĐ gốc'),
      col('productType', 'Sản phẩm'),
      col('startingDate', 'Bắt đầu', 'date'),
      col('finishedDate', 'Kết thúc', 'date'),
      col('group', 'Nhóm'),
    ];
    return result(
      this.definition,
      { fromDate: from.iso, toDate: to.iso, strValue: String(strValue) },
      [
        {
          key: 'summary',
          title: 'Số lượng khách hàng',
          columns: [
            col('label', 'Số lượng KH'),
            col('pre', `Số liệu ${dmy(from.iso)}`, 'int'),
            col('increase', 'Tăng trong kỳ', 'int'),
            col('decrease', 'Giảm trong kỳ', 'int'),
            col('curr', `Số liệu ${dmy(to.iso)}`, 'int'),
            col('ratio', 'Tỷ trọng', 'percent', 2),
          ],
          rows: [
            line('Khách hàng cá nhân', (s) => s.CN_TN + s.CN_NN),
            line('  Trong nước', (s) => s.CN_TN),
            line('  Nước ngoài', (s) => s.CN_NN),
            line('Khách hàng tổ chức', (s) => s.TC_TN + s.TC_NN),
            line('  Trong nước', (s) => s.TC_TN),
            line('  Nước ngoài', (s) => s.TC_NN),
            line('TOTAL', total),
          ],
        },
        {
          key: 'other',
          title: 'Giao dịch lớn & STR',
          columns: [col('label', 'Chỉ tiêu'), col('value', 'Giá trị', 'int')],
          rows: [
            { label: 'Giao dịch trên 400 triệu', value: large.length },
            { label: 'STR đã báo cáo trong năm', value: strValue },
          ],
        },
        { key: 'increase', title: 'KH tăng trong kỳ', columns: changeCols, rows: changeRows(ch.increase) },
        { key: 'decrease', title: 'KH giảm trong kỳ', columns: changeCols, rows: changeRows(ch.decrease) },
        {
          key: 'large',
          title: 'Giao dịch trên 400 triệu',
          columns: [
            col('date', 'Ngày', 'date'),
            col('customerCode', 'Mã KH'),
            col('expenseCode', 'Khoản mục'),
            col('amount', 'Số tiền', 'money'),
          ],
          rows: large.map((f) => ({
            date: isoOfInt(f.dateInt),
            customerCode: f.customerCode,
            expenseCode: f.expenseCode,
            amount: m6(Money.of(f.amount)),
          })),
        },
      ],
      {
        subtitle: `Kỳ báo cáo từ ${dmy(from.iso)} đến ${dmy(to.iso)}`,
        notes: [
          'Loại khách CN-10001 (dữ liệu ở Flex) như finsupport.',
          'Khác biệt D5: tăng/giảm phân loại CN/TC theo mã KH của khách nếu phần tử HĐ không có customer_code.',
        ],
      },
    );
  }

  /** Excel theo 'template_BC QLDM_PCRT.xlsx' (điền đúng các ô B4..F10, B12, B13, A1, B3, E3 như finsupport) */
  async exportXlsx(r: ReportResult): Promise<ExportedFile> {
    const wb = await loadTemplate(TEMPLATES.tcamPcrt);
    const ws = wb.getWorksheet('BC QLDM_PCRT');
    if (!ws) throw new Error('Template PCRT thiếu sheet BC QLDM_PCRT');
    const rows = r.tables.find((t) => t.key === 'summary')?.rows ?? [];
    rows.forEach((row, i) => {
      const n = 4 + i;
      ws.getCell(`B${n}`).value = Number(row.pre);
      ws.getCell(`C${n}`).value = Number(row.increase);
      ws.getCell(`D${n}`).value = Number(row.decrease);
      ws.getCell(`E${n}`).value = Number(row.curr);
      ws.getCell(`F${n}`).value = Number(row.ratio);
    });
    const other = r.tables.find((t) => t.key === 'other')?.rows ?? [];
    ws.getCell('B12').value = Number(other[0]?.value ?? 0);
    ws.getCell('B13').value = Number(other[1]?.value ?? 0);
    const f = dmy(r.params.fromDate ?? '');
    const t = dmy(r.params.toDate ?? '');
    ws.getCell('A1').value = `Kỳ báo cáo từ ${f} đến ${t}`;
    ws.getCell('B3').value = `Số liệu ${f}`;
    ws.getCell('E3').value = `Số liệu ${t}`;
    const di = (s: string) => s.replaceAll('-', '');
    return {
      filename: `${di(r.params.fromDate ?? '')}_${di(r.params.toDate ?? '')} BC QLDM_PCRT.xlsx`,
      contentType: XLSX_CONTENT_TYPE,
      body: Buffer.from(await wb.xlsx.writeBuffer()),
    };
  }
}
