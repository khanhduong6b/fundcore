import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { exportResultXlsx, formatCell, type ReportResult, renderResultHtml } from '../../src/reporting';

const r: ReportResult = {
  reportId: 'x.test',
  code: 'Q0',
  fund: 'TCAM-QLDM',
  title: 'Thử <xuất>',
  params: { date: '2026-12-03' },
  generatedAt: '2026-12-03T06:00:00.000Z',
  tables: [
    {
      key: 't',
      title: 'Bảng',
      columns: [
        { key: 'name', label: 'Tên', type: 'text' },
        { key: 'amt', label: 'Số tiền', type: 'money' },
        { key: 'pct', label: 'Tỷ trọng', type: 'percent', scale: 2 },
        { key: 'day', label: 'Ngày', type: 'date' },
      ],
      rows: [{ name: 'A', amt: '1234567.5', pct: '0.12345', day: '2026-12-03' }],
      totals: { name: 'TỔNG', amt: '1234567.5' },
    },
  ],
  notes: ['ghi chú'],
  warnings: [],
};

describe('định dạng & xuất file', () => {
  it('formatCell kiểu Việt Nam, không qua number', () => {
    expect(formatCell('1234567.5', { key: 'a', label: '', type: 'money' })).toBe('1.234.568');
    expect(formatCell('-0.4', { key: 'a', label: '', type: 'money' })).toBe('0');
    expect(formatCell('0.12345', { key: 'a', label: '', type: 'percent', scale: 2 })).toBe('12,35%');
    expect(formatCell('2026-12-03', { key: 'a', label: '', type: 'date' })).toBe('03/12/2026');
    expect(formatCell('123456789012345678901234.56', { key: 'a', label: '', type: 'money', scale: 2 })).toBe(
      '123.456.789.012.345.678.901.234,56',
    );
  });
  it('xlsx: header, ô số có numFmt finsupport, dòng tổng', async () => {
    const buf = await exportResultXlsx(r);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.getWorksheet('Bảng');
    expect(ws).toBeDefined();
    const header = ws?.getRow(4);
    expect(header?.getCell(2).value).toBe('Số tiền');
    expect(ws?.getRow(5).getCell(2).value).toBe(1234567.5);
    expect(ws?.getRow(5).getCell(2).numFmt).toBe('#,##0;[Red](#,##0);"-"');
    expect(ws?.getRow(6).getCell(1).value).toBe('TỔNG');
  });
  it('html cho PDF: escape và định dạng', () => {
    const html = renderResultHtml(r);
    expect(html).toContain('Thử &lt;xuất&gt;');
    expect(html).toContain('1.234.568');
  });
});
