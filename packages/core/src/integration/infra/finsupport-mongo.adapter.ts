import { Decimal } from '@fundcore/kernel';
import type mongoose from 'mongoose';
import type {
  CashFlowV2Query,
  FinsupportReadPort,
  LegacyCashFlow,
  LegacyCbFactors,
  LegacyContract,
  LegacyCustomer,
  LegacyNav,
  LegacyOption,
  LegacyStoredFee,
  LegacyTwr,
} from '../domain/finsupport-ports';
import {
  legacyDecimal,
  legacyDecimalOrNull,
  legacyInstant,
  legacyInt,
  legacyString,
  numericFields,
} from './legacy-values';

type Db = mongoose.mongo.Db;
type Doc = Record<string, unknown>;

/**
 * Tên collection thật của finsupport: model Mongoose không khai báo `collection` nên tên bị
 * pluralize (vd model 'tcam_qlts_customer' -> collection 'tcam_qlts_customers').
 */
export const FINSUPPORT_COLLECTIONS = {
  customer: 'tcam_qlts_customers',
  nav: 'tcam_qlts_navs',
  cashflow: 'tcam_qlts_bravo_cashflows',
  cashflowV2: 'tcam_qlts_bravo_cashflow_v2',
  b30BizDoc: 'tcam_qlts_bravo_b30bizdocs',
  cbFactors: 'tcam_qlts_cbfactors',
  cashBalance: 'tcam_qlts_customer_cashbalances',
  customerFee: 'tcam_qlts_customer_fees',
  presumedFee: 'tcam_qlts_customer_presumedfees',
  twr: 'tcam_qlts_twrs',
  currentCapital: 'tcam_qlts_current_capitals',
  reportData: 'tcam_qlts_report_datas',
  group: 'tcam_qlts_groups',
  groupAccess: 'tcam_qlts_group_accesses',
  accountName: 'tcam_qldm_account_names',
  expenseCatgName: 'tcam_qldm_expense_catg_names',
  configReport: 'tcsc_fin_tcam_config_reports',
  dailyIndex: 'mdds_daily_index_datas',
  xuatNhapTon: 'tcam_qlts_tong_hop_xuat_nhap_tons',
  stockTradingData: 'tcsc_stock_trading_data',
  symbolBranch: 'tcsc_symbol_branches',
  tcgfNav: 'tcsc_fin_tcgf_navs',
  tcgfMonthlyReport: 'tcsc_fin_tcgf_monthly_reports',
  fiinTradingData: 'tcsc_fiin_trading_datas',
  tcgfDanhMuc: 'tcgf_danh_mucs',
  contract: 'tcam_qlts_contracts',
  soTongHopTaiKhoan: 'tcam_sotonghoptaikhoans',
  tcgfCanDoiKeToan: 'tcsc_fin_tcgf_candoiketoans',
  tcamChiPhi: 'tcam_qlts_chi_phis',
  tcamBalanceSheet: 'tcam_qlts_balance_sheets',
  tcamBangKeChungTu: 'tcam_bangkechungtus',
  tcgfInvestorBalance: 'tcsc_fin_tcgf_investor_balances',
  tcgfNdtCcq: 'tcsc_fin_tcgf_baocaotonghopndtccqs',
  tcgfInvestorCcqTrans: 'tcsc_fin_tcgf_investorccqtrans',
  tcgfCtvSetting: 'tcam_qlts_tcgf_ctv_settings',
  tcgfCtvFeeData: 'tcam_qlts_tcgf_ctv_fee_datas',
  tcgfCtvFeeDataDetail: 'tcam_qlts_tcgf_ctv_fee_data_details',
  tcgfLimitedIndicators: 'tcsc_fin_tcgf_limitedindicators_dailies',
  tcgfCdktDaily: 'tcsc_fin_tcgf_candoiketoan_datebydates',
  tcgfXntDaily: 'tcsc_fin_tcgf_tonghopnhapxuatton_datebydates',
  tcifAccountBalance: 'tcam_tcif_account_balances',
  tcifInvestmentActivities: 'tcam_tcif_investment_activities',
  tcgfXuatNhapTonCcq: 'tcsc_fin_tcgf_xuatnhaptonccqs',
  tcgfNavManualInput: 'tcsc_fin_tcgf_nav_report_manualinputs',
  bravoStockPortfolio: 'tcam_qlts_bravo_stockportfolios',
  flexStockPortfolio: 'tcam_qlts_flex_stockportfolios',
  manualCbFactor: 'tcam_qlts_manual_cbfactors',
  beta: 'tcsc_fiin_betas',
  navReport: 'tcam_qlts_nav_reports',
  bravoBangKeChungTu: 'bravo_tcam_bangkechungtus',
  allocation: 'tcam_qlts_allocations',
} as const;

const WARNING_OVER_THRESHOLD = 'Cảnh báo vượt ngưỡng tỷ trọng giao dịch';

/** Adapter đọc Mongo finsupport. Chỉ dùng find/countDocuments/aggregate đọc; không ghi. */
export class FinsupportMongoAdapter implements FinsupportReadPort {
  readonly system = 'FINSUPPORT' as const;

