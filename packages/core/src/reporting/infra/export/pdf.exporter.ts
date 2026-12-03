import { existsSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

/** Browser có sẵn trên máy (puppeteer-core không tự tải Chromium) */
const CANDIDATES = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];

export class PdfUnavailableError extends Error {
  constructor() {
    super('Không tìm thấy Chrome/Edge để xuất PDF – đặt PDF_BROWSER_PATH');
    this.name = 'PdfUnavailableError';
  }
}

export function resolveBrowserPath(configured?: string): string {
  if (configured) {
    if (!existsSync(configured)) throw new PdfUnavailableError();
    return configured;
  }
  const found = CANDIDATES.find((p) => existsSync(p));
  if (!found) throw new PdfUnavailableError();
  return found;
}

/** HTML -> PDF (A4 ngang) bằng puppeteer-core + browser hệ thống, như pdfGenerator.js của finsupport */
export interface PdfOptions {
  readonly format?: 'A4' | 'A3';
  readonly margin?: { top: string; bottom: string; left: string; right: string };
  readonly viewport?: { width: number; height: number };
  /** chờ đủ số <canvas> đã vẽ (Chart.js) trước khi in, như pdfGenerator.js */
  readonly waitForCanvases?: number;
  readonly settleMs?: number;
}

export async function htmlToPdf(html: string, browserPath?: string, opts: PdfOptions = {}): Promise<Buffer> {
  const browser = await puppeteer.launch({
    executablePath: resolveBrowserPath(browserPath),
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  try {
    const page = await browser.newPage();
    if (opts.viewport) await page.setViewport({ ...opts.viewport, deviceScaleFactor: 1, isLandscape: true });
    await page.setContent(html, { waitUntil: 'load', timeout: 120_000 });
    const n = opts.waitForCanvases;
    if (n) {
      await page
        .waitForFunction(
          `(() => { const cs = Array.from(document.querySelectorAll('canvas')); return cs.length === ${n} && cs.every((c) => c.width > 0 && c.height > 0); })()`,
          { timeout: 60_000, polling: 500 },
        )
        .catch(() => undefined); // finsupport: vẫn in nếu biểu đồ chưa vẽ xong
    }
    if (opts.settleMs) await new Promise((r) => setTimeout(r, opts.settleMs));
    const pdf = await page.pdf({
      format: opts.format ?? 'A4',
      landscape: true,
      printBackground: true,
      margin: opts.margin ?? { top: '12mm', bottom: '12mm', left: '8mm', right: '8mm' },
    });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}
