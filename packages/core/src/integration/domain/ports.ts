import type { BusinessDayDto, ClosePriceDto, DecimalString, FundCode, IsoDate } from '@fundcore/contracts';

/**
 * Cổng đọc (READ-ONLY) tới hệ thống cũ. Không cổng nào có phương thức ghi:
 * core mới không bao giờ ghi ngược vào Flex/Bravo/Misa.
 * Dữ liệu trả về là bản ghi thô có nguồn gốc rõ ràng (raw + sourceRef) để đối soát.
 */
export interface SourceRecord<T> {
  readonly system: 'FLEX' | 'BRAVO' | 'MISA';
  readonly sourceRef: string;
  readonly fetchedAt: string;
  readonly data: T;
}

/** Flex (core chứng khoán TCSC): lịch làm việc, giá, số dư CK, biến động tiền (RCF1008), sổ lệnh (ROD0040). */
export interface FlexReadPort {
  readonly system: 'FLEX';
  getBusinessDays(from: IsoDate, to: IsoDate): Promise<BusinessDayDto[]>;
  getClosePrices(date: IsoDate, symbols?: readonly string[]): Promise<ClosePriceDto[]>;
  getStockPortfolio(date: IsoDate, custodyCodes?: readonly string[]): Promise<SourceRecord<Record<string, unknown>>[]>;
  getCashMovements(date: IsoDate, custodyCodes?: readonly string[]): Promise<SourceRecord<Record<string, unknown>>[]>;
}

/** Bravo (kế toán TCAM, sổ CCQ TCGF): cashflow, B30BizDoc, xuất nhập tồn, NAV CCQ. */
export interface BravoReadPort {
  readonly system: 'BRAVO';
  getCashFlows(fund: FundCode, from: IsoDate, to: IsoDate): Promise<SourceRecord<Record<string, unknown>>[]>;
  getContracts(fund: FundCode): Promise<SourceRecord<Record<string, unknown>>[]>;
  getInventorySummary(fund: FundCode, from: IsoDate, to: IsoDate): Promise<SourceRecord<Record<string, unknown>>[]>;
  getFundCertificateTrades(from: IsoDate, to: IsoDate): Promise<SourceRecord<Record<string, unknown>>[]>;
  /** Kết quả GD CTCK trả về (view vB30VSD, lọc BranchCode TCAM) - nguồn báo cáo Thống kê GD theo CTCK */
  getVsdTrades(from: IsoDate, to: IsoDate): Promise<BravoVsdTrade[]>;
  /**
   * Chạy một stored procedure báo cáo Bravo trong danh sách cho phép (chỉ đọc, chép từ finsupport sqlserverService.js).
   * Trả bản ghi thô (giá trị số còn là number của driver) – domain đổi sang Decimal qua legacyDecimal.
   */
  runReport<N extends BravoReportName>(name: N, params: BravoReportParams[N]): Promise<BravoRow[]>;
}

export type BravoRow = Readonly<Record<string, unknown>>;

/** tham số các báo cáo Bravo (ngày ISO YYYY-MM-DD) */
export interface BravoReportParams {
  /** usp_Vcd_TongHopNhapXuatTon (TCAM, chỉ dòng IsGroup = false) */
  TongHopNhapXuatTon: { fromDate: IsoDate; toDate: IsoDate };
  /** usp_Kct_TransactionListing theo cặp TK nợ/có */
  TransactionListing: { fromDate: IsoDate; toDate: IsoDate; debitAccounts: string; creditAccounts: string };
  /** = crawlBangKeChungTuTCAM (C7 KQHĐKD): usp_Kct_TransactionListing toàn bộ TK */
  TransactionListingAll: { fromDate: IsoDate; toDate: IsoDate };
  /** usp_Vct_BangKeChungTuTD */
  BangKeChungTuTD: { fromDate: IsoDate; toDate: IsoDate };
  /** usp_Vcd_TongHopNhapXuatTonTD */
  TongHopNhapXuatTonTD: { fromDate: IsoDate; toDate: IsoDate };
  /** usp_Kcd_SoTongHopCongNo (= crawlTongHopCongNoTCAM) */
  SoTongHopCongNo: { fromDate: IsoDate; toDate: IsoDate; account: string };
  /** usp_Kct_SoChiTietCongNo */
  SoChiTietCongNo: { fromDate: IsoDate; toDate: IsoDate; account: string };
  /** usp_Vcd_TongHopNhapXuatTonCK theo khách (CustomerId Bravo, rỗng = tất cả), chỉ dòng IsGroup = false */
  TongHopNhapXuatTonCK: { fromDate: IsoDate; toDate: IsoDate; customerId: string };
  /** usp_Kcd_BangCanDoiTaiKhoanNgoaiBangExpenseCatg (AccountLevel 9), chỉ dòng IsGroup = false */
  CanDoiTaiKhoanNgoaiBang: { fromDate: IsoDate; toDate: IsoDate; customerId: string };
  /** = crawlBangCanDoiTkNbTcam (PL5): cùng proc ngoại bảng nhưng KHÔNG lọc IsGroup */
  CanDoiTaiKhoanNgoaiBangRaw: { fromDate: IsoDate; toDate: IsoDate; customerId: string };
  /** = crawlReportDanhGiaDMDauTu (PL5): usp_Vcd_InventoryReportByWarehouseCK đến ngày */
  InventoryReportByWarehouseCK: { toDate: IsoDate; customerId: string };
  /** = crawlBangKeChungTu (PL5): usp_Vct_BangKeChungTu theo khách */
  BangKeChungTu: { fromDate: IsoDate; toDate: IsoDate; customerId: string };
  /** usp_Kqt_BaoCaoChiTietHopDongDauTu (PL7) */
  BaoCaoChiTietHopDongDauTu: { toDate: IsoDate };
  /** = crawlBangCanDoiTaiKhoanTCAM(date, date, 9) trên finsupport main (C3 NAV report) */
  CanDoiTaiKhoanTCAMLevel9: { fromDate: IsoDate; toDate: IsoDate };
  /** TCAM – cân đối TK (AccountLevel 5) */
  CanDoiTaiKhoanTCAM: { fromDate: IsoDate; toDate: IsoDate };
  /** TCGF BranchCode E01 – cân đối TK */
  CanDoiTaiKhoanTCGF: { fromDate: IsoDate; toDate: IsoDate };
  /** TCGF BranchCode E01 – xuất nhập tồn */
  TongHopNhapXuatTonTCGF: { fromDate: IsoDate; toDate: IsoDate };
  /** = getExpenseCatg: SELECT Code, Name FROM B20ExpenseCatg (C2 OPEX tên khoản mục) */
  ExpenseCatgList: Record<string, never>;
  /** SELECT B30FundCertificatesTrading (TCGF NĐT CCQ) – CreatedAt window ISO datetime */
  InvestorCcqTrans: { fromDateTime: string; toDateTimeExclusive: string };
  /** = crawlTongHopXuatNhapTonTCGF: cùng proc E01 nhưng KHÔNG lọc IsGroup (finsupport trả recordset nguyên) */
  TongHopNhapXuatTonTCGFRaw: { fromDate: IsoDate; toDate: IsoDate };
  /** = getLaiLoCoTuc_TCGF: SELECT B30AccDoc cổ tức (Loaicp=2, TD, E01) */
  LaiLoCoTucTCGF: { fromDate: IsoDate; toDate: IsoDate };
}

