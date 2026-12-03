import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Decimal } from '@fundcore/kernel';
import Docxtemplater from 'docxtemplater';
import expressionParser from 'docxtemplater/expressions.js';
import PizZip from 'pizzip';
import { TEMPLATE_DIR } from './templates';

export const DOCX_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/**
 * Render template Word (docxtemplater, cú pháp {tag}/{#loop}) như finsupport.
 * `images`: thay file trong word/media (vd image1.png) – cách finsupport chèn biểu đồ.
 * `expressions`: parser kiểu angular-expressions như expressionParser của finsupport (tag `{navCCQ. currValue}`, `{a.b.c}`).
 * Tag thiếu dữ liệu → chuỗi rỗng (không in "undefined").
 */
export function renderDocx(
  name: string,
  data: Record<string, unknown>,
  images: Record<string, Buffer> = {},
  opts: { expressions?: boolean } = {},
): Buffer {
  const p = join(TEMPLATE_DIR, name);
  if (!existsSync(p)) throw new Error(`Thiếu template ${name} trong ${TEMPLATE_DIR}`);
  const zip = new PizZip(readFileSync(p));
  for (const [file, buf] of Object.entries(images)) zip.file(`word/media/${file}`, buf);
  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    nullGetter: () => '',
    ...(opts.expressions ? { parser: expressionParser } : {}),
  });
  doc.render(data);
  return doc.getZip().generate({ type: 'nodebuffer', compression: 'DEFLATE' }) as Buffer;
}

/** NumberUtil.formatNumberFieldInObj(…, 0, 2, '#.###,###', true, '-'): tối đa 2 số lẻ, dấu chấm nghìn, 0 → '-' */
export function viNumber(v: Decimal | string | number | null | undefined, zero = '-'): string {
  if (v === null || v === undefined || v === '') return zero;
  const d = new Decimal(v).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  if (d.isZero()) return zero;
  const [i, f] = d.abs().toFixed().split('.');
  const int = (i ?? '0').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${d.isNeg() ? '-' : ''}${int}${f ? `,${f}` : ''}`;
}
