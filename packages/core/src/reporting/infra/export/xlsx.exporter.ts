import ExcelJS from 'exceljs';
import type { CellValue, ReportColumn, ReportResult } from '../../domain/report-model';

/** Định dạng số giống finsupport (downloadReportTransValueCTCK) */
export const NUMFMT_MONEY = '#,##0;[Red](#,##0);"-"';
export const NUMFMT_PERCENT = '0.00%';

/**
 * Chuyển ô báo cáo sang giá trị Excel. Excel lưu số dạng double nên đây là ranh giới trình bày
 * duy nhất được phép đổi DecimalString -> number (dữ liệu nghiệp vụ vẫn là Decimal).
 */
export function excelValue(v: CellValue | undefined, c: ReportColumn): ExcelJS.CellValue {
  if (v === null || v === undefined || v === '') return null;
  if (c.type === 'text') return String(v);
  if (c.type === 'date') {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v));
    return m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : String(v);
  }
  const n = Number(v);
  return Number.isFinite(n) ? n : String(v);
}

export function numFmtOf(c: ReportColumn): string | undefined {
  switch (c.type) {
    case 'money':
      return NUMFMT_MONEY;
    case 'percent':
      return c.scale === undefined ? NUMFMT_PERCENT : `0.${'0'.repeat(c.scale)}%`;
    case 'decimal':
    case 'ratio':
      return `#,##0.${'0'.repeat(c.scale ?? 4)}`;
    case 'int':
      return '#,##0';
    case 'date':
      return 'dd/mm/yyyy';
    default:
      return undefined;
  }
}

const sheetName = (s: string, used: Set<string>) => {
  let base = s.replace(/[\\/*?:[\]]/g, ' ').slice(0, 28) || 'Sheet';
  let n = 1;
  while (used.has(base)) base = `${base.slice(0, 25)}_${++n}`;
  used.add(base);
  return base;
};

/** Exporter Excel chung: mỗi bảng 1 sheet, tiêu đề + tham số + header + dữ liệu + dòng tổng */
export async function exportResultXlsx(r: ReportResult): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'fundcore';
  wb.created = new Date(r.generatedAt);
  const used = new Set<string>();
  const tables = r.tables.length ? r.tables : [{ key: 'empty', columns: [], rows: [] }];
  for (const t of tables) {
    const ws = wb.addWorksheet(sheetName(t.title ?? t.key, used));
    ws.addRow([`${r.code} · ${r.title}`]).font = { bold: true, size: 14 };
    if (r.subtitle) ws.addRow([r.subtitle]);
    if (t.title) ws.addRow([t.title]).font = { bold: true };
    ws.addRow([]);
    const header = ws.addRow(t.columns.map((c) => c.label));
    header.font = { bold: true };
    header.eachCell((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E1F2' } };
      cell.border = {
        top: { style: 'thin' },
        left: { style: 'thin' },
        bottom: { style: 'thin' },
        right: { style: 'thin' },
      };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    });
    const write = (row: Readonly<Record<string, CellValue>>, bold = false) => {
      const xr = ws.addRow(t.columns.map((c) => excelValue(row[c.key] ?? null, c)));
      t.columns.forEach((c, i) => {
        const cell = xr.getCell(i + 1);
        const fmt = numFmtOf(c);
        if (fmt) cell.numFmt = fmt;
        cell.border = {
          top: { style: 'thin' },
          left: { style: 'thin' },
          bottom: { style: 'thin' },
          right: { style: 'thin' },
        };
        if (bold) cell.font = { bold: true };
      });
    };
    for (const row of t.rows) write(row);
    if (t.totals) write(t.totals, true);
    t.columns.forEach((c, i) => {
      ws.getColumn(i + 1).width = c.type === 'text' ? 28 : 18;
    });
  }
  if (r.warnings.length || r.notes.length) {
    const ws = wb.addWorksheet(sheetName('Ghi chu', used));
    for (const w of r.warnings) ws.addRow([`Cảnh báo: ${w}`]);
    for (const n of r.notes) ws.addRow([n]);
    ws.getColumn(1).width = 120;
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
