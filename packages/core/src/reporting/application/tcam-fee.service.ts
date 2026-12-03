import { BusinessDate, Money, toDecimal } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import {
  FINSUPPORT_READ_PORT,
  type FinsupportReadPort,
  type LegacyCashFlow,
  type LegacyContract,
  type LegacyContractTerms,
  type LegacyCustomer,
} from '../../integration';
import { type LegacyClock, legacyLocalDateInt, localDate } from '../domain/legacy-date';
import {
  feesNeedsCarryForward,
  selectContractForFees,
  selectContractForPresumed,
  selectContractForQldm,
} from '../domain/tcam/contract-selection';
import {
  computeFees,
  type FeeComputation,
  type FeeLineInput,
  type FeeRates,
  legacyRound,
} from '../domain/tcam/fee-calculator';
import { WorkingDays } from './working-days';

export const FEE_EXPENSE_CODES = ['NB101', 'NB201', 'NB102'] as const;

export interface FeeRun {
  readonly customer: LegacyCustomer;
  readonly contract: LegacyContract;
  readonly terms: LegacyContractTerms | null;
  readonly rates: FeeRates;
  readonly navDateInt: number | null;
  readonly computation: FeeComputation;
}

export interface QldmFeeRun extends FeeRun {
  readonly nb607: Money;
  readonly newNav: Money;
  readonly lastSubmitDateInt: number | null;
}

function ratesOf(t: LegacyContractTerms | null): FeeRates {
  return {
    profitsHopeRate: toDecimal(t?.profitsHopeRate ?? '0'),
    profitsManagementRate: toDecimal(t?.profitsManagementRate ?? '0'),
    managementFeeRate: toDecimal(t?.managementFeeRate ?? '0'),
    resultsBonusRate: toDecimal(t?.resultsBonusRate ?? '0'),
  };
}

/**
 * Điều phối tính phí TCAM-QLDM: lấy dữ liệu qua FinsupportReadPort (read-only),
 * chọn HĐ / dòng vốn đúng như finsupport, rồi gọi hàm tính thuần `computeFees`.
 */
@Injectable()
export class TcamFeeService {
  constructor(
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
    private readonly workingDays: WorkingDays,
  ) {}

  private line(cf: LegacyCashFlow, clock: LegacyClock): FeeLineInput {
    return { amount: Money.of(cf.amount), expenseCode: cf.expenseCode, docDate: localDate(cf.docDate, clock.tz) };
  }

  /** ngày làm việc ≥ ngày bắt đầu HĐ (next1day của finsupport) */
  private async nextWorkingAfterStart(contract: LegacyContract, clock: LegacyClock): Promise<BusinessDate> {
    const start = BusinessDate.fromDateInt(legacyLocalDateInt(contract.startingDate, clock));
    return this.workingDays.nearestOnOrAfter(start);
  }

  private async navFor(customerCode: string, dateInt: number, fallback: 'lt' | 'lte') {
    return (
      (await this.fs.findNav(customerCode, dateInt, 'eq')) ?? (await this.fs.findNav(customerCode, dateInt, fallback))
    );
  }

  /** = calculateFees(dateInt, customer) – job lưu tcam_qlts_customer_fee */
  async actual(customer: LegacyCustomer, dateInt: number, clock: LegacyClock): Promise<FeeRun | null> {
    const contract = selectContractForFees(customer.contracts, dateInt, clock);
    if (!contract) return null;
    const terms = contract.docNo ? await this.fs.getContractTerms(contract.docNo) : null;
    const nav = await this.navFor(customer.customerCode, dateInt, 'lt');
    const cashflow = await this.fs.listCashFlows({
      customerCode: customer.customerCode,
      expenseCodes: FEE_EXPENSE_CODES,
      fromDateInt: legacyLocalDateInt(contract.startingDate, clock),
      toDateInt: dateInt,
    });
    const lines = cashflow.map((c) => this.line(c, clock));
    if (feesNeedsCarryForward(customer.contracts, dateInt, clock) && customer.depositAccountCode) {
      const last = await this.fs.findLastSubmittedNav({ clientId: customer.depositAccountCode }, dateInt, 'lt');
      if (last?.newNav && last.dateInt < dateInt) {
        const docDate =
          localDate(terms?.effectiveDate, clock.tz) ?? (await this.nextWorkingAfterStart(contract, clock));
        lines.push({ amount: legacyRound(Money.of(last.newNav)), expenseCode: 'VonKyMoi', docDate, synthetic: true });
      }
    }
    const rates = ratesOf(terms);
    const computation = computeFees({
      nav: nav ? Money.of(nav.nav) : Money.zero(),
      lines,
      rates,
      endDate: BusinessDate.fromDateInt(dateInt),
      roundProfitHopePerLine: false,
    });
    return { customer, contract, terms, rates, navDateInt: nav?.dateInt ?? null, computation };
  }