  constructor(
    private readonly db: Db,
    private readonly usersCollection = 'users',
  ) {}

  private col(name: string) {
    return this.db.collection<Doc>(name);
  }

  async listCustomers(): Promise<LegacyCustomer[]> {
    const docs = await this.col(FINSUPPORT_COLLECTIONS.customer).find({}).toArray();
    return docs.map(toCustomer).filter((c): c is LegacyCustomer => c !== null);
  }

  async findCustomer(customerCode: string): Promise<LegacyCustomer | null> {
    const d = await this.col(FINSUPPORT_COLLECTIONS.customer).findOne({ customer_code: customerCode });
    return d ? toCustomer(d) : null;
  }

  async getContractTerms(docNo: string) {
    const d = await this.col(FINSUPPORT_COLLECTIONS.b30BizDoc).findOne({ docNo });
    if (!d) return null;
    return {
      docNo,
      profitsHopeRate: legacyDecimal(d.profitsHopeRate),
      profitsManagementRate: legacyDecimal(d.profitsManagementRate),
      managementFeeRate: legacyDecimal(d.managementfeeRate),
      resultsBonusRate: legacyDecimal(d.resultsBonusRate),
      effectiveDate: legacyInstant(d.effectiveDate),
      estimatedCompletionDate: legacyInstant(d.estimatedCompletionDate),
    };
  }

  async findNav(customerCode: string, dateInt: number, op: 'eq' | 'lt' | 'lte'): Promise<LegacyNav | null> {
    const cond = op === 'eq' ? dateInt : { [`$${op}`]: dateInt };
    const d = await this.col(FINSUPPORT_COLLECTIONS.nav).findOne(
      { customer_code: customerCode, dateInt: cond },
      { sort: { dateInt: -1 } },
    );
    return d ? toNav(d) : null;
  }

  async findLastSubmittedNav(
    key: { clientId: string } | { customerCode: string },
    dateInt: number,
    op: 'lt' | 'lte',
  ): Promise<LegacyNav | null> {
    const k = 'clientId' in key ? { client_id: key.clientId } : { customer_code: key.customerCode };
    const d = await this.col(FINSUPPORT_COLLECTIONS.nav).findOne(
      { ...k, newNav: { $exists: true }, dateInt: { [`$${op}`]: dateInt } },
      { sort: { dateInt: -1 } },
    );
    return d ? toNav(d) : null;
  }

  async listNavsByDate(dateInt: number): Promise<LegacyNav[]> {
    const docs = await this.col(FINSUPPORT_COLLECTIONS.nav).find({ dateInt }).toArray();
    return docs.map(toNav);
  }

  async listCashFlows(q: {
    customerCode: string;
    fromDateInt?: number;
    toDateInt: number;
    expenseCodes?: readonly string[];
    order?: 'desc' | 'natural';
  }): Promise<LegacyCashFlow[]> {
    const filter: Doc = { customer_code: q.customerCode, dateInt: { $lte: q.toDateInt } };
    if (q.fromDateInt !== undefined) filter.dateInt = { $gte: q.fromDateInt, $lte: q.toDateInt };
    if (q.expenseCodes) filter.expense_code = { $in: [...q.expenseCodes] };
    const docs = await this.col(FINSUPPORT_COLLECTIONS.cashflow)
      .find(filter, q.order === 'natural' ? {} : { sort: { dateInt: -1 } })
      .toArray();
    return docs.map(toCashFlow);
  }

  async listCashFlowsInRange(q: {
    fromDateInt: number;
    toDateInt: number;
    expenseCodes: readonly string[];
    excludeCustomerCodes?: readonly string[];
  }): Promise<LegacyCashFlow[]> {
    const filter: Doc = {
      dateInt: { $gte: q.fromDateInt, $lte: q.toDateInt },
      expense_code: { $in: [...q.expenseCodes] },
    };
    if (q.excludeCustomerCodes?.length) filter.customer_code = { $nin: [...q.excludeCustomerCodes] };
    const docs = await this.col(FINSUPPORT_COLLECTIONS.cashflow).find(filter).toArray();
    return docs.map(toCashFlow);
  }

  async listCashFlowsV2(q: CashFlowV2Query) {
    const filter: Doc = {};
    if (q.fromDateInt !== undefined || q.toDateInt !== undefined) {
      const r: Doc = {};
      if (q.fromDateInt !== undefined) r.$gte = q.fromDateInt;
      if (q.toDateInt !== undefined) r.$lte = q.toDateInt;
      filter.dateInt = r;
    }
    if (q.customerCode) filter.customer_code = q.customerCode;
    if (q.account) filter.Account = q.account;
    if (q.expenseCatgCode) filter.ExpenseCatgCode = q.expenseCatgCode;
    const c = this.col(FINSUPPORT_COLLECTIONS.cashflowV2);
    const total = await c.countDocuments(filter);
    const docs = await c
      .find(filter, { sort: { dateInt: 1, customer_code: 1 }, skip: (q.page - 1) * q.size, limit: q.size })
      .toArray();
    return { rows: docs.map(toCashFlow), total };
  }

