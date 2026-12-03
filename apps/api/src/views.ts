import { join } from 'node:path';
import { formatCell, isNumericColumn } from '@fundcore/core';
import type { NestExpressApplication } from '@nestjs/platform-express';

export const VIEWS_DIR = join(__dirname, '..', 'views');

export function configureViews(app: NestExpressApplication): void {
  app.setBaseViewsDir(VIEWS_DIR);
  app.setViewEngine('pug');
  app.setLocal('appName', 'fundcore');
  app.setLocal('formatCell', formatCell);
  app.setLocal('isNumericColumn', isNumericColumn);
  app.setLocal('formatMoney', (s: string) =>
    // format chuỗi thập phân, không ép sang number (tránh mất chính xác)
    s.replace(
      /^(-?)(\d+)(\.\d+)?$/,
      (_m, sign: string, int: string, frac = '') =>
        `${sign}${int.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}${frac.replace('.', ',')}`,
    ),
  );
}
