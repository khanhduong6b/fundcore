import type { DecimalString } from '@fundcore/contracts';

/**
 * Cổng đọc (READ-ONLY) dữ liệu Mongo của finsupport (collection tcam_qlts_*, tcam_tcif_*, tcsc_fin_*).
 * - Không có phương thức ghi.
 * - Số tiền float của finsupport được đổi sang chuỗi thập phân ngay tại adapter (DecimalString).
 * - Ngày dạng Date của finsupport giữ nguyên thời điểm (ISO instant) để domain tái hiện đúng
 *   cách finsupport đổi ngày (UTC hay giờ địa phương) - xem reporting/domain/legacy-date.ts.
 */
export type LegacyInstant = string | null;

export interface LegacyContract {
  readonly depositAccountCode: string | null;
  /** customer_code lưu trong phần tử listContracts (nếu có; finsupport PCRT đọc trường này) */
  readonly customerCode?: string | null;
  readonly customerId: string | null;
  readonly docNo: string | null;
  readonly productType: string | null;
  readonly startingDate: LegacyInstant;
  readonly endingDate: LegacyInstant;
  readonly finishedDate: LegacyInstant;
  readonly effectiveDate: LegacyInstant;
  readonly estimatedCompletionDate: LegacyInstant;
}

export interface LegacyCustomer {
  readonly customerCode: string;
  readonly customerName: string;
  /** depositAccountCode lưu trên document khách hàng (finsupport ghi đè theo HĐ hiện hành khi lấy danh sách) */
  readonly depositAccountCode: string | null;
  readonly customerId: string | null;
  readonly status: string | null;
  readonly isQldm: boolean;
  readonly bankAccountNo: string | null;
  readonly email: string | null;
  readonly language: string | null;
  readonly contracts: readonly LegacyContract[];
}

export interface LegacyNav {
  readonly clientId: string;
  readonly customerCode: string;
  readonly dateInt: number;
  readonly nav: DecimalString;
  readonly stockValue: DecimalString;
  readonly stockVolume: DecimalString;
  readonly cashValue: DecimalString;
  /** NAV mới sau chốt sổ (chỉ có ở ngày chốt) */
  readonly newNav: DecimalString | null;
}

export interface LegacyCashFlow {
  readonly clientId: string | null;
  readonly customerCode: string;
  readonly customerName: string | null;
  readonly expenseCode: string;
  readonly recordType: string | null;
  readonly dateInt: number;
  readonly docDate: LegacyInstant;
  readonly amount: DecimalString;
  /** các trường khác của bản ghi v2 (Account, ExpenseCatgCode, Description, …) */
  readonly extra: Readonly<Record<string, string | number | null>>;
}

export interface LegacyContractTerms {
  readonly docNo: string;
  readonly profitsHopeRate: DecimalString;
  readonly profitsManagementRate: DecimalString;
  readonly managementFeeRate: DecimalString;
  readonly resultsBonusRate: DecimalString;
  readonly effectiveDate: LegacyInstant;
  readonly estimatedCompletionDate: LegacyInstant;
}

export interface LegacyAmountDetail {
  readonly description: string | null;
  readonly expenseCatgCode: string | null;
  readonly amount: DecimalString;
}

export interface PL5CbDetail {
  readonly expenseCatgCode: string;
  readonly accountCode: string;
  readonly amount: string;
}

export interface LegacyCbFactors {
  readonly dateInt: number;
  readonly clientId: string | null;
  readonly customerCode: string;
  readonly phaiThu: DecimalString;
  readonly phaiTra: DecimalString;
  readonly phaiThuDetails: readonly LegacyAmountDetail[];
  readonly phaiTraDetails: readonly LegacyAmountDetail[];
}

export interface LegacyCashBalance {
  readonly clientId: string;
  readonly dateInt: number;
  readonly amount: DecimalString;
}

/** Bản ghi phí đã được job finsupport tính và lưu (tcam_qlts_customer_fee / _presumedfee) */
export interface LegacyStoredFee {
  readonly customerCode: string | null;
  readonly clientId: string | null;
  readonly customerName: string | null;
  readonly dateInt: number;
  readonly values: Readonly<Record<string, DecimalString>>;
  readonly listFees: readonly Readonly<Record<string, DecimalString | string | null>>[];
}

export interface LegacyTwr {
  readonly clientId: string;
  readonly dateInt: number;
  /** các chỉ số số học của bản ghi TWR (twr, vnindex, prevVnindex, nav, …) dạng chuỗi thập phân */
  readonly values: Readonly<Record<string, DecimalString>>;
}