  async cashFlowFilterOptions() {
    const opts = async (name: string, valueKey: string, nameKey: string): Promise<LegacyOption[]> => {
      const docs = await this.col(name)
        .find(
          { [valueKey]: { $exists: true, $ne: '' } },
          { projection: { [valueKey]: 1, [nameKey]: 1 }, sort: { [valueKey]: 1 } },
        )
        .toArray();
      const seen = new Set<string>();
      const out: LegacyOption[] = [];
      for (const d of docs) {
        const value = String(d[valueKey] ?? '').trim();
        if (!value || seen.has(value)) continue;
        seen.add(value);
        out.push({ value, name: String(d[nameKey] ?? '').trim() });
      }
      return out;
    };
    const [customers, accounts, expenseCategories] = await Promise.all([
      opts(FINSUPPORT_COLLECTIONS.customer, 'customer_code', 'customerName'),
      opts(FINSUPPORT_COLLECTIONS.accountName, 'account', 'name'),
      opts(FINSUPPORT_COLLECTIONS.expenseCatgName, 'code', 'name'),
    ]);
    return { customers, accounts, expenseCategories };
  }

  async findCbFactors(customerCode: string, dateInt: number) {
    const d = await this.col(FINSUPPORT_COLLECTIONS.cbFactors).findOne({ customer_code: customerCode, dateInt });
    return d ? { ...toCbFactors(d), customerCode } : null;
  }

  async listCashBalancesByDate(dateInt: number) {
    const docs = await this.col(FINSUPPORT_COLLECTIONS.cashBalance).find({ dateInt }).toArray();
    return docs.map((d) => ({ clientId: String(d.client_id ?? ''), dateInt, amount: legacyDecimal(d.amount) }));
  }

  async listStoredFees(
    kind: 'fee' | 'presumed',
    q: { dateInt: number; customerCode?: string },
  ): Promise<LegacyStoredFee[]> {
    const name = kind === 'fee' ? FINSUPPORT_COLLECTIONS.customerFee : FINSUPPORT_COLLECTIONS.presumedFee;
    const filter: Doc = { dateInt: q.dateInt };
    if (q.customerCode) filter.customerCode = q.customerCode;
    const docs = await this.col(name).find(filter).toArray();
    return docs.map((d) => ({
      customerCode: legacyString(d.customerCode),
      clientId: legacyString(d.client_id),
      customerName: legacyString(d.customerName),
      dateInt: legacyInt(d.dateInt),
      values: numericFields(d, ['dateInt']),
      listFees: (Array.isArray(d.listFees) ? (d.listFees as Doc[]) : []).map((f) => {
        const out: Record<string, string | null> = { ...numericFields(f, ['dateInt']) };
        out.expense_code = legacyString(f.expense_code);
        out.docdate = legacyInstant(f.docdate);
        return out;
      }),
    }));
  }

  async listTwr(clientId: string, fromDateInt: number, toDateInt: number): Promise<LegacyTwr[]> {
    const docs = await this.col(FINSUPPORT_COLLECTIONS.twr)
      .find({ client_id: clientId, dateInt: { $gte: fromDateInt, $lte: toDateInt } }, { sort: { dateInt: 1 } })
      .toArray();
    return docs.map(toTwr);
  }

  async findTwrAt(pairs: readonly { clientId: string; dateInt: number }[]): Promise<LegacyTwr[]> {
    if (pairs.length === 0) return [];
    const docs = await this.col(FINSUPPORT_COLLECTIONS.twr)
      .find({ $or: pairs.map((p) => ({ client_id: p.clientId, dateInt: p.dateInt })) })
      .toArray();
    return docs.map(toTwr);
  }

  async findIndexOnOrBefore(symbol: string, dateInt: number) {
    const d = await this.col(FINSUPPORT_COLLECTIONS.dailyIndex).findOne(
      { symbol, dateInt: { $lte: dateInt } },
      { sort: { dateInt: -1 } },
    );
    return d ? { dateInt: legacyInt(d.dateInt), value: legacyDecimal(d.valueIndexes) } : null;
  }

  async listIndex(symbol: string, fromDateInt: number, toDateInt: number) {
    const docs = await this.col(FINSUPPORT_COLLECTIONS.dailyIndex)
      .find({ symbol, dateInt: { $gte: fromDateInt, $lte: toDateInt } }, { sort: { dateInt: 1 } })
      .toArray();
    return docs.map((d) => ({ dateInt: legacyInt(d.dateInt), value: legacyDecimal(d.valueIndexes) }));
  }

  async listCurrentCapital(fromDateInt: number, toDateInt: number) {
    const docs = await this.col(FINSUPPORT_COLLECTIONS.currentCapital)
      .find(
        { dateInt: { $gte: fromDateInt, $lte: toDateInt } },
        { sort: { dateInt: 1 }, projection: { total: 1, dateInt: 1 } },
      )
      .toArray();
    return docs.map((d) => ({ dateInt: legacyInt(d.dateInt), total: legacyDecimal(d.total) }));
  }

  async getDanhMucSnapshot(dateInt: number) {
    const d = await this.col(FINSUPPORT_COLLECTIONS.reportData).findOne({ dateInt }, { projection: { danhMuc: 1 } });
    if (!d || !Array.isArray(d.danhMuc)) return null;
    return (d.danhMuc as Doc[]).map((r) => ({
      clientId: String(r.client_id ?? ''),
      customerCode: String(r.customer_code ?? ''),
      values: numericFields(r, ['dateInt']),
    }));
  }