  /** = calculatePresumedFees(dateInt, customer) – phí giả định đến ngày dự kiến kết thúc HĐ */
  async presumed(customer: LegacyCustomer, dateInt: number, clock: LegacyClock): Promise<FeeRun | null> {
    const contract = selectContractForPresumed(customer.contracts, dateInt, clock);
    if (!contract) return null;
    const terms = contract.docNo ? await this.fs.getContractTerms(contract.docNo) : null;
    const nav = await this.navFor(customer.customerCode, dateInt, 'lt');
    const cashflow = await this.fs.listCashFlows({
      customerCode: customer.customerCode,
      expenseCodes: FEE_EXPENSE_CODES,
      fromDateInt: legacyLocalDateInt(contract.startingDate, clock),
      toDateInt: dateInt,
    });
    const lines = cashflow.map((c) => this.line(c, clock));
    if (customer.contracts.length > 1) {
      const last = await this.fs.findLastSubmittedNav({ customerCode: customer.customerCode }, dateInt, 'lte');
      if (last?.newNav && last.dateInt < dateInt) {
        lines.push({
          amount: legacyRound(Money.of(last.newNav)),
          expenseCode: 'VonKyMoi',
          docDate: localDate(terms?.effectiveDate, clock.tz),
          synthetic: true,
        });
      }
    }
    const rates = ratesOf(terms);
    const computation = computeFees({
      nav: nav ? Money.of(nav.nav) : Money.zero(),
      lines,
      rates,
      endDate: localDate(terms?.estimatedCompletionDate, clock.tz),
      roundProfitHopePerLine: true,
    });
    return { customer, contract, terms, rates, navDateInt: nav?.dateInt ?? null, computation };
  }

  /** = getDataFeeQLDM(dateInt, customer_code) – phí tại kỳ chốt sổ (POST /tcam/qldm/dataFee) */
  async qldm(customerCode: string, dateInt: number, clock: LegacyClock): Promise<QldmFeeRun | null> {
    const customer = await this.fs.findCustomer(customerCode);
    if (!customer) return null;
    if (customer.status !== 'Active') return null;
    const contract = selectContractForQldm(customer.contracts, dateInt, clock);
    if (!contract) return null;
    const terms = contract.docNo ? await this.fs.getContractTerms(contract.docNo) : null;
    const nav = await this.navFor(customerCode, dateInt, 'lte');
    if (!nav) return null;
    const cb = await this.fs.findCbFactors(customerCode, dateInt);
    const nb607 = Money.of(cb?.phaiTraDetails.find((d) => d.expenseCatgCode === 'NB607')?.amount ?? '0');
    let navAmount = Money.of(nav.nav);
    if (!nb607.isZero() && nav.dateInt === dateInt) navAmount = navAmount.plus(nb607);

    const last = await this.fs.findLastSubmittedNav({ customerCode }, dateInt, 'lte');
    let lines: FeeLineInput[];
    if (last?.newNav && last.dateInt <= dateInt) {
      const cf = await this.fs.listCashFlows({
        customerCode,
        expenseCodes: FEE_EXPENSE_CODES,
        fromDateInt: last.dateInt,
        toDateInt: dateInt,
      });
      lines = cf.map((c) => this.line(c, clock));
      lines.push({
        amount: legacyRound(Money.of(last.newNav)),
        expenseCode: 'NB101',
        docDate: localDate(terms?.effectiveDate, clock.tz),
        synthetic: true,
      });
    } else {
      const cf = await this.fs.listCashFlows({ customerCode, expenseCodes: FEE_EXPENSE_CODES, toDateInt: dateInt });
      lines = cf.map((c) => this.line(c, clock));
    }
    if (lines.length === 0) return null;
    const rates = ratesOf(terms);
    const computation = computeFees({
      nav: navAmount,
      lines,
      rates,
      endDate: BusinessDate.fromDateInt(dateInt),
      roundProfitHopePerLine: false,
    });
    return {
      customer,
      contract,
      terms,
      rates,
      navDateInt: nav.dateInt,
      computation,
      nb607,
      newNav: navAmount.minus(computation.summary.totalFee),
      lastSubmitDateInt: last?.dateInt ?? null,
    };
  }
}
