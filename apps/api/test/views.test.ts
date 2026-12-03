import { join } from 'node:path';
import pug from 'pug';
import { describe, expect, it } from 'vitest';

describe('Pug views', () => {
  it('render dashboard với layout', () => {
    const html = pug.renderFile(join(__dirname, '..', 'views', 'dashboard.pug'), {
      appName: 'fundcore',
      title: 'Tổng quan',
      today: '2026-12-03',
      isBusinessDay: true,
      previousBusinessDay: '2026-12-02',
      user: { email: 'dev@local' },
      funds: [{ code: 'TCGF', name: 'TCGF - Quỹ mở', kind: 'open_ended_fund', legacySource: 'BRAVO', active: true }],
      runs: [],
    });
    expect(html).toContain('<title>Tổng quan · fundcore</title>');
    expect(html).toContain('TCGF - Quỹ mở');
    expect(html).toContain('Ngày làm việc');
  });

  it('trang báo cáo C6/F7 có nút tải DOCX khi definition.exports có docx', () => {
    const def = {
      id: 'tcif.report-ic',
      code: 'F7',
      title: 'TCIF – BC KQKD gửi IC',
      description: '',
      legacyRoutes: ['GET /cfo/tcif/report-ic'],
      params: [{ key: 'month', label: 'Tháng', type: 'text', required: true }],
      exports: ['docx', 'xlsx'],
    };
    const html = pug.renderFile(join(__dirname, '..', 'views', 'reports', 'show.pug'), {
      appName: 'fundcore',
      title: 'F7',
      user: { email: 'dev@local' },
      def,
      params: { month: '11' },
      query: 'run=1&month=11',
      result: { warnings: [], notes: [], tables: [], subtitle: '' },
      error: null,
      isNumericColumn: () => false,
      formatCell: (v: unknown) => String(v ?? ''),
    });
    expect(html).toContain('href="/reports/tcif.report-ic/export.docx?run=1&amp;month=11"');
    expect(html).toContain('Tải DOCX');
    expect(html).toContain('Tải XLSX');
  });
});
