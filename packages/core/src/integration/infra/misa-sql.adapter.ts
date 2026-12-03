import type { IsoDate } from '@fundcore/contracts';
import sql from 'mssql';
import {
  AdapterNotImplementedError,
  type MisaReadPort,
  type MisaReportName,
  type MisaReportParams,
  type MisaRow,
  type SourceRecord,
} from '../domain/ports';

const ALLOWED_PROCS = new Set([
  'dbo.Proc_AR_GetBalanceSheetAccountByTime',
  'dbo.Proc_GL_GeneralDiaryBook',
  'dbo.Proc_INR_GetINInventoryBalanceSummary',
]);

const FISCAL_START = '2020-01-01';

export class MisaSqlAdapter implements MisaReadPort {
  readonly system = 'MISA' as const;
  constructor(
    private readonly pool: sql.ConnectionPool,
    private readonly stockKeyword: string,
  ) {}

  async getGeneralJournal(from: IsoDate, to: IsoDate): Promise<SourceRecord<Record<string, unknown>>[]> {
    const rows = await this.runReport('SoNhatKyChung', { fromDate: from, toDate: to });
    return rows.map((data, i) => ({
      system: 'MISA' as const,
      sourceRef: `SoNhatKyChung#${i}`,
      fetchedAt: new Date().toISOString(),
      data: { ...data },
    }));
  }
  async getTrialBalance(from: IsoDate, to: IsoDate): Promise<SourceRecord<Record<string, unknown>>[]> {
    const rows = await this.runReport('CanDoiTaiKhoan', { fromDate: from, toDate: to });
    return rows.map((data, i) => ({
      system: 'MISA' as const,
      sourceRef: `CanDoiTaiKhoan#${i}`,
      fetchedAt: new Date().toISOString(),
      data: { ...data },
    }));
  }
  async getInventorySummary(from: IsoDate, to: IsoDate): Promise<SourceRecord<Record<string, unknown>>[]> {
    const rows = await this.runReport('TongHopKho', { fromDate: from, toDate: to });
    return rows.map((data, i) => ({
      system: 'MISA' as const,
      sourceRef: `TongHopKho#${i}`,
      fetchedAt: new Date().toISOString(),
      data: { ...data },
    }));
  }

  async runReport<N extends MisaReportName>(name: N, params: MisaReportParams[N]): Promise<MisaRow[]> {
    switch (name) {
      case 'CanDoiTaiKhoan':
        return this.canDoi(
          (params as MisaReportParams['CanDoiTaiKhoan']).fromDate,
          (params as MisaReportParams['CanDoiTaiKhoan']).toDate,
        );
      case 'SoNhatKyChung':
        return this.soNhatKy(
          (params as MisaReportParams['SoNhatKyChung']).fromDate,
          (params as MisaReportParams['SoNhatKyChung']).toDate,
        );
      case 'TongHopKho':
        return this.tongHopKho(
          (params as MisaReportParams['TongHopKho']).fromDate,
          (params as MisaReportParams['TongHopKho']).toDate,
        );
      case 'ChungTuBan':
        return this.chungTuBan(
          (params as MisaReportParams['ChungTuBan']).fromDate,
          (params as MisaReportParams['ChungTuBan']).toDate,
        );
      default:
        throw new AdapterNotImplementedError('MISA', String(name));
    }
  }

  private assertProc(name: string) {
    if (!ALLOWED_PROCS.has(name)) throw new Error(`Misa adapter từ chối procedure không trong allowlist: ${name}`);
  }

  private async canDoi(fromDate: string, toDate: string): Promise<MisaRow[]> {
    const proc = 'dbo.Proc_AR_GetBalanceSheetAccountByTime';
    this.assertProc(proc);
    const req = this.pool.request();
    req.input('BranchID', sql.UniqueIdentifier, null);
    req.input('IncludeDependentBranch', sql.Bit, 1);
    req.input('PeriodType', sql.Int, 0);
    req.input('FromDate', sql.DateTime, new Date(`${fromDate}T00:00:00Z`));
    req.input('ToDate', sql.DateTime, new Date(`${toDate}T00:00:00Z`));
    req.input('MaxAccountGrade', sql.Int, 3);
    req.input('IsBalanceBothSide', sql.Bit, 1);
    req.input('IsSimilarBranch', sql.Bit, 0);
    req.input('IsShowSumaryColumn', sql.Bit, 1);
    req.input('IsWorkingWithManagementBook', sql.Bit, 0);
    req.input('LanguageID', sql.NVarChar(10), 'vi-VN');
    const r = await req.execute(proc);
    return (r.recordset ?? []) as MisaRow[];
  }

