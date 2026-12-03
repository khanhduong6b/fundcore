import { Decimal } from '@fundcore/kernel';
import type { ReportRow } from '../report-model';
import { viLocale } from './bckqkd-docx';

/**
 * F7 – HTML/SVG (không JS) cho 12 hình trong template Word TCIF_BCKQKD (word/media/image1..12.png).
 * finsupport chụp màn hình dashboard Chart.js; fundcore dựng lại cùng dữ liệu bằng SVG/bảng đơn giản.
 * Số liệu hiển thị dùng Decimal; Number chỉ dùng cho toạ độ pixel.
 */
const Z = new Decimal(0);
const dec = (v: unknown): Decimal => {
  const s = v === null || v === undefined || v === '' ? '0' : String(v);
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : Z;
};
const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
const BLUE = '#1f4b99';
const RED = '#c8102e';
const GREEN = '#2ca25f';
const GREY = '#e5e7eb';

export const BCKQKD_IMAGES = [
  { file: 'image1.png', w: 1522, h: 1105 },
  { file: 'image2.png', w: 1524, h: 481 },
  { file: 'image3.png', w: 1524, h: 481 },
  { file: 'image4.png', w: 1464, h: 944 },
  { file: 'image5.png', w: 1524, h: 492 },
  { file: 'image6.png', w: 1522, h: 993 },
  { file: 'image7.png', w: 1522, h: 474 },
  { file: 'image8.png', w: 754, h: 609 },
  { file: 'image9.png', w: 774, h: 626 },
  { file: 'image10.png', w: 762, h: 479 },
  { file: 'image11.png', w: 761, h: 477 },
  { file: 'image12.png', w: 1522, h: 774 },
] as const;

