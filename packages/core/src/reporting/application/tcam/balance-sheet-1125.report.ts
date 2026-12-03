import { Inject, Injectable } from '@nestjs/common';
import { FINSUPPORT_READ_PORT, type FinsupportReadPort } from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import { type BalanceSheet1125, balanceSheet1125, parseYears } from '../../domain/tcam/balance-sheet-1125';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseIntParam, result } from '../report-kit';

const s = (v: unknown) => (v === null || v === undefined ? '' : String(v));

/** C7 – CĐKT 1125 TCAM (= TCAMReportController.getBalanceSheet1125): BCTC 1125 đã lưu (tcam_qlts_balance_sheets). */
@Injectable()
export class TcamKqhdkdBalanceReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.kqhdkd-balance',
    code: 'C7',
    fund: 'TCAM',
    title: 'TCAM – Bảng CĐKT 1125',
    description:
      'Port getBalanceSheet1125: tài sản (110–250) / nguồn vốn (300, 400) / tiêu điểm tài chính – tháng mới nhất mỗi năm; VCSH (400) & tổng TS (270) theo quý đã kết thúc.',
    legacyRoutes: ['GET /tcam/balance-sheet-1125', '(getBalanceSheet1125ToMonth – nội bộ BC gửi IC)'],
    params: [
      { key: 'years', label: 'Các năm (2026,2025)', type: 'text', required: true },
      { key: 'month', label: 'Đến tháng (năm lớn nhất, tùy chọn)', type: 'int' },
    ],
    exports: ['xlsx'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort) {}

  /** toMonth: = getBalanceSheet1125ToMonth (năm lớn nhất cắt đến tháng) */
  async compute(years: readonly number[], todayIso: string, toMonth?: number): Promise<BalanceSheet1125> {
    const raw = await this.fs.listTcamBalanceSheets(years);
    return balanceSheet1125(raw, todayIso, toMonth ? { years, month: toMonth } : undefined);
  }

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const years = parseYears(params.years);
    if (years.length === 0) throw new ReportParamError('years is required');
    const toMonth = parseIntParam(params.month, 0, 0, 12);
    const d = await this.compute(years, ctx.clock.today.iso, toMonth || undefined);
    const cols = [
      col('year', 'Năm'),
      col('month', 'Tháng'),
      col('itemNo', 'Mã số'),
      col('itemName', 'Chỉ tiêu'),
      col('closeAmount', 'Số cuối kỳ', 'decimal', 0),
      col('openAmount', 'Số đầu kỳ', 'decimal', 0),
    ];
    const rows = (xs: BalanceSheet1125[keyof BalanceSheet1125]) =>
      xs.map((r) => ({
        year: s(r.year),
        month: s(r.month),
        itemNo: s(r.ItemNo),
        itemName: s(r.ItemName ?? r.Description ?? r.Item),
        closeAmount: s(r.CloseAmount ?? '0'),
        openAmount: s(r.OpenAmount ?? '0'),
      }));
    return result(this.definition, { years: years.join(','), ...(toMonth ? { month: String(toMonth) } : {}) }, [
      { key: 'dataTaiSan', title: 'Tài sản', columns: cols, rows: rows(d.dataTaiSan) },
      { key: 'dataNguonVon', title: 'Nguồn vốn', columns: cols, rows: rows(d.dataNguonVon) },
      { key: 'dataAssetScope', title: 'VCSH / tổng TS theo quý', columns: cols, rows: rows(d.dataAssetScope) },
      {
        key: 'dataFinancialSpotlight',
        title: 'Tiêu điểm tài chính',
        columns: cols,
        rows: rows(d.dataFinancialSpotlight),
      },
    ]);
  }
}
