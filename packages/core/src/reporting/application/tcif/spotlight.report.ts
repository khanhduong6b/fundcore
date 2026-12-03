import { Inject, Injectable } from '@nestjs/common';
import { MISA_READ_PORT, type MisaReadPort } from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import { lastDayOfMonthInt } from '../../domain/tcif/kqhdkd';
import {
  INCOME_SPOTLIGHT_LINES,
  INVESTMENT_SPOTLIGHT_LINES,
  incomeStatementSpotlight,
  investmentSpotlight,
} from '../../domain/tcif/spotlight';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseIntParam, result } from '../report-kit';

const endIso = (y: number, m: number) => {
  const d = lastDayOfMonthInt(y, m);
  return `${Math.floor(d / 10000)}-${String(Math.floor(d / 100) % 100).padStart(2, '0')}-${String(d % 100).padStart(2, '0')}`;
};

/** F6 – Tiêu điểm KQHĐ đầu tư = getReportInvestmentSpotlight */
@Injectable()
export class TcifSpotlightReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcif.spotlight',
    code: 'F6',
    fund: 'TCIF',
    title: 'TCIF – Tiêu điểm kết quả hoạt động đầu tư',
    description:
      'Port getReportInvestmentSpotlight: D0–D22 từ Misa SoNhatKyChung cho tháng, cùng kỳ năm trước, lũy kế năm và lũy kế năm trước; % thay đổi 1 chữ số lẻ.',
    legacyRoutes: ['GET /tcif/report/investment-spotlight'],
    params: [
      { key: 'y', label: 'Năm', type: 'text', required: true },
      { key: 'm', label: 'Tháng', type: 'text', required: true },
    ],
    exports: ['xlsx'],
    sources: ['MISA'],
  };
  constructor(@Inject(MISA_READ_PORT) private readonly misa: MisaReadPort) {}

  async run(params: ReportParams, _ctx: ReportContext): Promise<ReportResult> {
    const y = parseIntParam(params.y ?? params.year, 0, 2000, 2100);
    const m = parseIntParam(params.m ?? params.month, 0, 1, 12);
    if (!y || !m) throw new ReportParamError('Thiếu y/m hợp lệ');
    const mm = String(m).padStart(2, '0');
    const q = (fromDate: string, toDate: string) => this.misa.runReport('SoNhatKyChung', { fromDate, toDate });
    const data = (await Promise.all([
      q(`${y}-${mm}-01`, endIso(y, m)),
      q(`${y - 1}-${mm}-01`, endIso(y - 1, m)),
      q(`${y}-01-01`, endIso(y, m)),
      q(`${y - 1}-01-01`, endIso(y - 1, m)),
    ])) as unknown as Parameters<typeof investmentSpotlight>[0];
    const r = investmentSpotlight(data);
    return result(this.definition, { y: String(y), m: String(m) }, [
      {
        key: 'spotlight',
        title: `Tiêu điểm KQHĐ ${m}/${y}`,
        columns: [
          col('key', 'Mã'),
          col('name', 'Chỉ tiêu'),
          col('curValue', 'Kỳ này', 'decimal', 0),
          col('prevValue', 'Cùng kỳ', 'decimal', 0),
          col('percent', '% ', 'decimal', 1),
          col('curAccValue', 'Lũy kế', 'decimal', 0),
          col('prevAccValue', 'Lũy kế cùng kỳ', 'decimal', 0),
          col('accPercent', '% lũy kế', 'decimal', 1),
        ],
        rows: INVESTMENT_SPOTLIGHT_LINES.map((l) => {
          const v = r.get(l.key);
          return {
            key: l.key,
            name: l.name,
            curValue: v ? v.cur.toFixed() : null,
            prevValue: v ? v.prev.toFixed() : null,
            percent: v ? v.percent.toFixed() : null,
            curAccValue: v ? v.curAcc.toFixed() : null,
            prevAccValue: v ? v.prevAcc.toFixed() : null,
            accPercent: v ? v.accPercent.toFixed() : null,
          };
        }),
      },
    ]);
  }
}

/** F6 – Tiêu điểm báo cáo tình hình tài chính = getIncomeStatementSpotlight */
@Injectable()
export class TcifIncomeStatementSpotlightReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcif.income-statement-spotlight',
    code: 'F6',
    fund: 'TCIF',
    title: 'TCIF – Tiêu điểm tình hình tài chính (4 năm)',
    description:
      'Port getIncomeStatementSpotlight: D1–D19 từ Misa CanDoiTaiKhoan + SoNhatKyChung năm hiện tại (đến tháng m) và 3 năm trước; ROAA = D16 / TS bình quân 2 năm.',
    legacyRoutes: ['GET /tcif/report/income-statement-spotlight'],
    params: [
      { key: 'y', label: 'Năm', type: 'text', required: true },
      { key: 'm', label: 'Đến tháng (trống = cả năm)', type: 'text' },
    ],
    exports: ['xlsx'],
    sources: ['MISA'],
  };
  constructor(@Inject(MISA_READ_PORT) private readonly misa: MisaReadPort) {}

  async run(params: ReportParams, _ctx: ReportContext): Promise<ReportResult> {
    const y = parseIntParam(params.y ?? params.year, 0, 2000, 2100);
    if (!y) throw new ReportParamError('Thiếu y hợp lệ');
    const m = params.m?.trim() ? parseIntParam(params.m, 12, 1, 12) : null;
    const periods: [string, string][] = [
      [`${y}-01-01`, m ? endIso(y, m) : `${y}-12-31`],
      [`${y - 1}-01-01`, `${y - 1}-12-31`],
      [`${y - 2}-01-01`, `${y - 2}-12-31`],
      [`${y - 3}-01-01`, `${y - 3}-12-31`],
    ];
    const [canDoi, nhatKy] = await Promise.all([
      Promise.all(periods.map(([fromDate, toDate]) => this.misa.runReport('CanDoiTaiKhoan', { fromDate, toDate }))),
      Promise.all(periods.map(([fromDate, toDate]) => this.misa.runReport('SoNhatKyChung', { fromDate, toDate }))),
    ]);
    const r = incomeStatementSpotlight(
      canDoi as unknown as Parameters<typeof incomeStatementSpotlight>[0],
      nhatKy as unknown as Parameters<typeof incomeStatementSpotlight>[1],
    );
    return result(this.definition, { y: String(y), m: m ? String(m) : '' }, [
      {
        key: 'spotlight',
        title: `Tiêu điểm tài chính ${y}`,
        columns: [
          col('key', 'Mã'),
          col('name', 'Chỉ tiêu'),
          col('curValue', String(y), 'decimal', 4),
          col('prevValue', String(y - 1), 'decimal', 4),
          col('prev2Value', String(y - 2), 'decimal', 4),
          col('prev3Value', String(y - 3), 'decimal', 4),
          col('percent', '% so năm trước', 'decimal', 1),
        ],
        rows: INCOME_SPOTLIGHT_LINES.map((l) => {
          const v = r.get(l.key);
          return {
            key: l.key,
            name: l.name,
            curValue: v ? (v.values[0]?.toFixed() ?? null) : null,
            prevValue: v ? (v.values[1]?.toFixed() ?? null) : null,
            prev2Value: v ? (v.values[2]?.toFixed() ?? null) : null,
            prev3Value: v ? (v.values[3]?.toFixed() ?? null) : null,
            percent: v ? v.percent.toFixed() : null,
          };
        }),
      },
    ]);
  }
}