  async listGroupNames(): Promise<string[]> {
    const docs = await this.col(FINSUPPORT_COLLECTIONS.group)
      .find({}, { projection: { name: 1 } })
      .toArray();
    return docs.map((d) => String(d.name ?? '')).filter(Boolean);
  }

  async getAccessCustomerIds(email: string): Promise<string[]> {
    const user = await this.col(this.usersCollection).findOne({ email });
    if (!user) return [];
    const ids = [String(user._id), legacyString(user.id)].filter((x): x is string => !!x);
    const groups = await this.col(FINSUPPORT_COLLECTIONS.groupAccess)
      .find({ status: 'Active', staffs: { $in: ids } })
      .toArray();
    const out = new Set<string>();
    for (const g of groups) {
      for (const c of Array.isArray(g.customers) ? g.customers : []) {
        const s = String(c).trim();
        if (s) out.add(s);
      }
    }
    return [...out];
  }

  async getTransValueThresholds() {
    const d = await this.col(FINSUPPORT_COLLECTIONS.configReport).findOne({ configName: WARNING_OVER_THRESHOLD });
    const list = Array.isArray(d?.config) ? (d.config as Doc[]) : [];
    return list.map((x) => ({ securityCode: String(x.securityCode ?? ''), threshold: legacyDecimal(x.threshold) }));
  }

  async listSavedXuatNhapTon(dateInt: number) {
    return this.col(FINSUPPORT_COLLECTIONS.xuatNhapTon)
      .find({ dateInt }, { projection: { _id: 0, createdAt: 0, updatedAt: 0 } })
      .toArray();
  }

  async listClosePrices(dateInt: number, tickers: readonly string[]) {
    const docs = await this.col(FINSUPPORT_COLLECTIONS.stockTradingData)
      .find({ dateInt, ticker: { $in: [...tickers] } }, { projection: { ticker: 1, close: 1, open: 1 } })
      .toArray();
    return docs.map((d) => ({
      ticker: String(d.ticker ?? ''),
      close: legacyDecimal(d.close),
      open: legacyDecimalOrNull(d.open),
      hasClose: d.close !== null && d.close !== undefined,
    }));
  }

  async listClosePricesOnOrBefore(dateInt: number, tickers: readonly string[]) {
    const exact = await this.listClosePrices(dateInt, tickers);
    if (exact.length || !tickers.length) return { dateInt: exact.length ? dateInt : null, rows: exact };
    const nearest = await this.col(FINSUPPORT_COLLECTIONS.stockTradingData)
      .find({ dateInt: { $lt: dateInt }, ticker: { $in: [...tickers] } }, { projection: { dateInt: 1 } })
      .sort({ dateInt: -1 })
      .limit(1)
      .next();
    const d = nearest ? Number(nearest.dateInt) : null;
    return { dateInt: d, rows: d ? await this.listClosePrices(d, tickers) : [] };
  }

  async listSymbolBranches(symbols: readonly string[]) {
    const docs = await this.col(FINSUPPORT_COLLECTIONS.symbolBranch)
      .find({ symbol: { $in: [...symbols] } })
      .toArray();
    return docs.map((d) => ({
      clientId: legacyString(d.client_id),
      customerCode: legacyString(d.customer_code),
      symbol: String(d.symbol ?? ''),
      branchLevel2: legacyString(d.BranchLevel2),
      index: legacyString(d.index),
    }));
  }

  async listTcifAccountBalances(years: readonly number[], accounts: readonly string[]) {
    const docs = await this.col(FINSUPPORT_COLLECTIONS.tcifAccountBalance)
      .find({ year: { $in: [...years] }, AccountNumber: { $in: [...accounts] } })
      .toArray();
    return docs.map((d) => ({
      year: legacyInt(d.year),
      month: legacyInt(d.month),
      dateInt: legacyInt(d.dateInt),
      accountNumber: String(d.AccountNumber ?? ''),
      closingDebit: legacyDecimal(d.ClosingDebitAmount),
      closingCredit: legacyDecimal(d.ClosingCreditAmount),
    }));
  }

  async listTcifInvestmentActivityD27(year: number, months: readonly number[]) {
    const docs = await this.col(FINSUPPORT_COLLECTIONS.tcifInvestmentActivities)
      .find(
        { reportType: 'month', year: String(year), month: { $in: months.map(String) } },
        { projection: { month: 1, 'cdts.D27.value': 1 } },
      )
      .toArray();
    return docs.map((d) => {
      const v = (d.cdts as { D27?: { value?: unknown } } | undefined)?.D27?.value;
      return { month: legacyInt(d.month), d27: v === undefined || v === null ? null : legacyDecimal(v) };
    });
  }

  async findTcifInvestmentActivity(filter: Readonly<Record<string, string>>) {
    const d = await this.col(FINSUPPORT_COLLECTIONS.tcifInvestmentActivities).findOne(
      { ...filter },
      { projection: { cdts: 1, kqhd: 1, other: 1, portfolios: 1, taiSanKhac: 1, totalIII: 1 } },
    );
    return d ? (d as unknown as Awaited<ReturnType<FinsupportReadPort['findTcifInvestmentActivity']>>) : null;
  }

