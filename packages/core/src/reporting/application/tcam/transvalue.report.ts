import { Inject, Injectable } from '@nestjs/common';
import type ExcelJS from 'exceljs';
import {
  BRAVO_READ_PORT,
  type BravoReadPort,
  FINSUPPORT_READ_PORT,
  type FinsupportReadPort,
} from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import { aggregateTransValue } from '../../domain/tcam/transvalue';
import { loadTemplate, TEMPLATES, THIN_BORDER, XLSX_CONTENT_TYPE } from '../../infra/export/templates';
import { excelValue, NUMFMT_MONEY } from '../../infra/export/xlsx.exporter';
import type { ExportedFile, ReportContext, ReportHandler } from '../report-handler';
import { col, d10, m6, parseDate, result } from '../report-kit';
import { P_TO } from './common';

const MONEY = { key: 'x', label: '', type: 'money' } as const;

/** Q9 – Thống kê giao dịch theo CTCK + cảnh báo vượt ngưỡng */
@Injectable()
export class TcamTotalTransValueReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.total-transvalue',
    code: 'Q9',
    fund: 'TCAM-QLDM',
    title: 'Thống kê giao dịch theo công ty chứng khoán',
    description:
      'Port getTotalTransValueCTCK + downloadReportTransValueCTCK: Bravo vB30VSD (BranchCode TCAM), ngưỡng tỷ trọng từ finsupport.',
    legacyRoutes: ['GET /cfo/tcam/total-transvalue', 'GET /cfo/tcam/download/total-transvalue'],
    params: [{ key: 'fromDate', label: 'Từ ngày', type: 'date', required: true }, P_TO],
    exports: ['xlsx', 'pdf'],
    sources: ['BRAVO', 'FINSUPPORT'],
  };
  constructor(
    @Inject(BRAVO_READ_PORT) private readonly bravo: BravoReadPort,
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
  ) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const from = parseDate(params.fromDate, 'Từ ngày');
    const to = parseDate(params.toDate, 'Đến ngày', ctx.clock.today);
    const [trades, thresholds] = await Promise.all([
      this.bravo.getVsdTrades(from.iso, to.iso),
      this.fs.getTransValueThresholds(),
    ]);
    const agg = aggregateTransValue(trades, thresholds);
    return result(
      this.definition,
      { fromDate: from.iso, toDate: to.iso },
      [
        {
          key: 'summary',
          title: 'Thống kê',
          columns: [
            col('securityCode', 'CTCK'),
            col('paymentAmount', 'Tổng giá trị GD (VND)', 'money'),
            col('ratio', 'Tỷ trọng (%)', 'percent', 2),
            col('threshold', 'Ngưỡng (%)', 'decimal', 2),
            col('status', 'Cảnh báo'),
          ],
          rows: agg.rows.map((r) => ({
            securityCode: r.securityCode,
            paymentAmount: m6(r.paymentAmount),
            ratio: d10(r.ratio),
            threshold: r.threshold ? r.threshold.toFixed() : null,
            status: r.status,
          })),
          totals: { securityCode: 'TỔNG', paymentAmount: m6(agg.total), ratio: '1', status: '' },
        },
        {
          key: 'detail',
          title: 'Chi tiết',
          columns: [
            col('transDate', 'Ngày giao dịch', 'date'),
            col('paymentDate', 'Ngày thanh toán', 'date'),
            col('itemCode', 'Mã chứng khoán'),
            col('quantity', 'Khối lượng', 'money'),
            col('unitCost', 'Giá khớp', 'money'),
            col('amount', 'Thành tiền', 'money'),
            col('securityCode', 'Công ty chứng khoán'),
          ],
          rows: trades.map((t) => ({ ...t })),
          totals: { transDate: null, itemCode: 'TOTAL', amount: m6(agg.total) },
        },
      ],
      { subtitle: `${from.iso} → ${to.iso}` },
    );
  }

  /** Excel theo template 'template_QLDM_THỐNG KÊ GIAO DỊCH.xlsx' như finsupport */
  async exportXlsx(r: ReportResult): Promise<ExportedFile> {
    const wb = await loadTemplate(TEMPLATES.tcamThongKeGiaoDich);
    const sheetTk = wb.getWorksheet('Thong ke');
    const sheetDetail = wb.getWorksheet('Detail');
    if (!sheetTk || !sheetDetail) throw new Error('Template thống kê giao dịch thiếu sheet');
    const summary = r.tables[0];
    const detail = r.tables[1];
    const fmtNum = (cell: ExcelJS.Cell) => {
      cell.numFmt = NUMFMT_MONEY;
      const n = Number(cell.value);
      if (n < 0) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFC7CE' } };
      cell.alignment =
        n === 0 ? { horizontal: 'center', vertical: 'middle', wrapText: true } : { vertical: 'middle', wrapText: true };
    };
    const styleTk = (row: ExcelJS.Row, bold = false) => {
      row.height = 16;
      row.eachCell({ includeEmpty: true }, (cell, n) => {
        cell.border = THIN_BORDER;
        cell.font = { name: 'Aptos Narrow', size: 12, bold };
        if (n === 1) cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
        else if (n === 3) {
          cell.alignment = { vertical: 'middle', wrapText: true };
          cell.numFmt = '0.00%';
        } else fmtNum(cell);
        if (bold) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } };
      });
    };
    let idx = 2;
    for (const x of summary?.rows ?? []) {
      styleTk(
        sheetTk.insertRow(idx++, [
          x.securityCode,
          excelValue(x.paymentAmount, MONEY),
          excelValue(x.ratio, MONEY),
          x.status,
        ]),
      );
    }
    styleTk(sheetTk.insertRow(idx, ['TỔNG', excelValue(summary?.totals?.paymentAmount ?? '0', MONEY), 1, '']), true);

    let di = 3;
    for (const d of detail?.rows ?? []) {
      const row = sheetDetail.insertRow(di++, [
        d.transDate,
        d.paymentDate,
        d.itemCode,
        excelValue(d.quantity, MONEY),
        excelValue(d.unitCost, MONEY),
        excelValue(d.amount, MONEY),
        d.securityCode,
      ]);
      row.height = 16;
      row.eachCell({ includeEmpty: true }, (cell, n) => {
        cell.border = THIN_BORDER;
        cell.font = { name: 'Aptos Narrow', size: 12 };
        if ([1, 2, 3, 7].includes(n)) cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        else fmtNum(cell);
      });
    }
    const toDate = r.params.toDate ?? '';
    sheetDetail.getCell('A1').value = `THỐNG KÊ GIAO DỊCH CÁC CÔNG TY CHỨNG KHOÁN  NĂM ${toDate.slice(0, 4)}`;
    const total = sheetDetail.getCell(`F${di}`);
    total.value = excelValue(summary?.totals?.paymentAmount ?? '0', MONEY);
    total.numFmt = NUMFMT_MONEY;
    return {
      filename: `TCAM_QLDM_THỐNG KÊ GIAO DỊCH NGÀY ${toDate}.xlsx`,
      contentType: XLSX_CONTENT_TYPE,
      body: Buffer.from(await wb.xlsx.writeBuffer()),
    };
  }
}