export interface LegacyIndexPoint {
  readonly dateInt: number;
  readonly value: DecimalString;
}

export interface LegacyCurrentCapital {
  readonly dateInt: number;
  readonly total: DecimalString;
}

export interface LegacyDanhMucRow {
  readonly clientId: string;
  readonly customerCode: string;
  readonly values: Readonly<Record<string, DecimalString>>;
}

export interface LegacyOption {
  readonly value: string;
  readonly name: string;
}

export interface CashFlowV2Query {
  readonly fromDateInt?: number;
  readonly toDateInt?: number;
  readonly customerCode?: string;
  readonly account?: string;
  readonly expenseCatgCode?: string;
  readonly page: number;
  readonly size: number;
}

export interface FinsupportReadPort {
  readonly system: 'FINSUPPORT';
  listCustomers(): Promise<LegacyCustomer[]>;
  findCustomer(customerCode: string): Promise<LegacyCustomer | null>;
  getContractTerms(docNo: string): Promise<LegacyContractTerms | null>;
  /** NAV mới nhất của khách thỏa điều kiện dateInt (eq | lt | lte) */
  findNav(customerCode: string, dateInt: number, op: 'eq' | 'lt' | 'lte'): Promise<LegacyNav | null>;
  /** Lần chốt sổ gần nhất (bản ghi Nav có newNav). Khóa tìm theo client_id hoặc customer_code như finsupport */
  findLastSubmittedNav(
    key: { clientId: string } | { customerCode: string },
    dateInt: number,
    op: 'lt' | 'lte',
  ): Promise<LegacyNav | null>;
  listNavsByDate(dateInt: number): Promise<LegacyNav[]>;
  listCashFlows(q: {
    customerCode: string;
    fromDateInt?: number;
    toDateInt: number;
    expenseCodes?: readonly string[];
    /** mặc định dateInt giảm dần (calculateFees); 'natural' = thứ tự lưu như find() không sort của finsupport */
    order?: 'desc' | 'natural';
  }): Promise<LegacyCashFlow[]>;
  /** dòng tiền mọi khách trong khoảng ngày (PCRT, giao dịch > 400 triệu) */
  listCashFlowsInRange(q: {
    fromDateInt: number;
    toDateInt: number;
    expenseCodes: readonly string[];
    excludeCustomerCodes?: readonly string[];
  }): Promise<LegacyCashFlow[]>;
  listCashFlowsV2(q: CashFlowV2Query): Promise<{ rows: LegacyCashFlow[]; total: number }>;
  cashFlowFilterOptions(): Promise<{
    customers: LegacyOption[];
    accounts: LegacyOption[];
    expenseCategories: LegacyOption[];
  }>;
  findCbFactors(customerCode: string, dateInt: number): Promise<LegacyCbFactors | null>;
  listCashBalancesByDate(dateInt: number): Promise<LegacyCashBalance[]>;
  listStoredFees(kind: 'fee' | 'presumed', q: { dateInt: number; customerCode?: string }): Promise<LegacyStoredFee[]>;
  listTwr(clientId: string, fromDateInt: number, toDateInt: number): Promise<LegacyTwr[]>;
  findTwrAt(pairs: readonly { clientId: string; dateInt: number }[]): Promise<LegacyTwr[]>;
  listIndex(symbol: string, fromDateInt: number, toDateInt: number): Promise<LegacyIndexPoint[]>;
  /** MDDSDailyIndexData.findOne({symbol, dateInt ≤ d}).sort({dateInt: -1}) */
  findIndexOnOrBefore(symbol: string, dateInt: number): Promise<LegacyIndexPoint | null>;
  listCurrentCapital(fromDateInt: number, toDateInt: number): Promise<LegacyCurrentCapital[]>;
  /** tcam_qlts_report_data.danhMuc của ngày (do job finsupport lưu) */
  getDanhMucSnapshot(dateInt: number): Promise<LegacyDanhMucRow[] | null>;
  listGroupNames(): Promise<string[]>;
  /** client_id khách hàng user được xem (GroupAccess.staffs chứa id user finsupport tìm theo email) */
  getAccessCustomerIds(email: string): Promise<string[]>;
  /** Ngưỡng cảnh báo tỷ trọng GD theo CTCK (tcsc_fin_tcam_config_report, WARNING_OVER_THRESHOLD) */
  getTransValueThresholds(): Promise<{ securityCode: string; threshold: DecimalString }[]>;
  /** Tổng hợp nhập xuất tồn TCAM đã lưu theo ngày (tcam_qlts_tong_hop_xuat_nhap_ton) – bản ghi thô Bravo */
  listSavedXuatNhapTon(dateInt: number): Promise<Readonly<Record<string, unknown>>[]>;
  /** giá đóng cửa (tcsc_stock_trading_data: ticker, close) */
  listClosePrices(
    dateInt: number,
    tickers: readonly string[],
  ): Promise<{ ticker: string; close: DecimalString; open?: DecimalString | null; hasClose?: boolean }[]>;
  /**
   * = ResController.getStockPrice: giá đúng ngày; không có bản ghi nào → ngày gần nhất < dateInt có dữ liệu của
   * một trong các mã. Trả kèm ngày giá thực dùng.
   */
  listClosePricesOnOrBefore(
    dateInt: number,
    tickers: readonly string[],
  ): Promise<{
    dateInt: number | null;
    rows: { ticker: string; close: DecimalString; open?: DecimalString | null; hasClose?: boolean }[];
  }>;
  /** ngành cấp 2 + sàn (tcsc_symbol_branch: symbol, BranchLevel2, index) */
  listSymbolBranches(
    symbols: readonly string[],
  ): Promise<{ symbol: string; branchLevel2: string | null; index: string | null }[]>;
  /** UnitNAV CCQ TCGF gần nhất <= ngày (tcsc_fin_tcgf_nav, trường UnitNAV như finsupport đọc) */
  findTcgfUnitNav(dateIntLte: number): Promise<DecimalString | null>;
  /** tcam_tcif_account_balances (job lưu Misa cân đối theo ngày cuối tháng) */
  listTcifAccountBalances(
    years: readonly number[],
    accounts: readonly string[],
  ): Promise<
    {
      readonly year: number;
      readonly month: number;
      readonly dateInt: number;
      readonly accountNumber: string;
      readonly closingDebit: DecimalString;
      readonly closingCredit: DecimalString;
    }[]
  >;
  /** tcam_tcif_investment_activities (báo cáo HĐĐT đã chốt): giá trị cdts.D27 theo tháng */
  listTcifInvestmentActivityD27(
    year: number,
    months: readonly number[],
  ): Promise<{ readonly month: number; readonly d27: DecimalString | null }[]>;
  /** Báo cáo HĐĐT TCIF đã chốt (tcam_tcif_investment_activities) – findOne(filter), chỉ đọc */
  findTcifInvestmentActivity(filter: Readonly<Record<string, string>>): Promise<{
    readonly cdts?: Readonly<Record<string, { readonly value?: unknown } | undefined>>;
    readonly kqhd?: Readonly<Record<string, { readonly value?: unknown } | undefined>>;
    readonly other?: Readonly<Record<string, { readonly now?: unknown; readonly prev?: unknown } | undefined>>;
    readonly portfolios?: readonly Readonly<Record<string, unknown>>[];
    readonly taiSanKhac?: Readonly<Record<string, { readonly value?: unknown; readonly rate?: unknown } | undefined>>;
    readonly totalIII?: unknown;
  } | null>;
  /** tcsc_fin_tcgf_monthly_reports (job jobSaveTCGFMonthlyReport) – find({$or:[{year,month}]}).sort(year,month) */
  listTcgfMonthlyReports(
    periods: readonly { readonly year: number; readonly month: number }[],
  ): Promise<readonly Readonly<Record<string, unknown>>[]>;
  /** = TCGF_NAV.aggregate($match dateInt ≤ to, $lookup tcsc_fiin_trading_datas theo dateInt, $unwind giữ null) sort dateInt desc */
  listTcgfNavWithIndex(toDateInt: number): Promise<
    readonly {
      readonly dateInt: number;
      readonly quantity: DecimalString | null;
      readonly nav: DecimalString | null;
      readonly unitNav: DecimalString | null;
      readonly vnIndex: DecimalString | null;
    }[]
  >;
  /** tcsc_fin_tcgf_xuatnhaptonccqs: dateInt ≤ to, CustomerCode ∈ codes (top 10 NĐT) */
  listTcgfCcqByCustomers(
    codes: readonly string[],
    toDateInt: number,
  ): Promise<readonly Readonly<Record<string, unknown>>[]>;
  /** tcsc_fin_tcgf_candoiketoan_datebydates trong [from, to] sort dateInt */
  listTcgfCdktDaily(fromDateInt: number, toDateInt: number): Promise<readonly Readonly<Record<string, unknown>>[]>;
  /** tcsc_fin_tcgf_tonghopnhapxuatton_datebydates của một ngày */
  listTcgfXntDaily(dateInt: number): Promise<readonly Readonly<Record<string, unknown>>[]>;
  /** tcgf_danh_mucs (job danh mục TCGF): dateInt trong [from, to]; sellOnly = deliveryQuantity $exists & $ne 0 */
  listTcgfDanhMuc(
    fromDateInt: number,
    toDateInt: number,
    sellOnly: boolean,
  ): Promise<readonly Readonly<Record<string, unknown>>[]>;
  /** tcsc_fin_tcgf_investor_balances ngày: cặp (source_code_history, investor_number) duy nhất, trừ 889/085/FPLATFORM */
  listTcgfInvestorSources(dateInt: number): Promise<readonly { readonly source: string; readonly investor: string }[]>;
  /** tcsc_fin_tcgf_baocaotonghopndtccqs [from, to]: NAV theo NĐT/ngày */
  listTcgfNdtCcqNav(fromDateInt: number, toDateInt: number): Promise<readonly Readonly<Record<string, unknown>>[]>;
  /** tcsc_fin_tcgf_investorccqtrans [from, to] (activeOnly → IsActive: true): S_ManagementFee */
  listTcgfInvestorCcqTransFees(
    fromDateInt: number,
    toDateInt: number,
    activeOnly: boolean,
  ): Promise<readonly Readonly<Record<string, unknown>>[]>;
  /** tcam_qlts_customer_cashbalances theo client_id + dateInt ∈ dates (sort dateInt tăng) – PL5 tiền gửi */
  listTcamCustomerCashBalances(
    clientId: string,
    dateInts: readonly number[],
  ): Promise<readonly { readonly dateInt: number; readonly amount: string }[]>;
  /** tcam_qlts_cbfactors theo client_id + dateInt (PL5): chi tiết phải thu/trả giữ ExpenseCatgCode + accountCode */
  findCbFactorDetailsByClient(
    clientId: string,
    dateInt: number,
  ): Promise<{
    readonly phaiThuDetails: readonly PL5CbDetail[];
    readonly phaiTraDetails: readonly PL5CbDetail[];
  } | null>;
  /** tcam_qlts_contracts findOne({customer_code, docNo}) – product_type (PL5 ngân hàng lưu ký) */
  findTcamContractProductType(customerCode: string, docNo: string): Promise<string | null>;
  /** tcam_sotonghoptaikhoans theo năm (+ tháng) – C2 OPEX (bản ghi thô: CrspAccount, DebitAmount, CreditAmount, month…) */
  listTcamSoTongHopTaiKhoan(year: number, month?: number): Promise<readonly Readonly<Record<string, unknown>>[]>;
  /** tcam_bangkechungtus năm/tháng, TK nợ hoặc có đầu 6 – C2 OPEX theo phòng (Amount, DeptCode, ExpenseCatgCode) */
  listTcamBangKeOpex(year: number, month: number): Promise<readonly Readonly<Record<string, unknown>>[]>;
  /** = TCAM_ChiPhi (tcam_qlts_chi_phis) {year, month ∈ months}: ExpenseCatgCode/Name, Amount, month, year (thô) */
  listTcamChiPhi(year: number, months: readonly number[]): Promise<readonly Readonly<Record<string, unknown>>[]>;
  /** = TCAM_BalanceSheet (tcam_qlts_balance_sheets, BCTC 1125 đã lưu) {year ∈ years} (thô) */
  listTcamBalanceSheets(years: readonly number[]): Promise<readonly Readonly<Record<string, unknown>>[]>;
  /** = getTcgfTaiSanRongSeries: tcsc_fin_tcgf_candoiketoans {year, month 1..toMonth} → TaiSanRongCuaQuy (thô) */
  listTcgfTaiSanRong(year: number, toMonth: number): Promise<readonly Readonly<Record<string, unknown>>[]>;
  /** tcam_qlts_tcgf_ctv_settings findOne({}) */
  getTcgfCtvSetting(): Promise<Readonly<Record<string, unknown>> | null>;
  /** tcam_qlts_tcgf_ctv_fee_datas / _details đã chốt (isLatest) của tháng */
  listTcgfCtvFeeData(
    year: number,
    month: number,
    detail: boolean,
  ): Promise<readonly Readonly<Record<string, unknown>>[]>;
  /** tcsc_fin_tcgf_limitedindicators_dailies findOne({dateInt}) */
  findTcgfLimitedIndicators(dateInt: number): Promise<Readonly<Record<string, unknown>> | null>;
  listTcgfUnitNavs(): Promise<{ readonly dateInt: number; readonly unitNav: DecimalString }[]>;
  listTcgfXuatNhapTonCcq(fromDateInt: number, toDateInt: number): Promise<Readonly<Record<string, unknown>>[]>;
  listTcgfNavManualInputs(
    dateInt: number,
  ): Promise<{ readonly inputKey: string; readonly value: DecimalString; readonly label: string | null }[]>;
  /** danh mục CK của khách lưu từ Bravo (tcam_qlts_bravo_stockportfolio) */
  listBravoStockPortfolio(dateInt: number, customerCode?: string): Promise<LegacyStockHolding[]>;
  listAllocations(dateInt: number): Promise<LegacyAllocation[]>;
  /** mọi bản ghi Nav có newNav (chốt sổ) – PL7 AUM */
  listSubmittedNavs(): Promise<LegacySubmittedNav[]>;
  /** danh mục/tài sản của khách lưu từ Flex (tcam_qlts_flex_stockportfolio: asset_id CK/CB/OD/HC) */
  listFlexStockPortfolio(
    dateInt: number,
    key?: { customerCode: string } | { clientId: string },
  ): Promise<LegacyFlexAsset[]>;
  /** ngày (dateInt) lớn nhất có dữ liệu trong khoảng: navs hoặc nav_reports (NAV báo cáo đã trừ/ghi nhận) */
  findLatestNavDateInt(
    kind: 'nav' | 'navReport',
    fromDateInt: number,
    toDateInt: number,
    /** bỏ các client_id này khi tìm ngày (getNavs AUM) */
    excludeClientIds?: readonly string[],
  ): Promise<number | null>;
  /** tcam_qlts_nav_report của ngày */
  listNavReportsByDate(dateInt: number): Promise<LegacyNav[]>;
  /** tcam_qlts_report_data (doanh thu dự kiến từ danhMuc.managementFee + performanceFee) */
  findQltsReportData(
    dateInt: number,
  ): Promise<{ readonly managementFee: string; readonly performanceFee: string } | null>;
  /** bảng kê chứng từ Bravo đã lưu (bravo_tcam_bangkechungtu) theo CustomerId – mỗi bản ghi là danh sách dòng của 1 ngày */
  listBravoVoucherDays(
    fromDateInt: number,
    toDateInt: number,
    customerId?: string,
  ): Promise<Readonly<Record<string, unknown>>[][]>;
  /** beta cổ phiếu (tcsc_fiin_beta: ticker, beta) */
  listBetas(): Promise<{ ticker: string; beta: DecimalString | null }[]>;
  /** CB factors mọi khách tại ngày */
  listCbFactorsByDate(dateInt: number): Promise<LegacyCbFactors[]>;
  /** khoản phải trả nhập tay còn hiệu lực tại ngày (tcam_qlts_manual_cbfactor) */
  listManualCbFactors(
    customerCode: string,
    dateInt: number,
  ): Promise<{ description: string | null; amount: DecimalString }[]>;
}

