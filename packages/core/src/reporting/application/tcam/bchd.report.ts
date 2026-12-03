import { Decimal } from '@fundcore/kernel';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import type { ReportDefinition, ReportParams, ReportResult, ReportRow } from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import { DOCX_CONTENT_TYPE, renderDocx, viNumber } from '../../infra/export/docx';
import { TEMPLATES } from '../../infra/export/templates';
import { TCAM_IC_SETTING_MODEL, type TcamIcReportSettingDoc } from '../../infra/schemas/tcam-ic-report-setting.schema';
import type { ExportedFile, ReportContext, ReportHandler } from '../report-handler';
import { parseIntParam } from '../report-kit';
import { TcamKsnbReport } from './ksnb.report';

const GROUP_KEYS = ['CN_TN', 'TC_TN', 'CN_NN', 'TC_NN'] as const;

/**
 * Dữ liệu Word BCHĐ (getDataFileBCHD → dataWord) từ kết quả C8: table1/table2.
 * tableToChuc (nhân sự HR) và tableHDTuVan (tư vấn) chưa có nguồn → để trống.
 */
export function bchdWordData(ksnb: ReportResult, textHeader: string, year: number, month: number) {
  const rows = (k: string): readonly ReportRow[] => ksnb.tables.find((t) => t.key === k)?.rows ?? [];
  const t1: Record<string, string> = {};
  for (const r of rows('table1')) t1[String(r.key)] = viNumber(r.value as string | null);
  const g = rows('table2');
  const t2: Record<string, string> = {};
  GROUP_KEYS.forEach((k, i) => {
    const r = g[i] ?? {};
    t2[`contracts_${k}`] = viNumber(r.contracts as string);
    t2[`marketValue_${k}`] = viNumber(r.marketValue as string);
    t2[`fee_${k}`] = viNumber(r.fee as string);
    t2[`fee_${k}_luyke`] = viNumber(r.feeLuyKe as string);
  });
  const sum = (field: string, idx: number[]) =>
    viNumber(idx.reduce((s, i) => s.plus(String(g[i]?.[field] ?? '0')), new Decimal(0)));
  Object.assign(t2, {
    totalContract_TN: sum('contracts', [0, 1]),
    totalContract_NN: sum('contracts', [2, 3]),
    totalContract: sum('contracts', [0, 1, 2, 3]),
    marketValue_TN: sum('marketValue', [0, 1]),
    marketValue_NN: sum('marketValue', [2, 3]),
    totalMarketValue: sum('marketValue', [0, 1, 2, 3]),
    totalFee_TN: sum('fee', [0, 1]),
    totalFee_NN: sum('fee', [2, 3]),
    totalFee: sum('fee', [0, 1, 2, 3]),
    totalFee_TN_luyke: sum('feeLuyKe', [0, 1]),
    totalFee_NN_luyke: sum('feeLuyKe', [2, 3]),
    totalFee_luyke: sum('feeLuyKe', [0, 1, 2, 3]),
  });
  return {
    textHeader,
    currMonth: String(month).padStart(2, '0'),
    currYear: String(year),
    table1: t1,
    table2: t2,
    tableToChuc: {},
    tableHDTuVan: {},
  };
}

/** C6 – Báo cáo hoạt động tháng/năm gửi UBCKNN (exportBCHDThang / exportBCHDNam, Word). */
@Injectable()
export class TcamBchdReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.bchd',
    code: 'C6',
    fund: 'TCAM',
    title: 'TCAM – Báo cáo hoạt động tháng/năm (UBCKNN)',
    description:
      'Port exportBCHDThang/exportBCHDNam: số liệu bảng 1/2 dùng chung getDataFileBCHD với C8, xuất Word theo template BCHĐ (đã làm sạch).',
    legacyRoutes: ['GET /cfo/tcam/report-bchd', 'GET /cfo/tcam/report-bchd-year'],
    params: [
      { key: 'year', label: 'Năm', type: 'int', required: true },
      { key: 'month', label: 'Tháng (bỏ trống = báo cáo năm)', type: 'int' },
    ],
    exports: ['docx', 'xlsx'],
    sources: ['BRAVO', 'MISA', 'FINSUPPORT'],
  };
  constructor(
    private readonly ksnb: TcamKsnbReport,
    @InjectModel(TCAM_IC_SETTING_MODEL) private readonly settings: Model<TcamIcReportSettingDoc>,
  ) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const year = parseIntParam(params.year, 0, 2000, 2100);
    if (!year) throw new ReportParamError('Thiếu năm hợp lệ');
    const m = parseIntParam(params.month, 0, 0, 12);
    // báo cáo năm: số liệu đến hết tháng 12 (lũy kế = cả năm)
    const month = m || 12;
    const r = await this.ksnb.run({ year: String(year), month: String(month) }, ctx);
    return {
      ...r,
      reportId: this.definition.id,
      code: this.definition.code,
      title: m ? `${this.definition.title} – tháng ${month}/${year}` : `${this.definition.title} – năm ${year}`,
      params: { year: String(year), month: m ? String(m) : '' },
      notes: [
        ...(r.notes ?? []),
        'Word: mục Tổ chức nhân sự (tableToChuc) và Tư vấn đầu tư (tableHDTuVan) để trống – chưa có nguồn HR/tư vấn',
      ],
    };
  }

  async exportDocx(r: ReportResult): Promise<ExportedFile> {
    const year = Number(r.params.year);
    const month = r.params.month ? Number(r.params.month) : 0;
    const textHeader = month ? `Tháng ${String(month).padStart(2, '0')} năm ${year}` : `Năm ${year}`;
    const conf = await this.settings.findOne({ key: 'default' }).lean();
    const data = { ...bchdWordData(r, textHeader, year, month || 12), ...(conf?.bchdSigners ?? {}) };
    const filename = month
      ? `TCAM_BaoCaoThang_HoatDongThang ${String(month).padStart(2, '0')}.${year}.docx`
      : `TCAM_BaoCaoNam_HoatDong ${year}.docx`;
    return { filename, contentType: DOCX_CONTENT_TYPE, body: renderDocx(TEMPLATES.tcamBaoCaoThangHoatDong, data) };
  }
}
