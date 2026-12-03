import type { FundCode, IsoDate } from '@fundcore/contracts';
import sql from 'mssql';
import {
  AdapterNotImplementedError,
  type BravoReadPort,
  type BravoReportName,
  type BravoReportParams,
  type BravoRow,
  type BravoVsdTrade,
  type SourceRecord,
} from '../domain/ports';
import { legacyDecimal, legacyString } from './legacy-values';

export interface SqlQueryRunner {
  query(text: string, params: Record<string, string>): Promise<Record<string, unknown>[]>;
}

/**
 * Các stored procedure báo cáo được phép gọi (chép nguyên câu lệnh finsupport). Đây là danh sách đóng:
 * runner từ chối mọi câu lệnh khác SELECT hoặc không nằm trong danh sách này.
 * Tham số có dạng YYYY-MM-DD được bind kiểu sql.Date.
 */
export const BRAVO_REPORT_SQL: { readonly [N in BravoReportName]: string } = {
  TongHopNhapXuatTon: 'exec [dbo].[usp_Vcd_TongHopNhapXuatTon]  @_DocDate1 = @fromDate, @_DocDate2 = @toDate',
  TransactionListing:
    'exec usp_Kct_TransactionListing @_DocDate1= @fromDate, @_DocDate2 = @toDate, @_DebitAccountList = @debitAccounts, @_CreditAccountList=@creditAccounts',
  TransactionListingAll: 'exec usp_Kct_TransactionListing @_DocDate1=@fromDate, @_DocDate2=@toDate',
  BangKeChungTuTD: 'exec [dbo].[usp_Vct_BangKeChungTuTD]  @_DocDate1 = @fromDate, @_DocDate2 = @toDate',
  TongHopNhapXuatTonTD: 'exec [dbo].[usp_Vcd_TongHopNhapXuatTonTD]  @_DocDate1 = @fromDate, @_DocDate2 = @toDate',
  SoTongHopCongNo: 'exec [usp_Kcd_SoTongHopCongNo] @_DocDate1=@fromDate, @_DocDate2=@toDate, @_Account=@account',
  SoChiTietCongNo: 'exec [usp_Kct_SoChiTietCongNo] @_DocDate1=@fromDate, @_DocDate2=@toDate, @_Account=@account',
  TongHopNhapXuatTonCK:
    "exec [dbo].[usp_Vcd_TongHopNhapXuatTonCK]  @_DocDate1 = @fromDate, @_DocDate2 = @toDate, @_CustomerId = @customerId, @_BranchCode = 'A02'",
  CanDoiTaiKhoanNgoaiBang:
    "exec usp_Kcd_BangCanDoiTaiKhoanNgoaiBangExpenseCatg @_DocDate1 = @fromDate, @_DocDate2 = @toDate, @_CustomerId = @customerId, @_AccountLevel = 9, @_BranchCode = 'A02'",
  CanDoiTaiKhoanNgoaiBangRaw:
    "exec usp_Kcd_BangCanDoiTaiKhoanNgoaiBangExpenseCatg @_DocDate1 = @fromDate, @_DocDate2 = @toDate, @_CustomerId = @customerId, @_AccountLevel = 9, @_BranchCode = 'A02'",
  InventoryReportByWarehouseCK:
    "exec usp_Vcd_InventoryReportByWarehouseCK @_DocDate2 = @toDate, @_CustomerId = @customerId, @_BranchCode = 'A02'",
  BangKeChungTu:
    "exec [dbo].[usp_Vct_BangKeChungTu]  @_DocDate1 = @fromDate, @_DocDate2 = @toDate, @_CustomerId = @customerId, @_BranchCode = 'A02'",
  BaoCaoChiTietHopDongDauTu:
    "exec [dbo].[usp_Kqt_BaoCaoChiTietHopDongDauTu] @_DocDate2 = @toDate, @_BranchCode = 'A02'",
  CanDoiTaiKhoanTCAM: 'exec usp_Kcd_BangCanDoiTaiKhoan @_DocDate1=@fromDate, @_DocDate2=@toDate, @_AccountLevel=5',
  CanDoiTaiKhoanTCAMLevel9:
    'exec usp_Kcd_BangCanDoiTaiKhoan @_DocDate1=@fromDate, @_DocDate2=@toDate, @_AccountLevel=9',
  CanDoiTaiKhoanTCGF:
    "exec usp_Kcd_BangCanDoiTaiKhoan @_DocDate1=@fromDate, @_DocDate2=@toDate, @_AccountLevel=5, @_BranchCode='E01'",
  TongHopNhapXuatTonTCGF:
    "exec usp_Vcd_TongHopNhapXuatTon @_DocDate1 = @fromDate, @_DocDate2 = @toDate, @_branchCode = 'E01'",
  TongHopNhapXuatTonTCGFRaw:
    "exec usp_Vcd_TongHopNhapXuatTon @_DocDate1 = @fromDate, @_DocDate2 = @toDate, @_branchCode = 'E01'",
  LaiLoCoTucTCGF:
    "SELECT * FROM B30AccDoc where Loaicp = 2 and DocCode = 'TD' and BranchCode = 'E01' and DocDate >= @fromDate and DocDate <= @toDate",
  ExpenseCatgList: 'SELECT Code, Name FROM B20ExpenseCatg',
  InvestorCcqTrans: `select *, CAST(CONVERT(char(8), TransDate, 112) AS INT) dateInt,
      CAST(CONVERT(char(8), CreatedAt, 112) AS INT) bravoCreatedAtDateInt
      from B30FundCertificatesTrading bfct
      where CreatedAt >= @fromDateTime and CreatedAt < @toDateTimeExclusive
      order by Transdate asc`,
};
const GROUP_FILTERED: ReadonlySet<BravoReportName> = new Set([
  'TongHopNhapXuatTon',
  'TongHopNhapXuatTonCK',
  'CanDoiTaiKhoanNgoaiBang',
  'TongHopNhapXuatTonTCGF',
]);
const ALLOWED_EXEC = new Set(Object.values(BRAVO_REPORT_SQL));