  async listTcgfMonthlyReports(periods: readonly { readonly year: number; readonly month: number }[]) {
    if (!periods.length) return [];
    return this.col(FINSUPPORT_COLLECTIONS.tcgfMonthlyReport)
      .find(
        { $or: periods.map((p) => ({ year: p.year, month: p.month })) },
        { sort: { year: 1, month: 1 }, projection: { _id: 0, createdAt: 0, updatedAt: 0 } },
      )
      .toArray();
  }

  async listTcgfNavWithIndex(toDateInt: number) {
    const navs = await this.col(FINSUPPORT_COLLECTIONS.tcgfNav)
      .find({ dateInt: { $lte: toDateInt } }, { projection: { Quantity: 1, NAV: 1, UnitNAV: 1, dateInt: 1 } })
      .sort({ dateInt: -1 })
      .toArray();
    const ints = [...new Set(navs.map((n) => legacyInt(n.dateInt)))];
    const idx = ints.length
      ? await this.col(FINSUPPORT_COLLECTIONS.fiinTradingData)
          .find({ dateInt: { $in: ints } }, { projection: { dateInt: 1, value: 1 } })
          .toArray()
      : [];
    const byDate = new Map<number, unknown[]>();
    for (const d of idx) {
      const k = legacyInt(d.dateInt);
      byDate.set(k, [...(byDate.get(k) ?? []), d.value]);
    }
    return navs.flatMap((n) => {
      const di = legacyInt(n.dateInt);
      const base = {
        dateInt: di,
        quantity: legacyDecimalOrNull(n.Quantity),
        nav: legacyDecimalOrNull(n.NAV),
        unitNav: legacyDecimalOrNull(n.UnitNAV),
      };
      const vs = byDate.get(di);
      return vs?.length ? vs.map((v) => ({ ...base, vnIndex: legacyDecimalOrNull(v) })) : [{ ...base, vnIndex: null }];
    });
  }

  async listTcgfCcqByCustomers(codes: readonly string[], toDateInt: number) {
    if (!codes.length) return [];
    return this.col(FINSUPPORT_COLLECTIONS.tcgfXuatNhapTonCcq)
      .find({ dateInt: { $lte: toDateInt }, CustomerCode: { $in: [...codes] } }, { projection: { _id: 0 } })
      .toArray();
  }

  async listTcgfCdktDaily(fromDateInt: number, toDateInt: number) {
    return this.col(FINSUPPORT_COLLECTIONS.tcgfCdktDaily)
      .find(
        { dateInt: { $gte: fromDateInt, $lte: toDateInt } },
        { sort: { dateInt: 1 }, projection: { _id: 0, createdAt: 0, updatedAt: 0 } },
      )
      .toArray();
  }

  async listTcgfXntDaily(dateInt: number) {
    return this.col(FINSUPPORT_COLLECTIONS.tcgfXntDaily)
      .find({ dateInt }, { projection: { _id: 0, createdAt: 0, updatedAt: 0 } })
      .toArray();
  }

  async listTcgfDanhMuc(fromDateInt: number, toDateInt: number, sellOnly: boolean) {
    const q: Record<string, unknown> = { dateInt: { $gte: fromDateInt, $lte: toDateInt } };
    if (sellOnly) q.deliveryQuantity = { $ne: 0, $exists: true };
    return this.col(FINSUPPORT_COLLECTIONS.tcgfDanhMuc)
      .find(q, { projection: { _id: 0 } })
      .toArray();
  }

  async listTcgfInvestorSources(dateInt: number) {
    const docs = await this.col(FINSUPPORT_COLLECTIONS.tcgfInvestorBalance)
      .aggregate([
        { $match: { date_int: dateInt, source_code_history: { $nin: ['889', '085', 'FPLATFORM'] } } },
        { $group: { _id: { source_code_history: '$source_code_history', investor_number: '$investor_number' } } },
      ])
      .toArray();
    return docs.map((d) => {
      const id = d._id as { source_code_history?: unknown; investor_number?: unknown };
      return { source: String(id.source_code_history ?? ''), investor: String(id.investor_number ?? '') };
    });
  }

  async listTcgfNdtCcqNav(fromDateInt: number, toDateInt: number) {
    return this.col(FINSUPPORT_COLLECTIONS.tcgfNdtCcq)
      .find(
        { dateInt: { $gte: fromDateInt, $lte: toDateInt } },
        { projection: { _id: 0, NAV: 1, InvestorAccount: 1, dateInt: 1 } },
      )
      .toArray();
  }

  async listTcgfInvestorCcqTransFees(fromDateInt: number, toDateInt: number, activeOnly: boolean) {
    const q: Record<string, unknown> = { dateInt: { $gte: fromDateInt, $lte: toDateInt } };
    if (activeOnly) q.IsActive = true;
    return this.col(FINSUPPORT_COLLECTIONS.tcgfInvestorCcqTrans)
      .find(q, { projection: { _id: 0, S_ManagementFee: 1, InvestorAccount: 1, dateInt: 1 } })
      .toArray();
  }

