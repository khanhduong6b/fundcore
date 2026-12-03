import { Money } from '@fundcore/kernel';
import type { LegacyCashFlow, LegacyContract, LegacyCustomer } from '../../../integration';
import { type LegacyClock, localDate } from '../legacy-date';

/** Khách hàng có dữ liệu ở Flex, bị loại khỏi báo cáo PCRT (finsupport: customer_code $ne 'CN-10001') */
export const PCRT_EXCLUDED_CUSTOMERS = ['CN-10001'] as const;
export const PCRT_LARGE_TRANSACTION = Money.of('400000000');

export type PcrtKey = 'CN_TN' | 'TC_TN' | 'CN_NN' | 'TC_NN';
export interface PcrtStat {
  CN_TN: number;
  TC_TN: number;
  CN_NN: number;
  TC_NN: number;
}
export interface PcrtChange {
  readonly key: PcrtKey;
  readonly customer: LegacyCustomer;
  readonly contract: LegacyContract;
  readonly docNoOrigin: string;
}

/** bỏ hậu tố phụ lục '/PL…' khỏi số HĐ */
export const contractOrigin = (docNo: string | null) => (docNo ?? '').replace(/\/PL[^/]*$/, '');

/** CN = mã KH bắt đầu 'CN' (cá nhân), TN = language 'vi' (trong nước) */
export function pcrtKey(customerCode: string | null | undefined, language: string | null | undefined): PcrtKey {
  const cn = customerCode?.startsWith('CN') ?? false;
  const tn = language?.toLowerCase() === 'vi';
  return `${cn ? 'CN' : 'TC'}_${tn ? 'TN' : 'NN'}` as PcrtKey;
}

export const emptyStat = (): PcrtStat => ({ CN_TN: 0, TC_TN: 0, CN_NN: 0, TC_NN: 0 });

export function countByKey(customers: readonly LegacyCustomer[]): PcrtStat {
  const s = emptyStat();
  // buildStatistic: isTN = language === 'vi' (phân biệt hoa thường)
  for (const c of customers)
    s[`${c.customerCode.startsWith('CN') ? 'CN' : 'TC'}_${c.language === 'vi' ? 'TN' : 'NN'}` as PcrtKey]++;
  return s;
}

/** dateInt địa phương của `new Date(x)` – null => 1970-01-01 (không bao giờ nằm trong kỳ), khác getStrDate(null) */
const dateIntOfNewDate = (instant: string | null, clock: LegacyClock): number =>
  localDate(instant ?? '1970-01-01T00:00:00.000Z', clock.tz)?.toDateInt() ?? 19700101;

/**
 * Tăng/giảm KH trong kỳ (buildDiffStatistic):
 *  - tăng: HĐ gốc (không phải phụ lục) có startingDate trong kỳ
 *  - giảm: HĐ có finishedDate trong kỳ và là HĐ kết thúc muộn nhất của cùng HĐ gốc
 * KHÁC BIỆT CÓ CHỦ ĐÍCH (D5): finsupport phân loại theo `contract.customer_code` (phần tử HĐ thường không có trường này
 * => mọi biến động bị tính là Tổ chức). fundcore dùng customer_code của HĐ nếu có, nếu không thì của khách hàng.
 */
export function pcrtChanges(customers: readonly LegacyCustomer[], fromInt: number, toInt: number, clock: LegacyClock) {
  const increase: PcrtChange[] = [];
  const decrease: PcrtChange[] = [];
  for (const c of customers) {
    for (const k of c.contracts) {
      const start = dateIntOfNewDate(k.startingDate, clock);
      const finished = dateIntOfNewDate(k.finishedDate, clock);
      const origin = contractOrigin(k.docNo);
      const key = pcrtKey(k.customerCode ?? c.customerCode, c.language);
      if (fromInt <= start && start <= toInt && origin === (k.docNo ?? ''))
        increase.push({ key, customer: c, contract: k, docNoOrigin: origin });
      if (fromInt <= finished && finished <= toInt) {
        const last = c.contracts
          .filter((x) => contractOrigin(x.docNo) === origin)
          .sort((a, b) => Date.parse(b.finishedDate ?? '1970-01-01') - Date.parse(a.finishedDate ?? '1970-01-01'))[0];
        if (last?.docNo === k.docNo) decrease.push({ key, customer: c, contract: k, docNoOrigin: origin });
      }
    }
  }
  const tally = (xs: PcrtChange[]) => {
    const s = emptyStat();
    for (const x of xs) s[x.key]++;
    return s;
  };
  return { increase, decrease, increaseStat: tally(increase), decreaseStat: tally(decrease) };
}

export const largeTransactions = (flows: readonly LegacyCashFlow[]) =>
  flows.filter((f) => Money.of(f.amount).amount.abs().greaterThan(PCRT_LARGE_TRANSACTION.amount));