/** Runner thật dùng pool mssql. Chỉ chạy SELECT cố định hoặc stored procedure báo cáo trong danh sách cho phép. */
export class MssqlRunner implements SqlQueryRunner {
  constructor(private readonly pool: sql.ConnectionPool) {}
  async query(text: string, params: Record<string, string>) {
    if (!/^\s*select\b/i.test(text) && !ALLOWED_EXEC.has(text))
      throw new Error('Bravo adapter chỉ cho phép SELECT hoặc stored procedure báo cáo đã duyệt');
    const req = this.pool.request();
    for (const [k, v] of Object.entries(params)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(v)) req.input(k, sql.Date, new Date(`${v}T00:00:00Z`));
      else if (/^\d{4}-\d{2}-\d{2}T/.test(v) || /^\d{4}-\d{2}-\d{2} /.test(v)) req.input(k, sql.DateTime, new Date(v));
      else if (v === '') req.input(k, null);
      else req.input(k, v);
    }
    const r = await req.query(text);
    return (r.recordset ?? []) as Record<string, unknown>[];
  }
}

const isoOf = (v: unknown): IsoDate | null => {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) {
    // mssql trả DATE/DATETIME theo UTC của giá trị lưu (không có timezone) -> lấy phần ngày UTC
    return v.toISOString().slice(0, 10);
  }
  const s = String(v);
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
};

/** Adapter Bravo SQL Server (chỉ đọc). Các truy vấn chép nguyên từ finsupport sqlserverService.js. */
export class BravoSqlAdapter implements BravoReadPort {
  readonly system = 'BRAVO' as const;
  constructor(
    private readonly runner: SqlQueryRunner,
    private readonly tcamBranchCode: string,
  ) {}

  async getVsdTrades(from: IsoDate, to: IsoDate): Promise<BravoVsdTrade[]> {
    // finsupport: select * from vB30VSD where BranchCode = 'A02' AND TransDate BETWEEN @fromDate AND @toDate
    const rows = await this.runner.query(
      'select * from vB30VSD where BranchCode = @branchCode AND TransDate BETWEEN @fromDate AND @toDate',
      { branchCode: this.tcamBranchCode, fromDate: from, toDate: to },
    );
    return rows.map(toVsdTrade);
  }

  async runReport<N extends BravoReportName>(name: N, params: BravoReportParams[N]): Promise<BravoRow[]> {
    const rows = await this.runner.query(BRAVO_REPORT_SQL[name], { ...params } as Record<string, string>);
    // finsupport lọc IsGroup == false cho tổng hợp nhập xuất tồn
    return GROUP_FILTERED.has(name) ? rows.filter((r) => r.IsGroup === false || r.IsGroup === 0) : rows;
  }

  async getCashFlows(_f: FundCode, _a: IsoDate, _b: IsoDate): Promise<SourceRecord<Record<string, unknown>>[]> {
    throw new AdapterNotImplementedError('BRAVO', 'getCashFlows');
  }
  async getContracts(_f: FundCode): Promise<SourceRecord<Record<string, unknown>>[]> {
    throw new AdapterNotImplementedError('BRAVO', 'getContracts');
  }
  async getInventorySummary(_f: FundCode, _a: IsoDate, _b: IsoDate): Promise<SourceRecord<Record<string, unknown>>[]> {
    throw new AdapterNotImplementedError('BRAVO', 'getInventorySummary');
  }
  async getFundCertificateTrades(_a: IsoDate, _b: IsoDate): Promise<SourceRecord<Record<string, unknown>>[]> {
    throw new AdapterNotImplementedError('BRAVO', 'getFundCertificateTrades');
  }
}

export function toVsdTrade(r: Record<string, unknown>): BravoVsdTrade {
  return {
    transDate: isoOf(r.TransDate),
    paymentDate: isoOf(r.PaymentDate),
    itemCode: legacyString(r.ItemCode),
    quantity: legacyDecimal(r.Quantity),
    unitCost: legacyDecimal(r.UnitCost),
    amount: legacyDecimal(r.Amount),
    paymentAmount: legacyDecimal(r.PaymentAmount),
    securityCode: String(r.SecurityCode ?? ''),
  };
}