  async listTcamCustomerCashBalances(clientId: string, dateInts: readonly number[]) {
    const docs = await this.col(FINSUPPORT_COLLECTIONS.cashBalance)
      .find(
        { dateInt: { $in: [...dateInts] }, client_id: clientId },
        { projection: { _id: 0, dateInt: 1, amount: 1 }, sort: { dateInt: 1 } },
      )
      .toArray();
    return docs.map((d) => ({ dateInt: legacyInt(d.dateInt), amount: legacyDecimal(d.amount) }));
  }

  async findCbFactorDetailsByClient(clientId: string, dateInt: number) {
    const d = await this.col(FINSUPPORT_COLLECTIONS.cbFactors).findOne({ dateInt, client_id: clientId });
    if (!d) return null;
    const det = (v: unknown) =>
      (Array.isArray(v) ? (v as Doc[]) : []).map((x) => ({
        expenseCatgCode: String(x.ExpenseCatgCode ?? ''),
        accountCode: String(x.accountCode ?? ''),
        amount: legacyDecimal(x.amount),
      }));
    return { phaiThuDetails: det(d.phaiThuDetails), phaiTraDetails: det(d.phaiTraDetails) };
  }

  async findTcamContractProductType(customerCode: string, docNo: string) {
    const d = await this.col(FINSUPPORT_COLLECTIONS.contract).findOne(
      { customer_code: customerCode, docNo },
      { projection: { product_type: 1 } },
    );
    return d ? legacyString(d.product_type) : null;
  }

  async listTcamSoTongHopTaiKhoan(year: number, month?: number) {
    return this.col(FINSUPPORT_COLLECTIONS.soTongHopTaiKhoan)
      .find(month === undefined ? { year } : { year, month }, { projection: { _id: 0 } })
      .toArray();
  }

  async listTcamBangKeOpex(year: number, month: number) {
    return this.col(FINSUPPORT_COLLECTIONS.tcamBangKeChungTu)
      .find(
        { year, month, $or: [{ DebitAccount: { $regex: '^6' } }, { CreditAccount: { $regex: '^6' } }] },
        { projection: { _id: 0, Amount: 1, DeptCode: 1, ExpenseCatgCode: 1 } },
      )
      .toArray();
  }

  async listTcamChiPhi(year: number, months: readonly number[]) {
    return this.col(FINSUPPORT_COLLECTIONS.tcamChiPhi)
      .find(
        { year, month: { $in: [...months] } },
        { projection: { _id: 0, ExpenseCatgCode: 1, ExpenseCatgName: 1, Amount: 1, month: 1, year: 1 } },
      )
      .toArray();
  }

  async listTcamBalanceSheets(years: readonly number[]) {
    return this.col(FINSUPPORT_COLLECTIONS.tcamBalanceSheet)
      .find({ year: { $in: [...years] } }, { projection: { _id: 0 } })
      .toArray();
  }

  async listTcgfTaiSanRong(year: number, toMonth: number) {
    return this.col(FINSUPPORT_COLLECTIONS.tcgfCanDoiKeToan)
      .find(
        { year, month: { $in: Array.from({ length: toMonth }, (_, i) => i + 1) } },
        { projection: { _id: 0, year: 1, month: 1, TaiSanRongCuaQuy: 1 } },
      )
      .toArray();
  }

  async getTcgfCtvSetting() {
    return this.col(FINSUPPORT_COLLECTIONS.tcgfCtvSetting).findOne({}, { projection: { _id: 0 } });
  }

  async listTcgfCtvFeeData(year: number, month: number, detail: boolean) {
    return this.col(detail ? FINSUPPORT_COLLECTIONS.tcgfCtvFeeDataDetail : FINSUPPORT_COLLECTIONS.tcgfCtvFeeData)
      .find({ year, month, isLatest: true }, { projection: { _id: 0 } })
      .toArray();
  }

  async findTcgfLimitedIndicators(dateInt: number) {
    return this.col(FINSUPPORT_COLLECTIONS.tcgfLimitedIndicators).findOne({ dateInt }, { projection: { _id: 0 } });
  }

  async listTcgfUnitNavs() {
    const docs = await this.col(FINSUPPORT_COLLECTIONS.tcgfNav).find({}).sort({ dateInt: -1 }).toArray();
    return docs.map((d) => ({ dateInt: legacyInt(d.dateInt), unitNav: legacyDecimal(d.UnitNAV ?? d.UnitNav) }));
  }

  async listTcgfXuatNhapTonCcq(fromDateInt: number, toDateInt: number) {
    return this.col(FINSUPPORT_COLLECTIONS.tcgfXuatNhapTonCcq)
      .find({ dateInt: { $gte: fromDateInt, $lte: toDateInt } })
      .toArray();
  }

  async listTcgfNavManualInputs(dateInt: number) {
    const docs = await this.col(FINSUPPORT_COLLECTIONS.tcgfNavManualInput).find({ dateInt }).toArray();
    return docs.map((d) => ({
      inputKey: String(d.inputKey ?? ''),
      value: legacyDecimal(d.value),
      label: legacyString(d.label),
    }));
  }

