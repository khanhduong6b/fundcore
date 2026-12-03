import { formatCell, isNumericColumn } from '../../domain/format';
import type { ReportResult } from '../../domain/report-model';

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch);

/** HTML tĩnh (in được) cho PDF; dùng chung định dạng ô với trang Pug */
export function renderResultHtml(r: ReportResult): string {
  const tables = r.tables
    .map((t) => {
      const head = t.columns.map((c) => `<th>${esc(c.label)}</th>`).join('');
      const row = (vals: Readonly<Record<string, unknown>>, cls = '') =>
        `<tr class="${cls}">${t.columns
          .map(
            (c) =>
              `<td class="${isNumericColumn(c) ? 'num' : ''}">${esc(formatCell((vals[c.key] ?? null) as never, c))}</td>`,
          )
          .join('')}</tr>`;
      const body = t.rows.map((x) => row(x)).join('') + (t.totals ? row(t.totals, 'total') : '');
      return `${t.title ? `<h3>${esc(t.title)}</h3>` : ''}<table><thead><tr>${head}</tr></thead><tbody>${
        body || `<tr><td colspan="${t.columns.length}">Không có dữ liệu</td></tr>`
      }</tbody></table>`;
    })
    .join('');
  const list = (items: readonly string[], cls: string) =>
    items.length ? `<ul class="${cls}">${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : '';
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${esc(r.title)}</title><style>
body{font-family:Arial,Helvetica,sans-serif;font-size:10px;color:#111;margin:0}
h1{font-size:16px;margin:0 0 4px} h3{font-size:12px;margin:14px 0 4px}
.meta{color:#555;margin-bottom:8px} table{border-collapse:collapse;width:100%;page-break-inside:auto}
th,td{border:1px solid #999;padding:3px 4px} th{background:#d9e1f2} td.num{text-align:right;white-space:nowrap}
tr.total td{font-weight:bold;background:#f2f2f2} tr{page-break-inside:avoid} .warn{color:#a00} .notes{color:#444}
</style></head><body><h1>${esc(r.code)} · ${esc(r.title)}</h1>
<div class="meta">${esc(r.subtitle ?? '')} · Quỹ ${esc(r.fund)} · Lập lúc ${esc(r.generatedAt)}</div>
${list(r.warnings, 'warn')}${tables}${list(r.notes, 'notes')}</body></html>`;
}
