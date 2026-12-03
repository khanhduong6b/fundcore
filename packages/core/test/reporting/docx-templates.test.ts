import PizZip from 'pizzip';
import { describe, expect, it } from 'vitest';
import { bchdWordData } from '../../src/reporting/application/tcam/bchd.report';
import type { ReportResult } from '../../src/reporting/domain/report-model';
import { renderDocx, viNumber } from '../../src/reporting/infra/export/docx';
import { TEMPLATES } from '../../src/reporting/infra/export/templates';

const textOf = (buf: Buffer) =>
  new PizZip(buf)
    .file('word/document.xml')
    ?.asText()
    .replace(/<[^>]+>/g, '') ?? '';

const ksnb = {
  tables: [
    {
      key: 'table1',
      rows: [
        { key: 'quyTCIF', value: '50000000000' },
        { key: 'chiPhiQl', value: '1234567.456' },
        { key: 'slCCQLuuHanh', value: null },
      ],
    },
    {
      key: 'table2',
      rows: [
        { contracts: '2', marketValue: '100', fee: '10', feeLuyKe: '30' },
        { contracts: '1', marketValue: '50', fee: '5', feeLuyKe: '15' },
        { contracts: '0', marketValue: '0', fee: '0', feeLuyKe: '0' },
        { contracts: '1', marketValue: '7', fee: '1', feeLuyKe: '2' },
      ],
    },
  ],
} as unknown as ReportResult;

describe('Word templates (đã làm sạch)', () => {
  it('viNumber: định dạng #.###,## và 0 → "-"', () => {
    expect(viNumber('1234567.456')).toBe('1.234.567,46');
    expect(viNumber('-1000')).toBe('-1.000');
    expect(viNumber('0')).toBe('-');
    expect(viNumber(null)).toBe('-');
  });

  it('C6: render BCHĐ – điền bảng 1/2, người ký từ cấu hình, không còn tag', () => {
    const data = {
      ...bchdWordData(ksnb, 'Tháng 11 năm 2026', 2026, 11),
      nguoiLap: 'NGƯỜI LẬP A',
      kiemSoatNoiBo: 'KSNB B',
      nguoiKy: 'NGƯỜI KÝ C',
    };
    expect(data.table2.totalContract).toBe('4');
    expect(data.table2.totalMarketValue_TN ?? data.table2.marketValue_TN).toBe('150');
    expect(data.table2.totalFee_luyke).toBe('47');
    const txt = textOf(renderDocx(TEMPLATES.tcamBaoCaoThangHoatDong, data));
    expect(txt).toContain('50.000.000.000');
    expect(txt).toContain('1.234.567,46');
    expect(txt).toContain('Tháng 11 năm 2026');
    expect(txt).toContain('NGƯỜI KÝ C');
    expect(txt).not.toMatch(/\{[#/]?[A-Za-z_]+\}/);
  });

  it('F7: template TCIF BCKQKD parse được, thay hình theo word/media và {textQuarter}', () => {
    const img = Buffer.from('89504e470d0a1a0a', 'hex');
    const buf = renderDocx(
      TEMPLATES.tcifBckqkd,
      { month: '11', year: '2026', textQuarter: 'Q3/26' },
      { 'image1.png': img },
    );
    const zip = new PizZip(buf);
    expect(zip.file('word/media/image1.png')?.asNodeBuffer().equals(img)).toBe(true);
    const txt = textOf(buf);
    expect(txt).toContain('ĐẾN Q3/26');
    expect(txt).toContain('THÁNG 11 NĂM 2026');
  });
});
