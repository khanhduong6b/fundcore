import { existsSync } from 'node:fs';
import { Decimal } from '@fundcore/kernel';
import PizZip from 'pizzip';
import { describe, expect, it } from 'vitest';
import { BCKQKD_IMAGES, bckqkdChartPages } from '../../src/reporting/domain/tcif/bckqkd-charts';
import {
  type BckqkdInput,
  bckqkdTags,
  reportQuarter,
  trendInfo,
  viLocale,
} from '../../src/reporting/domain/tcif/bckqkd-docx';
import { renderDocx } from '../../src/reporting/infra/export/docx';
import { htmlsToPng } from '../../src/reporting/infra/export/png';
import { TEMPLATES } from '../../src/reporting/infra/export/templates';

const sp = (key: string, curAcc: string) => ({
  key,
  name: key,
  curValue: '1',
  prevValue: '2',
  percent: '5',
  curAccValue: curAcc,
  prevAccValue: '4',
  accPercent: '-1',
});
const inc = (key: string, cur: string, prev: string) => ({
  key,
  name: key,
  curValue: cur,
  prevValue: prev,
  prev2Value: '0',
  prev3Value: '0',
  percent: '1',
});
const input: BckqkdInput = {
  year: 2026,
  month: 11,
  spotlight: [
    sp('D1', '2500000000'),
    sp('D7', '400000000'),
    sp('D8', '300000000'),
    sp('D14', '1234567890'),
    sp('D22', '-50000000'),
  ],
  income: [
    inc('D3', '12000000000', '9000000000'),
    inc('D10', '60000000000', '50000000000'),
    inc('D18', '5000000', '5000000'),
    inc('D19', '12000', '10500'),
  ],
  kqkdByMonth: [
    { month: '10', year: '2026', doanhThu: '3000000000', loiNhuanTT: '1000000000' },
    { month: '11', year: '2026', doanhThu: '2000000000', loiNhuanTT: '500000000' },
  ],
  canDoi: [{ AccountNumber: '1281', ClosingDebitAmount: 7_500_000_000 }],
  canDoiYtd: [{ AccountNumber: '41111', ClosingCreditAmount: '50000000000' }],
  nhatKy: [
    {
      AccountNumber: '13182',
      CorrespondingAccountNumber: '5111',
      JournalMemo: 'Cổ tức mã ABC',
      DebitAmount: 1_500_000_000,
    },
    {
      AccountNumber: '13182',
      CorrespondingAccountNumber: '5111',
      JournalMemo: 'Cổ tức mã XYZ',
      DebitAmount: 500_000_000,
    },
    {
      AccountNumber: '42141',
      CorrespondingAccountNumber: '11211',
      PostedDate: '2026-05-20T00:00:00.000Z',
      DebitAmount: 1_000_000_000,
    },
    {
      AccountNumber: '42141',
      CorrespondingAccountNumber: '33352',
      PostedDate: '2026-05-20T00:00:00.000Z',
      DebitAmount: 250_000_000,
    },
  ],
};