  async findTcgfUnitNav(dateIntLte: number) {
    const d = await this.col(FINSUPPORT_COLLECTIONS.tcgfNav)
      .find({ dateInt: { $lte: dateIntLte } })
      .sort({ dateInt: -1 })
      .limit(1)
      .next();
    return d ? legacyDecimalOrNull(d.UnitNAV) : null;
  }
  async listBravoStockPortfolio(dateInt: number, customerCode?: string) {
    const docs = await this.col(FINSUPPORT_COLLECTIONS.bravoStockPortfolio)
      .find(customerCode ? { dateInt, customerCode } : { dateInt })
      .toArray();
    return docs.map((d) => ({
      customerCode: String(d.customerCode ?? ''),
      itemCode: String(d.itemCode ?? ''),
      itemName: legacyString(d.itemName),
      closeInventory: legacyDecimal(d.closeInventory),
      closeUnitCost: legacyDecimal(d.closeUnitCost),
      itemGroupCode: legacyString(d.itemGroupCode),
      stockExchangeCode: legacyString(d.stockExchangeCode),
      marketAmount: legacyDecimal(d.marketAmount),
    }));
  }

  async listAllocations(dateInt: number) {
    const docs = await this.col(FINSUPPORT_COLLECTIONS.allocation).find({ dateInt }).toArray();
    return docs.map((d) => ({
      dateInt,
      customerCode: String(d.customer_code ?? ''),
      customerName: legacyString(d.customer_name),
      bankAccountNo: legacyString(d.bank_account_no),
      stockCode: String(d.stock_code ?? ''),
      companyId: legacyString(d.company_id),
      allocationType: String(d.allocation_type ?? ''),
      volume: legacyDecimal(d.allocation_volume),
      amount: legacyDecimal(d.allocation_amount),
    }));
  }

  async listSubmittedNavs() {
    const docs = await this.col(FINSUPPORT_COLLECTIONS.nav)
      .find({ newNav: { $exists: true } })
      .toArray();
    return docs
      .filter((d) => d.newNav !== undefined && d.newNav !== null)
      .map((d) => ({
        customerCode: String(d.customer_code ?? ''),
        clientId: legacyString(d.client_id),
        dateInt: legacyInt(d.dateInt),
        newNav: legacyDecimal(d.newNav),
      }));
  }

  async listFlexStockPortfolio(dateInt: number, key?: { customerCode: string } | { clientId: string }) {
    const filter: Doc = !key
      ? { dateInt }
      : 'clientId' in key
        ? { dateInt, client_id: key.clientId }
        : { dateInt, customer_code: key.customerCode };
    const docs = await this.col(FINSUPPORT_COLLECTIONS.flexStockPortfolio).find(filter).toArray();
    return docs.map((d) => ({
      clientId: legacyString(d.client_id),
      customerCode: legacyString(d.customer_code),
      symbol: String(d.symbol ?? ''),
      assetId: String(d.asset_id ?? ''),
      volume: legacyDecimal(d.volume),
      costPrice: legacyDecimal(d.cost_price),
      description: legacyString(d.description),
    }));
  }

  async findLatestNavDateInt(
    kind: 'nav' | 'navReport',
    fromDateInt: number,
    toDateInt: number,
    excludeClientIds: readonly string[] = [],
  ) {
    const filter: Doc = { dateInt: { $gte: fromDateInt, $lte: toDateInt } };
    if (excludeClientIds.length) filter.client_id = { $nin: [...excludeClientIds] };
    const d = await this.col(kind === 'nav' ? FINSUPPORT_COLLECTIONS.nav : FINSUPPORT_COLLECTIONS.navReport)
      .find(filter, { projection: { dateInt: 1 } })
      .sort({ dateInt: -1 })
      .limit(1)
      .next();
    return d ? legacyInt(d.dateInt) : null;
  }

  async findQltsReportData(dateInt: number) {
    const d = await this.col(FINSUPPORT_COLLECTIONS.reportData).findOne({ dateInt });
    if (!d) return null;
    const rows = Array.isArray(d.danhMuc) ? d.danhMuc : [];
    let m = new Decimal(0);
    let p = new Decimal(0);
    for (const r of rows as Doc[]) {
      m = m.plus(legacyDecimal(r.managementFee));
      p = p.plus(legacyDecimal(r.performanceFee));
    }
    return { managementFee: m.toFixed(), performanceFee: p.toFixed() };
  }

  async listNavReportsByDate(dateInt: number) {
    const docs = await this.col(FINSUPPORT_COLLECTIONS.navReport).find({ dateInt }).toArray();
    return docs.map(toNav);
  }

  async listBravoVoucherDays(fromDateInt: number, toDateInt: number, customerId?: string) {
    // finsupport truyền CustomerId: undefined khi xem tất cả => mongoose bỏ điều kiện
    const filter: Doc = { dateInt: { $gte: fromDateInt, $lte: toDateInt } };
    if (customerId) filter.CustomerId = customerId;
    const docs = await this.col(FINSUPPORT_COLLECTIONS.bravoBangKeChungTu).find(filter).toArray();
    // finsupport lặp `doc[j]` như mảng; bản ghi thực có thể là mảng dòng (rows/data) – chấp nhận cả hai dạng (D12)
    return docs.map((d) => {
      const rows = Array.isArray(d.rows) ? d.rows : Array.isArray(d.data) ? d.data : [];
      return rows as Record<string, unknown>[];
    });
  }