export type BravoReportName = keyof BravoReportParams;

export interface BravoVsdTrade {
  readonly transDate: IsoDate | null;
  readonly paymentDate: IsoDate | null;
  readonly itemCode: string | null;
  readonly quantity: DecimalString;
  readonly unitCost: DecimalString;
  readonly amount: DecimalString;
  readonly paymentAmount: DecimalString;
  /** mã CTCK (cột SecurityCode của Bravo) */
  readonly securityCode: string;
}

/** Misa (kế toán TCIF): sổ nhật ký chung, cân đối tài khoản, tổng hợp kho. */
export type MisaRow = Readonly<Record<string, unknown>>;
export interface MisaReportParams {
  /** dbo.Proc_AR_GetBalanceSheetAccountByTime */
  CanDoiTaiKhoan: { fromDate: IsoDate; toDate: IsoDate };
  /** dbo.Proc_GL_GeneralDiaryBook */
  SoNhatKyChung: { fromDate: IsoDate; toDate: IsoDate };
  /** dbo.Proc_INR_GetINInventoryBalanceSummary (+ lookup StockID theo MISA_STOCK_KEYWORD) */
  TongHopKho: { fromDate: IsoDate; toDate: IsoDate };
  /** SELECT SaleLedger theo PostedDate – chỉ đọc */
  ChungTuBan: { fromDate: IsoDate; toDate: IsoDate };
}
export type MisaReportName = keyof MisaReportParams;

export interface MisaReadPort {
  readonly system: 'MISA';
  getGeneralJournal(from: IsoDate, to: IsoDate): Promise<SourceRecord<Record<string, unknown>>[]>;
  getTrialBalance(from: IsoDate, to: IsoDate): Promise<SourceRecord<Record<string, unknown>>[]>;
  getInventorySummary(from: IsoDate, to: IsoDate): Promise<SourceRecord<Record<string, unknown>>[]>;
  /** Chạy báo cáo Misa trong danh sách đóng (proc / SELECT đã duyệt) – chỉ đọc */
  runReport<N extends MisaReportName>(name: N, params: MisaReportParams[N]): Promise<MisaRow[]>;
}

export const FLEX_READ_PORT = Symbol('FLEX_READ_PORT');

/** Báo cáo/collection Flex lấy qua API nội bộ TCSC (finsupport TcscService.crawlFlex) – chỉ đọc */
export type FlexReportKey = 'ROD0040' | 'RCI1020';
export type FlexRow = Readonly<Record<string, unknown>>;
export interface FlexReportPort {
  readonly system: 'FLEX';
  /** POST /flex/{key} {dateStr: DD/MM/YYYY, pipeline}: chỉ cho phép $match/$group/$sort/$project/$limit */
  aggregate(key: FlexReportKey, dateStr: string, pipeline: readonly Record<string, unknown>[]): Promise<FlexRow[]>;
}
export const FLEX_REPORT_PORT = Symbol('FLEX_REPORT_PORT');
export const BRAVO_READ_PORT = Symbol('BRAVO_READ_PORT');
export const MISA_READ_PORT = Symbol('MISA_READ_PORT');

export class AdapterNotImplementedError extends Error {
  constructor(system: string, method: string) {
    super(`${system}.${method}: adapter chưa được triển khai (phase 0 chỉ có stub read-only)`);
    this.name = 'AdapterNotImplementedError';
  }
}
