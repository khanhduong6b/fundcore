import type { FundCode, IsoDate } from '@fundcore/contracts';
import type sql from 'mssql';
import { AdapterNotImplementedError, type BravoReadPort, type BravoVsdTrade, type SourceRecord } from '../domain/ports';
import { legacyDecimal, legacyString } from './legacy-values';

export interface SqlQueryRunner {
  query(text: string, params: Record<string, string>): Promise<Record<string, unknown>[]>;
}

/** Runner thật dùng pool mssql. Chỉ chạy câu SELECT cố định trong adapter (read-only). */
export class MssqlRunner implements SqlQueryRunner {
  constructor(private readonly pool: sql.ConnectionPool) {}
  async query(text: string, params: Record<string, string>) {
    if (!/^\s*select\b/i.test(text)) throw new Error('Bravo adapter chỉ cho phép SELECT');
    const req = this.pool.request();
    for (const [k, v] of Object.entries(params)) req.input(k, v);
    const r = await req.query(text);
    return r.recordset as Record<string, unknown>[];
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
