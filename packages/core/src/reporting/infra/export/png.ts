import puppeteer from 'puppeteer-core';
import { resolveBrowserPath } from './pdf.exporter';

/** HTML tĩnh → PNG đúng kích thước pixel (dùng cho hình trong Word). Một lần mở browser cho cả lô. */
export async function htmlsToPng(
  items: readonly { html: string; width: number; height: number }[],
  browserPath?: string,
): Promise<Buffer[]> {
  const browser = await puppeteer.launch({
    executablePath: resolveBrowserPath(browserPath),
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  try {
    const out: Buffer[] = [];
    for (const it of items) {
      const page = await browser.newPage();
      await page.setViewport({ width: it.width, height: it.height, deviceScaleFactor: 1 });
      await page.setContent(it.html, { waitUntil: 'load', timeout: 60_000 });
      out.push(
        Buffer.from(await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: it.width, height: it.height } })),
      );
      await page.close();
    }
    return out;
  } finally {
    await browser.close();
  }
}