export interface LegacyStockHolding {
  readonly customerCode: string;
  readonly itemCode: string;
  readonly itemName: string | null;
  readonly closeInventory: DecimalString;
  readonly closeUnitCost: DecimalString;
  readonly itemGroupCode: string | null;
  readonly stockExchangeCode: string | null;
  readonly marketAmount: DecimalString;
}

export interface LegacyAllocation {
  readonly dateInt: number;
  readonly customerCode: string;
  readonly customerName: string | null;
  readonly bankAccountNo: string | null;
  readonly stockCode: string;
  readonly companyId: string | null;
  readonly allocationType: string;
  readonly volume: DecimalString;
  readonly amount: DecimalString;
}

export interface LegacySubmittedNav {
  readonly customerCode: string;
  readonly clientId: string | null;
  readonly dateInt: number;
  readonly newNav: DecimalString;
}
export interface LegacyFlexAsset {
  readonly clientId: string | null;
  readonly customerCode: string | null;
  readonly symbol: string;
  readonly assetId: string;
  readonly volume: DecimalString;
  readonly costPrice: DecimalString;
  readonly description: string | null;
}

export const FINSUPPORT_READ_PORT = Symbol('FINSUPPORT_READ_PORT');

export class SourceNotConfiguredError extends Error {
  constructor(system: string, envKey: string) {
    super(`${system} chưa được cấu hình (đặt ${envKey}); báo cáo này cần dữ liệu từ ${system}`);
    this.name = 'SourceNotConfiguredError';
  }
}