const page = (w: number, h: number, title: string, body: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;font-family:Arial,Helvetica,sans-serif;background:#fff;color:#1f2937}
.wrap{box-sizing:border-box;width:${w}px;height:${h}px;padding:14px 18px;overflow:hidden}
h1{font-size:20px;color:${BLUE};text-align:center;margin:0 0 8px}
table{border-collapse:collapse;width:100%;font-size:15px}
th{background:#305496;color:#fff;padding:6px 8px;text-align:center}
td{border-bottom:1px solid ${GREY};padding:5px 8px;text-align:right}
td:first-child{text-align:left}
.b{font-weight:bold}.i{font-style:italic}.hl{background:#bdd7ee}
.pos{color:#28a745}.neg{color:#dc3545}
</style></head><body><div class="wrap"><h1>${esc(title)}</h1>${body}</div></body></html>`;

interface Series {
  readonly name: string;
  readonly color: string;
  readonly values: readonly Decimal[];
}

function legend(series: readonly Series[]): string {
  return `<div style="text-align:center;font-size:15px;margin:2px 0">${series
    .map(
      (s) =>
        `<span style="display:inline-block;margin:0 10px"><i style="display:inline-block;width:12px;height:12px;background:${s.color};border-radius:2px;margin-right:5px"></i>${esc(s.name)}</span>`,
    )
    .join('')}</div>`;
}

/** cột nhóm (hoặc chồng); nhãn giá trị theo `digits` số lẻ */
function bars(
  labels: readonly string[],
  series: readonly Series[],
  w: number,
  h: number,
  digits = 2,
  stacked = false,
  pct = false,
): string {
  const L = 60;
  const B = 34;
  const T = 14;
  const plotW = w - L - 16;
  const plotH = h - B - T;
  const totals = labels.map((_, i) => series.reduce((s, x) => s.plus(x.values[i] ?? Z), Z));
  const all = stacked ? totals : series.flatMap((s) => [...s.values]);
  let max = pct ? new Decimal(100) : all.reduce((m, v) => (v.gt(m) ? v : m), Z);
  let min = pct ? Z : all.reduce((m, v) => (v.lt(m) ? v : m), Z);
  if (max.isZero() && min.isZero()) max = new Decimal(1);
  if (min.gt(0)) min = Z;
  const span = max.minus(min);
  const y = (v: Decimal) => T + plotH - v.minus(min).div(span).times(plotH).toNumber();
  const y0 = y(Z);
  const gw = plotW / Math.max(labels.length, 1);
  const bw = stacked ? gw * 0.5 : (gw * 0.7) / series.length;
  let out = '';
  for (let k = 0; k <= 4; k++) {
    const v = min.plus(span.times(k).div(4));
    const yy = y(v);
    out += `<line x1="${L}" x2="${w - 16}" y1="${yy}" y2="${yy}" stroke="${GREY}"/><text x="${L - 6}" y="${yy + 4}" font-size="13" text-anchor="end" fill="${BLUE}">${esc(viLocale(v, 0, digits === 0 ? 0 : 1))}</text>`;
  }
  labels.forEach((lab, i) => {
    const gx = L + i * gw;
    let acc = Z;
    series.forEach((s, j) => {
      const v = s.values[i] ?? Z;
      const x = stacked ? gx + gw * 0.25 : gx + gw * 0.15 + j * bw;
      const top = stacked ? y(acc.plus(v)) : v.isNeg() ? y0 : y(v);
      const bottom = stacked ? y(acc) : v.isNeg() ? y(v) : y0;
      out += `<rect x="${x}" y="${top}" width="${bw}" height="${Math.max(bottom - top, 0.5)}" fill="${s.color}"/>`;
      if (!stacked)
        out += `<text x="${x + bw / 2}" y="${top - 4}" font-size="12" text-anchor="middle">${esc(viLocale(v, 0, digits))}</text>`;
      acc = acc.plus(v);
    });
    out += `<text x="${gx + gw / 2}" y="${h - 12}" font-size="14" text-anchor="middle" fill="${BLUE}">${esc(lab)}</text>`;
  });
  out += `<line x1="${L}" x2="${w - 16}" y1="${y0}" y2="${y0}" stroke="#9ca3af"/>`;
  return `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">${out}</svg>`;
}

function lines(labels: readonly string[], series: readonly Series[], w: number, h: number, digits = 1): string {
  const L = 64;
  const B = 34;
  const T = 16;
  const plotW = w - L - 24;
  const plotH = h - B - T;
  const all = series.flatMap((s) => [...s.values]);
  let max = all.reduce((m, v) => (v.gt(m) ? v : m), all[0] ?? Z);
  let min = all.reduce((m, v) => (v.lt(m) ? v : m), all[0] ?? Z);
  if (max.eq(min)) {
    max = max.plus(1);
    min = min.minus(1);
  }
  const span = max.minus(min);
  const x = (i: number) => L + (labels.length <= 1 ? plotW / 2 : (i * plotW) / (labels.length - 1));
  const y = (v: Decimal) => T + plotH - v.minus(min).div(span).times(plotH).toNumber();
  let out = '';
  for (let k = 0; k <= 4; k++) {
    const v = min.plus(span.times(k).div(4));
    out += `<line x1="${L}" x2="${w - 24}" y1="${y(v)}" y2="${y(v)}" stroke="${GREY}"/><text x="${L - 6}" y="${y(v) + 4}" font-size="13" text-anchor="end" fill="${BLUE}">${esc(viLocale(v, 0, digits))}</text>`;
  }
  const step = Math.max(1, Math.ceil(labels.length / 12));
  labels.forEach((lab, i) => {
    if (i % step === 0)
      out += `<text x="${x(i)}" y="${h - 12}" font-size="13" text-anchor="middle" fill="${BLUE}">${esc(lab)}</text>`;
  });
  for (const s of series) {
    out += `<polyline fill="none" stroke="${s.color}" stroke-width="3" points="${s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')}"/>`;
    s.values.forEach((v, i) => {
      out += `<circle cx="${x(i)}" cy="${y(v)}" r="3.5" fill="${s.color}"/>`;
      if (i % step === 0)
        out += `<text x="${x(i)}" y="${y(v) - 8}" font-size="12" text-anchor="middle" fill="${s.color}">${esc(viLocale(v, 0, digits))}</text>`;
    });
  }
  return `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">${out}</svg>`;
}

const bn = (v: unknown) => dec(v).div(1e9);
const num = (v: unknown, d = 0) => (v === null || v === undefined || v === '' ? '' : viLocale(dec(v), 0, d));
const pctCls = (v: unknown) => (dec(v).gt(0) ? 'pos' : dec(v).lt(0) ? 'neg' : '');

export interface BckqkdChartInput {
  readonly year: number;
  readonly month: number;
  readonly lastDate: string;
  readonly kqkdByMonth: readonly ReportRow[];
  readonly kqkdPrevByMonth: readonly ReportRow[];
  readonly performance: readonly ReportRow[];
  readonly performanceLuyKe: readonly ReportRow[];
  readonly assetMonthly: readonly ReportRow[];
  readonly assetScope: readonly ReportRow[];
  readonly portfolio: readonly ReportRow[];
  readonly spotlight: readonly ReportRow[];
  readonly income: readonly ReportRow[];
  readonly roa: readonly ReportRow[];
}

const sumBy = (rows: readonly ReportRow[], f: string) => rows.reduce((s, r) => s.plus(dec(r[f])), Z);

function spotlightTable(rows: readonly ReportRow[], year: number, month: number): string {
  const bold = ['D0', 'D14', 'D15', 'D17', 'D20', 'D22'];
  const blue = ['D1', 'D7', 'D16', 'D19'];
  const ital = ['D2', 'D3', 'D4', 'D5', 'D6', 'D8', 'D9', 'D10', 'D11', 'D12', 'D13', 'D17', 'D18', 'D20', 'D21'];
  const head = [
    `Chỉ tiêu`,
    `Tháng ${month}/${year}`,
    `Tháng ${month}/${year - 1}`,
    '% thay đổi',
    `Lũy kế ${year}`,
    `Lũy kế ${year - 1}`,
    '% thay đổi',
  ];
  const body = rows
    .map((r) => {
      const k = String(r.key);
      return `<tr class="${bold.includes(k) ? 'b' : ''} ${ital.includes(k) ? 'i' : ''} ${blue.includes(k) ? 'hl' : ''}"><td>${esc(r.name)}</td><td>${num(r.curValue)}</td><td>${num(r.prevValue)}</td><td class="${pctCls(r.percent)}">${r.percent === null || r.percent === undefined ? '' : `${num(r.percent, 1)}%`}</td><td>${num(r.curAccValue)}</td><td>${num(r.prevAccValue)}</td><td class="${pctCls(r.accPercent)}">${r.accPercent === null || r.accPercent === undefined ? '' : `${num(r.accPercent, 1)}%`}</td></tr>`;
    })
    .join('');
  return `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>`;
}

function incomeTable(rows: readonly ReportRow[], year: number): string {
  const head = ['Chỉ tiêu', String(year), String(year - 1), String(year - 2), String(year - 3), '% so năm trước'];
  const body = rows
    .map((r) => {
      const ratio = ['D12', 'D13', 'D14', 'D15'].includes(String(r.key));
      const f = (v: unknown) => (v === null || v === undefined ? '' : ratio ? num(v, 2) : num(v, 0));
      const header = r.curValue === null || r.curValue === undefined;
      return `<tr class="${header ? 'b hl' : ''}"><td>${esc(r.name)}</td><td>${f(r.curValue)}</td><td>${f(r.prevValue)}</td><td>${f(r.prev2Value)}</td><td>${f(r.prev3Value)}</td><td class="${pctCls(r.percent)}">${r.percent === null || r.percent === undefined ? '' : `${num(r.percent, 1)}%`}</td></tr>`;
    })
    .join('');
  return `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>`;
}

/** 12 trang HTML theo thứ tự word/media/image1..12 */
export function bckqkdChartPages(i: BckqkdChartInput): string[] {
  const { year, month } = i;
  const [w1, h1] = [1522, 1105];
  const months = i.kqkdByMonth.map((r) => `T${r.month}`);
  const lntt = i.kqkdByMonth.map((r) => bn(r.loiNhuanTT));
  const dt = i.kqkdByMonth.map((r) => bn(r.doanhThu));
  let cum = Z;
  const tbl1 = `<table><thead><tr><th>Tháng</th><th>Doanh thu</th><th>Lợi nhuận trước thuế</th><th>Lũy kế năm</th></tr></thead><tbody>${i.kqkdByMonth
    .map((r) => {
      cum = cum.plus(dec(r.loiNhuanTT));
      return `<tr><td>${esc(r.month)}</td><td>${num(r.doanhThu)}</td><td>${num(r.loiNhuanTT)}</td><td>${num(cum)}</td></tr>`;
    })
    .join(
      '',
    )}<tr class="b"><td>Tổng</td><td>${num(sumBy(i.kqkdByMonth, 'doanhThu'))}</td><td>${num(sumBy(i.kqkdByMonth, 'loiNhuanTT'))}</td><td></td></tr></tbody></table>`;
  const p1 = page(
    w1,
    h1,
    `Kết quả hoạt động kinh doanh TCIF – đến tháng ${month}/${year} (tỷ đồng)`,
    `${legend([{ name: 'Lợi nhuận trước thuế', color: BLUE, values: [] }])}${bars(months, [{ name: 'LNTT', color: BLUE, values: lntt }], w1 - 36, 520)}${tbl1}`,
  );

  const perf = i.performance;
  const p2 = page(
    1524,
    481,
    'Tăng trưởng giá trị NAV/CCQ của TCIF (nghìn đồng)',
    lines(
      perf.map((r) => `T${r.month} ${r.year}`),
      [{ name: 'NAV/CCQ', color: BLUE, values: perf.map((r) => dec(r.nav_ccq).div(1000)) }],
      1488,
      410,
      1,
    ),
  );
  const lk = i.performanceLuyKe;
  const p3 = page(
    1524,
    481,
    'Hiệu quả đầu tư TCIF so với VN-Index (%)',
    `${legend([
      { name: 'TCIF', color: BLUE, values: [] },
      { name: 'VN-Index', color: RED, values: [] },
    ])}${lines(
      lk.map((r) => `T${r.month} ${r.year}`),
      [
        { name: 'TCIF', color: BLUE, values: lk.map((r) => dec(r.percentDM).times(100)) },
        { name: 'VN-Index', color: RED, values: lk.map((r) => dec(r.percentVNIndex).times(100)) },
      ],
      1488,
      380,
      1,
    )}`,
  );

  // cơ cấu tài sản theo tháng: 121 CK, 131 phải thu, 112+1281 tiền (dư nợ cuối kỳ)
  const keys = [...new Set(i.assetMonthly.map((r) => `${r.year}-${String(r.month).padStart(2, '0')}`))].sort();
  const grp = (k: string, accs: string[]) =>
    i.assetMonthly
      .filter((r) => `${r.year}-${String(r.month).padStart(2, '0')}` === k && accs.includes(String(r.account)))
      .reduce((s, r) => s.plus(dec(r.closingDebit)), Z);
  const tot = keys.map((k) => grp(k, ['112', '1281', '121', '131']));
  const share = (accs: string[]) =>
    keys.map((k, n) =>
      tot[n]?.isZero()
        ? Z
        : grp(k, accs)
            .div(tot[n] ?? 1)
            .times(100),
    );
  const s4: Series[] = [
    { name: 'Chứng khoán kinh doanh', color: BLUE, values: share(['121']) },
    { name: 'Phải thu hoạt động đầu tư', color: RED, values: share(['131']) },
    { name: 'Tiền', color: GREEN, values: share(['112', '1281']) },
  ];
  const p4 = page(
    1464,
    944,
    'Cơ cấu tài sản theo tháng (%)',
    `${legend(s4)}${bars(
      keys.map((k) => `${k.slice(5)}/${k.slice(0, 4)}`),
      s4,
      1428,
      820,
      1,
      true,
      true,
    )}`,
  );

  const top = i.portfolio.slice(0, 12);
  const totMv = sumBy(i.portfolio, 'marketValue');
  const p5 = page(
    1524,
    492,
    `Danh mục đầu tư chứng khoán cuối kỳ (${i.lastDate})`,
    `<table><thead><tr><th>Mã</th><th>Tồn KL</th><th>Giá vốn BQ</th><th>Giá TT</th><th>GT thị trường</th><th>Lãi/lỗ</th></tr></thead><tbody>${top
      .map(
        (r) =>
          `<tr><td>${esc(r.itemCode)}</td><td>${num(r.closeInventory)}</td><td>${num(r.unitCost)}</td><td>${num(r.marketPrice)}</td><td>${num(r.marketValue)}</td><td class="${pctCls(r.profitLoss)}">${num(r.profitLoss)}</td></tr>`,
      )
      .join(
        '',
      )}<tr class="b"><td>Tổng (${i.portfolio.length} mã)</td><td></td><td></td><td></td><td>${num(totMv)}</td><td>${num(sumBy(i.portfolio, 'profitLoss'))}</td></tr></tbody></table>`,
  );

  const p6 = page(
    1522,
    993,
    `Tiêu điểm báo cáo kết quả hoạt động – ${month}/${year} (đồng)`,
    spotlightTable(i.spotlight, year, month),
  );

  const p7 = page(
    1522,
    474,
    'Tổng doanh thu và lợi nhuận trước thuế theo tháng (tỷ đồng)',
    `${legend([
      { name: 'Doanh thu', color: BLUE, values: [] },
      { name: 'LNTT', color: RED, values: [] },
    ])}${bars(
      months,
      [
        { name: 'Doanh thu', color: BLUE, values: dt },
        { name: 'LNTT', color: RED, values: lntt },
      ],
      1486,
      390,
    )}`,
  );

  // doanh thu: chưa thực hiện = đánh giá đầu tư CK; đã thực hiện = bán CK + cổ tức + lãi gửi
  const cumRev = (rows: readonly ReportRow[]) => ({
    unrealized: bn(sumBy(rows, 'doanhThuDauTuThang')),
    realized: bn(sumBy(rows, 'doanhThuBanCK'))
      .plus(bn(sumBy(rows, 'doanhThuCoTuc')))
      .plus(bn(sumBy(rows, 'doanhThuTienLaiGui'))),
  });
  const cur = cumRev(i.kqkdByMonth);
  const prev = cumRev(i.kqkdPrevByMonth);
  const s8: Series[] = [
    { name: 'Doanh thu chưa thực hiện', color: RED, values: [prev.unrealized, cur.unrealized] },
    { name: 'Doanh thu đã thực hiện', color: BLUE, values: [prev.realized, cur.realized] },
  ];
  const p8 = page(
    754,
    609,
    'Doanh thu mảng kinh doanh so với cùng kỳ (tỷ đồng)',
    `${legend(s8)}${bars([`T${month} ${year - 1}`, `T${month} ${year}`], s8, 718, 480, 2)}`,
  );

  const cats = [
    ['Bán chứng khoán', 'doanhThuBanCK'],
    ['Cổ tức', 'doanhThuCoTuc'],
    ['Lãi tiền gửi', 'doanhThuTienLaiGui'],
  ] as const;
  const s9: Series[] = [
    { name: `T${month} ${year - 1}`, color: GREEN, values: cats.map(([, f]) => bn(sumBy(i.kqkdPrevByMonth, f))) },
    { name: `T${month} ${year}`, color: BLUE, values: cats.map(([, f]) => bn(sumBy(i.kqkdByMonth, f))) },
  ];
  const p9 = page(
    774,
    626,
    'Cơ cấu doanh thu đã thực hiện so với cùng kỳ (tỷ đồng)',
    `${legend(s9)}${bars(
      cats.map(([n]) => n),
      s9,
      738,
      500,
      2,
    )}`,
  );

  const roaL = i.roa.map((r) => `Q${r.quarter}/${String(r.year).slice(2)}`);
  const s10: Series[] = [
    { name: 'ROAE (%)', color: BLUE, values: i.roa.map((r) => dec(r.ROAE).times(100)) },
    { name: 'ROAA (%)', color: RED, values: i.roa.map((r) => dec(r.ROAA).times(100)) },
  ];
  const p10 = page(762, 479, 'ROAE & ROAA 4 quý liên tiếp', `${legend(s10)}${bars(roaL, s10, 726, 350, 2)}`);

  const qs = [...new Set(i.assetScope.map((r) => `${r.year}-${String(r.month).padStart(2, '0')}`))].sort();
  const sc = (k: string, accs: string[], f: 'closingDebit' | 'closingCredit') =>
    i.assetScope
      .filter((r) => `${r.year}-${String(r.month).padStart(2, '0')}` === k && accs.includes(String(r.account)))
      .reduce((s, r) => s.plus(dec(r[f])), Z);
  const s11: Series[] = [
    {
      name: 'Tổng tài sản',
      color: BLUE,
      values: qs.map((k) => bn(sc(k, ['112', '121', '128', '131'], 'closingDebit'))),
    },
    {
      name: 'Vốn chủ sở hữu',
      color: RED,
      values: qs.map((k) => bn(sc(k, ['411', '421'], 'closingCredit').minus(sc(k, ['411', '421'], 'closingDebit')))),
    },
  ];
  const p11 = page(
    761,
    477,
    'Quy mô tài sản và vốn chủ sở hữu (tỷ đồng)',
    `${legend(s11)}${bars(
      qs.map((k) => `Q${Number(k.slice(5)) / 3}/${k.slice(2, 4)}`),
      s11,
      725,
      350,
      2,
    )}`,
  );

  const p12 = page(1522, 774, `Tiêu điểm báo cáo tình hình tài chính – ${year} (đồng)`, incomeTable(i.income, year));
  return [p1, p2, p3, p4, p5, p6, p7, p8, p9, p10, p11, p12];
}
