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
export async function htmlToPdf(html: string, browserPath?: string): Promise<Buffer> {
  const browser = await puppeteer.launch({
    executablePath: resolveBrowserPath(browserPath),
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    const pdf = await page.pdf({
      format: 'A4',
      landscape: true,
      printBackground: true,
      margin: { top: '12mm', bottom: '12mm', left: '8mm', right: '8mm' },
    });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}
