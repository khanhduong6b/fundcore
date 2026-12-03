import { Decimal } from '@fundcore/kernel';
import type { MisaRow } from '../../../integration';

const n = (v: unknown): Decimal => {
  if (v === null || v === undefined || v === '') return new Decimal(0);
  const s = String(v).trim();
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : new Decimal(0);
};
const Z = new Decimal(0);

export interface TcifProTradeSummary {
  readonly totalCashOut: Decimal;
  readonly totalCashIn: Decimal;
  readonly totalCostBuyMG: Decimal;
  readonly totalCostBuyXL: Decimal;
  readonly totalCostSellMG: Decimal;
  readonly totalCostSellXL: Decimal;
  readonly totalEndingCost: Decimal;
  readonly totalUnrealizedPnL: Decimal;
}

export const EMPTY_PRO_TRADE_SUMMARY: TcifProTradeSummary = {
  totalCashOut: Z,
  totalCashIn: Z,
  totalCostBuyMG: Z,
  totalCostBuyXL: Z,
  totalCostSellMG: Z,
  totalCostSellXL: Z,
  totalEndingCost: Z,
  totalUnrealizedPnL: Z,
};

export interface TcifNavDaily {
  readonly tongTSQuanLy: Decimal;
  readonly tienKhaDung: Decimal;
  readonly tienBanChoVe: Decimal;
  readonly chungKhoan: Decimal;
  readonly taiSanKhac: Decimal;
  readonly phaiThuPhaiTra: Decimal;
  readonly soDuNo112: Decimal;
  readonly soDuNo1281: Decimal;
  readonly soDuNo121114: Decimal;
  readonly phaiTraPhiHD: Decimal;
  readonly phaiThuCoTuc: Decimal;
  readonly phaiTraTienMuaCK: Decimal;
  readonly listCoTuc: readonly { title: string; value: Decimal }[];
}

function closingDebit(rows: readonly MisaRow[], account: string): Decimal {
  const r = rows.find((x) => String(x.AccountNumber ?? '') === account);
  return n(r?.ClosingDebitAmount);
}
function closingCreditNeg(rows: readonly MisaRow[], account: string): Decimal {
  const r = rows.find((x) => String(x.AccountNumber ?? '') === account);
  return n(r?.ClosingCreditAmount).negated();
}

/** = getDataReportNavDaily (phần số dư + cổ tức + cộng ProTrade summary T/T-1) */
export function computeTcifNavDaily(
  cdps: readonly MisaRow[],
  journal: readonly MisaRow[],
  proT: TcifProTradeSummary,
  proT1: TcifProTradeSummary,
): TcifNavDaily {
  const soDuNo112 = closingDebit(cdps, '112');
  const soDuNo1281 = closingDebit(cdps, '1281');
  const soDuNo121114 = closingDebit(cdps, '121114');
  const fees = ['3371', '33122', '3381', '335', '33121'].map((a) => closingCreditNeg(cdps, a));
  const phaiTraPhiHD = fees.reduce((a, b) => a.plus(b), Z);

  const debitByTicker = new Map<string, Decimal>();
  const creditByTicker = new Map<string, Decimal>();
  for (const item of journal) {
    const memo = String(item.JournalMemo ?? '');
    const maCK = memo.slice(-3).trim();
    if (!maCK) continue;
    if (String(item.AccountNumber) === '13182' && String(item.CorrespondingAccountNumber) === '5111') {
      debitByTicker.set(maCK, (debitByTicker.get(maCK) ?? Z).plus(n(item.DebitAmount)));
    }
    if (String(item.AccountNumber) === '11211' && String(item.CorrespondingAccountNumber) === '13182') {
      creditByTicker.set(maCK, (creditByTicker.get(maCK) ?? Z).plus(n(item.DebitAmount)));
    }
  }
  const listCoTuc: { title: string; value: Decimal }[] = [];
  let phaiThuCoTuc = Z;
  for (const ma of new Set([...debitByTicker.keys(), ...creditByTicker.keys()])) {
    const diff = (debitByTicker.get(ma) ?? Z).minus(creditByTicker.get(ma) ?? Z);
    if (!diff.isZero()) {
      listCoTuc.push({ title: `Cổ tức ${ma}`, value: diff });
      phaiThuCoTuc = phaiThuCoTuc.plus(diff);
    }
  }

  const phaiTraT = proT.totalCashOut.plus(proT.totalCostBuyMG).plus(proT.totalCostBuyXL).negated();
  const phaiTraT1 = proT1.totalCashOut.plus(proT1.totalCostBuyMG).plus(proT1.totalCostBuyXL).negated();
  const phaiTraTienMuaCK = phaiTraT.plus(phaiTraT1);
  const phaiThuT = proT.totalCashIn.minus(proT.totalCostSellMG).minus(proT.totalCostSellXL);
  const phaiThuT1 = proT1.totalCashIn.minus(proT1.totalCostSellMG).minus(proT1.totalCostSellXL);
  const tienBanChoVe = phaiThuT.plus(phaiThuT1);
  const chungKhoan = proT.totalEndingCost.plus(proT.totalUnrealizedPnL);
  const phaiThuPhaiTra = phaiThuCoTuc.plus(phaiTraPhiHD);
  const tienKhaDung = soDuNo112.plus(phaiTraTienMuaCK).plus(soDuNo1281);
  const tongTSQuanLy = tienKhaDung.plus(tienBanChoVe).plus(chungKhoan).plus(soDuNo121114).plus(phaiThuPhaiTra);

  return {
    tongTSQuanLy,
    tienKhaDung,
    tienBanChoVe,
    chungKhoan,
    taiSanKhac: soDuNo121114,
    phaiThuPhaiTra,
    soDuNo112,
    soDuNo1281,
    soDuNo121114,
    phaiTraPhiHD,
    phaiThuCoTuc,
    phaiTraTienMuaCK,
    listCoTuc,
  };
}

/** D16: finsupport dùng 2025-12-31 nếu mốc 6 tháng trước ≤ 2025-12-31 */
export function journalFromDateIso(busIso: string): string {
  // finsupport: new Date(year, month - 6, 0) với month 1–12 từ DD/MM/YYYY (JS month = số đó, không trừ 1)
  const [y, m] = busIso.split('-').map(Number) as [number, number];
  const start = new Date(y, m - 6, 0);
  const yyyy = start.getFullYear();
  const mm = String(start.getMonth() + 1).padStart(2, '0');
  const dd = String(start.getDate()).padStart(2, '0');
  const startIso = `${yyyy}-${mm}-${dd}`;
  const startInt = Number(startIso.replaceAll('-', ''));
  return startInt > 20251231 ? startIso : '2025-12-31';
}
