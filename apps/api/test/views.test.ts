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
});