  async listBetas() {
    const docs = await this.col(FINSUPPORT_COLLECTIONS.beta)
      .find({}, { projection: { ticker: 1, beta: 1 } })
      .toArray();
    return docs.map((d) => ({ ticker: String(d.ticker ?? ''), beta: legacyDecimalOrNull(d.beta) }));
  }

  async listCbFactorsByDate(dateInt: number) {
    const docs = await this.col(FINSUPPORT_COLLECTIONS.cbFactors).find({ dateInt }).toArray();
    return docs.map(toCbFactors);
  }

  async listManualCbFactors(customerCode: string, dateInt: number) {
    const docs = await this.col(FINSUPPORT_COLLECTIONS.manualCbFactor)
      .find({ customerCode, sDateInt: { $lte: dateInt }, eDateInt: { $gte: dateInt } })
      .toArray();
    return docs.map((d) => ({ description: legacyString(d.description), amount: legacyDecimal(d.amount) }));
  }
}

function toCbFactors(d: Doc): LegacyCbFactors {
  const details = (v: unknown) =>
    (Array.isArray(v) ? (v as Doc[]) : []).map((x) => ({
      description: legacyString(x.description ?? x.Description),
      expenseCatgCode: legacyString(x.ExpenseCatgCode ?? x.expenseCatgCode),
      amount: legacyDecimal(x.amount),
    }));
  return {
    dateInt: legacyInt(d.dateInt),
    clientId: legacyString(d.client_id),
    customerCode: String(d.customer_code ?? ''),
    phaiThu: legacyDecimal(d.phaiThu),
    phaiTra: legacyDecimal(d.phaiTra),
    phaiThuDetails: details(d.phaiThuDetails),
    phaiTraDetails: details(d.phaiTraDetails),
  };
}

function toContract(c: Doc): LegacyContract {
  return {
    depositAccountCode: legacyString(c.depositAccountCode),
    customerCode: legacyString(c.customer_code),
    customerId: legacyString(c.customerId),
    docNo: legacyString(c.docNo),
    productType: legacyString(c.product_type),
    startingDate: legacyInstant(c.startingDate),
    endingDate: legacyInstant(c.endingDate),
    finishedDate: legacyInstant(c.finishedDate),
    effectiveDate: legacyInstant(c.effectiveDate),
    estimatedCompletionDate: legacyInstant(c.estimatedCompletionDate),
  };
}

function toCustomer(d: Doc): LegacyCustomer | null {
  const code = legacyString(d.customer_code);
  if (!code) return null;
  return {
    customerCode: code,
    customerName: String(d.customerName ?? ''),
    depositAccountCode: legacyString(d.depositAccountCode),
    customerId: legacyString(d.customerId),
    status: legacyString(d.status),
    isQldm: d.isQldm === true,
    bankAccountNo: legacyString(d.bankAccountNo),
    email: legacyString(d.email),
    language: legacyString(d.language),
    contracts: (Array.isArray(d.listContracts) ? (d.listContracts as Doc[]) : []).map(toContract),
  };
}

function toNav(d: Doc): LegacyNav {
  return {
    clientId: String(d.client_id ?? ''),
    customerCode: String(d.customer_code ?? ''),
    dateInt: legacyInt(d.dateInt),
    nav: legacyDecimal(d.nav),
    stockValue: legacyDecimal(d.stockValue),
    stockVolume: legacyDecimal(d.stockVolume),
    cashValue: legacyDecimal(d.cashValue),
    newNav: 'newNav' in d ? legacyDecimalOrNull(d.newNav) : null,
  };
}

const CASHFLOW_KNOWN = new Set([
  '_id',
  'client_id',
  'docdate',
  'amount',
  'customer_code',
  'customer_name',
  'expense_code',
  'record_type',
  'dateInt',
  'createdAt',
  'updatedAt',
]);

function toCashFlow(d: Doc): LegacyCashFlow {
  const extra: Record<string, string | number | null> = {};
  for (const [k, v] of Object.entries(d)) {
    if (CASHFLOW_KNOWN.has(k)) continue;
    if (v instanceof Date) extra[k] = v.toISOString();
    else if (typeof v === 'number') extra[k] = legacyDecimal(v);
    else if (typeof v === 'string' || v === null) extra[k] = v;
  }
  return {
    clientId: legacyString(d.client_id),
    customerCode: String(d.customer_code ?? ''),
    customerName: legacyString(d.customer_name),
    expenseCode: String(d.expense_code ?? d.ExpenseCatgCode ?? ''),
    recordType: legacyString(d.record_type),
    dateInt: legacyInt(d.dateInt),
    docDate: legacyInstant(d.docdate),
    amount: legacyDecimal(d.amount),
    extra,
  };
}

function toTwr(d: Doc): LegacyTwr {
  return { clientId: String(d.client_id ?? ''), dateInt: legacyInt(d.dateInt), values: numericFields(d, ['dateInt']) };
}