  private async soNhatKy(fromDate: string, toDate: string): Promise<MisaRow[]> {
    const proc = 'dbo.Proc_GL_GeneralDiaryBook';
    this.assertProc(proc);
    const req = this.pool.request();
    req.input('FromDate', sql.DateTime, new Date(`${fromDate}T00:00:00Z`));
    req.input('ToDate', sql.DateTime, new Date(`${toDate}T00:00:00Z`));
    req.input('FiscalStartDate', sql.DateTime, new Date(`${FISCAL_START}T00:00:00Z`));
    req.input('BranchID', sql.UniqueIdentifier, null);
    req.input('IncludeDependentBranch', sql.Bit, 1);
    req.input('IsWorkingWithManagementBook', sql.Bit, 0);
    req.input('GroupTheSameItem', sql.Bit, 0);
    req.input('IsShowAccumAmount', sql.Bit, 1);
    const r = await req.execute(proc);
    return (r.recordset ?? []) as MisaRow[];
  }

  private async resolveStockIds(): Promise<string> {
    const q = `
      DECLARE @StockID NVARCHAR(MAX);
      SELECT @StockID = STUFF((
        SELECT ',' + CONVERT(NVARCHAR(36), StockID)
        FROM dbo.Stock
        WHERE StockCode LIKE N'%' + @StockKeyword + '%'
        FOR XML PATH(''), TYPE
      ).value('.', 'NVARCHAR(MAX)'), 1, 1, '');
      SELECT @StockID AS StockID;
    `;
    if (!/^\s*(declare|select)\b/i.test(q)) throw new Error('Misa adapter chỉ cho phép SELECT/DECLARE lookup Stock');
    const req = this.pool.request();
    req.input('StockKeyword', sql.NVarChar, this.stockKeyword);
    const r = await req.query(q);
    return String((r.recordset?.[0] as { StockID?: string } | undefined)?.StockID ?? '');
  }

  private async tongHopKho(fromDate: string, toDate: string): Promise<MisaRow[]> {
    const proc = 'dbo.Proc_INR_GetINInventoryBalanceSummary';
    this.assertProc(proc);
    const stockID = await this.resolveStockIds();
    const req = this.pool.request();
    req.input('FromDate', sql.DateTime, new Date(`${fromDate}T00:00:00Z`));
    req.input('ToDate', sql.DateTime, new Date(`${toDate}T00:00:00Z`));
    req.input('StockID', sql.NVarChar(sql.MAX), stockID);
    req.input('BranchID', sql.UniqueIdentifier, null);
    req.input('IncludeDependentBranch', sql.Bit, 1);
    req.input('UnitType', sql.Int, 0);
    req.input('InventoryItemCategoryID', sql.UniqueIdentifier, null);
    req.input('IsWorkingWithManagementBook', sql.Bit, 0);
    const r = await req.execute(proc);
    return (r.recordset ?? []) as MisaRow[];
  }

  private async chungTuBan(fromDate: string, toDate: string): Promise<MisaRow[]> {
    const text = `
      SELECT *
      FROM SaleLedger
      WHERE PostedDate >= @FromDate
        AND PostedDate <= @ToDate
    `;
    if (!/^\s*select\b/i.test(text)) throw new Error('Misa adapter chỉ cho phép SELECT trên ChungTuBan');
    const req = this.pool.request();
    req.input('FromDate', sql.DateTime, new Date(`${fromDate}T00:00:00Z`));
    req.input('ToDate', sql.DateTime, new Date(`${toDate}T00:00:00Z`));
    const r = await req.query(text);
    return (r.recordset ?? []) as MisaRow[];
  }
}