describe('F7 BCKQKD TCIF', () => {
  it('định dạng số vi-VN và xu hướng', () => {
    expect(viLocale('1234567.891', 0, 3)).toBe('1.234.567,891');
    expect(viLocale('1.5', 3, 3)).toBe('1,500');
    expect(trendInfo(new Decimal(12000), new Decimal(10000))).toEqual({ trendText: 'tăng', pct: '20' });
    expect(trendInfo(new Decimal(5), new Decimal(0)).pct).toBe('0');
    expect(reportQuarter(2026, 2)).toEqual({ quarter: 4, year: 2025 });
    expect(reportQuarter(2026, 11)).toEqual({ quarter: 3, year: 2026 });
  });

  it('bckqkdTags: số liệu chữ như finsupport (tỷ đồng, cổ tức, phân phối)', () => {
    const t = bckqkdTags(input) as unknown as Record<string, string> & {
      tongVCSH: Record<string, string>;
      navCCQ: { initialValueDiff: Record<string, string>; prevDiff: Record<string, string> };
      listExternalTextData: { text: string }[];
    };
    expect(t.month).toBe('11');
    expect(t.lastDateOfMonthStr).toBe('30/11/2026');
    expect(t.lastDateOfPreMonthStr).toBe('31/10/2026');
    expect(t.diffDaysOrigin).toBe('1432');
    expect(t.textQuarter).toBe('Q3/26');
    expect(t.LNTT).toBe('1.50');
    expect(t.LNDaThucHien).toBe('1,23');
    expect(t.LNChuaThucHien).toBe('-0,05');
    expect(t.soDuTien).toBe('7,5');
    expect(t.tongCoTuc).toBe('2,000');
    expect(t.coTucDetail).toBe('ABC (1,500 tỷ), XYZ (0,500 tỷ)');
    expect(t.tongKQHDChuaPhanPhoi).toBe('10');
    expect(t.tongVCSH).toMatchObject({ currValue: '60', preValue: '50', trendText: 'tăng', percent: '20' });
    expect(t.navCCQ.initialValueDiff).toEqual({ trendText: 'tăng', pct: '20' });
    expect(t.navCCQ.prevDiff.pct).toBe('14,29');
    expect(t.giaTriCkNganHan).toBe('12');
    expect(t.listExternalTextData).toEqual([
      {
        text: 'Tại ngày 20/05/2026, TCIF đã thực hiện phân phối lợi tức cho Nhà đầu tư với tổng giá trị phân phối là 1,25 tỷ đồng (tương ứng 250 đồng/CCQ).',
      },
    ]);
  });

  it('12 trang hình, kích thước khớp ảnh trong template', () => {
    const pages = bckqkdChartPages({
      year: 2026,
      month: 11,
      lastDate: '30/11/2026',
      kqkdByMonth: input.kqkdByMonth,
      kqkdPrevByMonth: input.kqkdByMonth,
      performance: [
        { year: '2026', month: '10', nav_ccq: '10500' },
        { year: '2026', month: '11', nav_ccq: '12000' },
      ],
      performanceLuyKe: [{ year: '2026', month: '11', percentDM: '0.2', percentVNIndex: '0.1' }],
      assetMonthly: [
        { year: '2026', month: '11', account: '121', closingDebit: '70', closingCredit: '0' },
        { year: '2026', month: '11', account: '112', closingDebit: '30', closingCredit: '0' },
      ],
      assetScope: [
        { year: '2026', month: '9', account: '121', closingDebit: '5000000000', closingCredit: '0' },
        { year: '2026', month: '9', account: '411', closingDebit: '0', closingCredit: '4000000000' },
      ],
      portfolio: [
        {
          itemCode: 'ABC',
          closeInventory: '100',
          unitCost: '10',
          marketPrice: '12',
          marketValue: '1200',
          profitLoss: '200',
        },
      ],
      spotlight: input.spotlight,
      income: input.income,
      roa: [{ year: '2026', quarter: '3', ROAE: '0.05', ROAA: '0.04' }],
    });
    expect(pages).toHaveLength(BCKQKD_IMAGES.length);
    for (const p of pages) expect(p).toContain('<div class="wrap">');
  });

  it('render template: parser biểu thức đọc {navCCQ. currValue}, hình thay đúng file, không còn tag', () => {
    const tags = bckqkdTags(input);
    const img = Buffer.from('89504e470d0a1a0a', 'hex');
    const buf = renderDocx(TEMPLATES.tcifBckqkd, tags, { 'image3.png': img }, { expressions: true });
    const zip = new PizZip(buf);
    expect(zip.file('word/media/image3.png')?.asNodeBuffer().equals(img)).toBe(true);
    const txt =
      zip
        .file('word/document.xml')
        ?.asText()
        .replace(/<[^>]+>/g, '') ?? '';
    expect(txt).toContain('giá trị NAV/CCQ của TCIF đạt: 12.000 đồng, tăng 20% trong 1432 ngày');
    expect(txt).toContain('tăng 14,29% so với thời điểm ngày 31/12/2025 (10.500 đồng)');
    expect(txt).toContain('ĐẾN Q3/26');
    expect(txt).toContain('Tại ngày 20/05/2026');
    expect(txt).toContain('cổ phiếu ABC (1,500 tỷ), XYZ (0,500 tỷ)');
    expect(txt).not.toMatch(/\{[#/]?[A-Za-z_. ]+\}/);
  });

  const chrome = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].some(existsSync);
  it.skipIf(!chrome)('htmlsToPng: PNG đúng kích thước', async () => {
    const [png] = await htmlsToPng([
      {
        html: '<body style="margin:0"><div style="width:300px;height:200px;background:#09f"></div></body>',
        width: 300,
        height: 200,
      },
    ]);
    expect(png?.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(png?.readUInt32BE(16)).toBe(300);
    expect(png?.readUInt32BE(20)).toBe(200);
  });
});
