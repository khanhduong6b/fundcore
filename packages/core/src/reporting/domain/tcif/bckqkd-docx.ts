import { BusinessDate, Decimal } from '@fundcore/kernel';
import type { ReportRow } from '../report-model';

/**
 * F7 – dữ liệu chữ cho template Word TCIF_BCKQKD (exportBCKQKDTCIFSendIC). Mọi số tiền dùng Decimal.
 * Định dạng như NumberUtil.formatNumberFieldInObj(data, 0, 2, '#.###,###', false): tối đa 2 số lẻ, '.' nghìn, ',' thập phân.
 */
const Z = new Decimal(0);
const dec = (v: unknown): Decimal => {
  const s = v === null || v === undefined || v === '' ? '0' : String(v);
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : Z;
};

/** toLocaleString('vi-VN', {min, max}) với Decimal */
export function viLocale(v: Decimal | string | number, minFrac = 0, maxFrac = 3): string {
  const d = new Decimal(v).toDecimalPlaces(maxFrac, Decimal.ROUND_HALF_UP);
  let [i = '0', f = ''] = d.abs().toFixed().split('.');
  f = f.padEnd(minFrac, '0');
  i = i.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${d.isNeg() && !d.isZero() ? '-' : ''}${i}${f ? `,${f}` : ''}`;
}
const bn = (v: Decimal) => v.div(1e9);
const fmt2 = (v: Decimal) => viLocale(v, 0, 2);

export interface Trend {
  readonly trendText: string;
  readonly pct: string;
}
/** getTrendInfo: diff<0 → 'giảm' ngược lại 'tăng'; pct = |diff/ref|×100 (ref 0 → 0) */
export function trendInfo(current: Decimal, reference: Decimal): Trend {
  const diff = current.minus(reference);
  const pct = reference.isZero() ? Z : diff.div(reference).abs().times(100);
  return { trendText: diff.isNeg() ? 'giảm' : 'tăng', pct: fmt2(pct) };
}

/** getQuarterYear của finsupport: tháng 1–2 → Q4 năm trước; còn lại quý đã kết thúc gần nhất */
export function reportQuarter(year: number, month: number): { quarter: number; year: number } {
  if (month <= 2) return { quarter: 4, year: year - 1 };
  return { quarter: Math.floor((month - 3) / 3) + 1, year };
}

const rowOf = (rows: readonly ReportRow[], key: string) => rows.find((r) => r.key === key);
const ddmmyyyy = (d: BusinessDate) => `${d.iso.slice(8, 10)}/${d.iso.slice(5, 7)}/${d.iso.slice(0, 4)}`;

type Raw = Readonly<Record<string, unknown>>;

export interface BckqkdInput {
  readonly year: number;
  readonly month: number;
  /** bảng tcif.spotlight (D0–D22) */
  readonly spotlight: readonly ReportRow[];
  /** bảng tcif.income-statement-spotlight (D1–D19) */
  readonly income: readonly ReportRow[];
  /** tcif.kqhdkd dataByMonth (tháng 1..month của năm) */
  readonly kqkdByMonth: readonly ReportRow[];
  /** Misa CanDoiTaiKhoan cuối tháng */
  readonly canDoi: readonly Raw[];
  /** Misa CanDoiTaiKhoan từ 01/01 đến cuối tháng */
  readonly canDoiYtd: readonly Raw[];
  /** Misa SoNhatKyChung từ 01/01 đến cuối tháng */
  readonly nhatKy: readonly Raw[];
}

export interface BckqkdTags {
  readonly [k: string]: unknown;
}

export function bckqkdTags(i: BckqkdInput): BckqkdTags {
  const end = BusinessDate.parse(
    `${i.year}-${String(i.month).padStart(2, '0')}-${String(new Date(Date.UTC(i.year, i.month, 0)).getUTCDate()).padStart(2, '0')}`,
  );
  const preEnd = BusinessDate.parse(`${i.year}-${String(i.month).padStart(2, '0')}-01`).addDays(-1);
  const diffDays = Math.round(
    (Date.UTC(i.year, i.month - 1, Number(end.iso.slice(8, 10))) - Date.UTC(2022, 11, 29)) / 86_400_000,
  );
  const q = reportQuarter(i.year, i.month);

  // cổ tức: 13182 đối ứng 5111, mã CK = 3 ký tự cuối diễn giải
  const byCode = new Map<string, Decimal>();
  for (const r of i.nhatKy) {
    if (String(r.AccountNumber) !== '13182' || String(r.CorrespondingAccountNumber) !== '5111') continue;
    const code = String(r.JournalMemo ?? '')
      .slice(-3)
      .trim();
    byCode.set(code, (byCode.get(code) ?? Z).plus(dec(r.DebitAmount)));
  }
  const tongCoTuc = [...byCode.values()].reduce((s, v) => s.plus(v), Z);
  const coTucDetail = [...byCode.entries()].map(([c, v]) => `${c} (${viLocale(bn(v), 3, 3)} tỷ)`).join(', ');

  // phân phối lợi tức theo ngày: 42141 đối ứng 11211 (+ 33352 cùng ngày)
  const dayKey = (r: Raw) => {
    const p = r.PostedDate;
    const iso = p instanceof Date ? p.toISOString() : String(p ?? '');
    return /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '';
  };
  const sortKey = (k: string) => k.split('/').reverse().join('');
  const d11211 = new Map<string, Decimal>();
  const d33352 = new Map<string, Decimal>();
  for (const r of i.nhatKy) {
    if (String(r.AccountNumber) !== '42141') continue;
    const k = dayKey(r);
    if (!k) continue;
    const c = String(r.CorrespondingAccountNumber);
    const target = c === '11211' ? d11211 : c === '33352' ? d33352 : null;
    target?.set(k, (target.get(k) ?? Z).plus(dec(r.DebitAmount)));
  }
  const c41111 = dec(i.canDoiYtd.find((r) => String(r.AccountNumber) === '41111')?.ClosingCreditAmount);
  const listExternalTextData = [...d11211.entries()]
    .sort((a, b) => sortKey(a[0]).localeCompare(sortKey(b[0])))
    .map(([k, v]) => {
      const total = v.plus(d33352.get(k) ?? Z);
      const price = c41111.isZero() ? Z : total.div(c41111.div(10000));
      return {
        text: `Tại ngày ${k}, TCIF đã thực hiện phân phối lợi tức cho Nhà đầu tư với tổng giá trị phân phối là ${viLocale(bn(total))} tỷ đồng (tương ứng ${viLocale(price)} đồng/CCQ).`,
      };
    });

  const sp = (k: string, f: string) => dec(rowOf(i.spotlight, k)?.[f]);
  const inc = (k: string, f: string) => dec(rowOf(i.income, k)?.[f]);
  const lntt = i.kqkdByMonth.reduce((s, r) => s.plus(dec(r.loiNhuanTT)), Z);
  const vcshCur = inc('D10', 'curValue');
  const vcshPre = inc('D10', 'prevValue');
  const diffVcsh = bn(vcshCur).minus(bn(vcshPre));
  const navCur = inc('D19', 'curValue');
  const navPre = inc('D19', 'prevValue');
  const soDu = dec(i.canDoi.find((r) => String(r.AccountNumber) === '1281')?.ClosingDebitAmount);

  return {
    month: String(i.month).padStart(2, '0'),
    year: String(i.year),
    prevYear: String(i.year - 1),
    lastDateOfMonthStr: ddmmyyyy(end),
    lastDateOfPreMonthStr: ddmmyyyy(preEnd),
    lastDateOfLastMonthPreYear: `31/12/${i.year - 1}`,
    diffDaysOrigin: String(diffDays),
    textQuarter: `Q${q.quarter}/${String(q.year).slice(2)}`,
    soDuTien: fmt2(bn(soDu)),
    tongCoTuc: viLocale(bn(tongCoTuc), 3, 3),
    coTucDetail,
    listExternalTextData,
    LNTT: bn(lntt).toFixed(2),
    LNDaThucHien: fmt2(bn(sp('D14', 'curAccValue'))),
    LNChuaThucHien: fmt2(bn(sp('D22', 'curAccValue'))),
    thuNhapTuHDDauTu: fmt2(bn(sp('D1', 'curAccValue'))),
    chiPhi: fmt2(bn(sp('D7', 'curAccValue'))),
    chiPhiTcam: fmt2(bn(sp('D8', 'curAccValue'))),
    tongKQHDChuaPhanPhoi: fmt2(bn(vcshCur.minus(inc('D18', 'curValue').times(10000)))),
    tongVCSH: {
      currValue: fmt2(bn(vcshCur)),
      preValue: fmt2(bn(vcshPre)),
      trendText: diffVcsh.isNeg() ? 'giảm' : 'tăng',
      percent: fmt2(bn(vcshPre).isZero() ? Z : diffVcsh.abs().div(bn(vcshPre)).times(100)),
    },
    giaTriCkNganHan: fmt2(bn(inc('D3', 'curValue'))),
    navCCQ: {
      currValue: fmt2(navCur),
      preValue: fmt2(navPre),
      initialValueDiff: trendInfo(navCur, new Decimal(10000)),
      prevDiff: trendInfo(navCur, navPre),
    },
  };
}
