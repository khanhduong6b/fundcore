import { Inject, Injectable } from '@nestjs/common';
import {
  BRAVO_READ_PORT,
  type BravoReadPort,
  FINSUPPORT_READ_PORT,
  type FinsupportReadPort,
} from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult, ReportRow } from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import { computeTcamKqhdkd, type KqhdkdData } from '../../domain/tcam/kqhdkd';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseIntParam, result } from '../report-kit';

const pad = (n: number) => String(n).padStart(2, '0');
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** months "1,2,3" → [1,2,3] (bỏ giá trị ngoài 1..12) */
export function parseMonths(v: unknown): number[] {
  const out = String(v ?? '')
    .split(',')
    .map((x) => Number(x.trim()))
    .filter((x) => Number.isInteger(x) && x >= 1 && x <= 12);
  return [...new Set(out)];
}

/** C7 – KQHĐKD TCAM (= TCAMReportController.getDataKqHdKd): Bravo bảng kê chứng từ theo tháng + chi phí đã lưu. */
@Injectable()
export class TcamKqhdkdReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.kqhdkd',
    code: 'C7',
    fund: 'TCAM',
    title: 'TCAM – Kết quả hoạt động kinh doanh',
    description:
      'Port getDataKqHdKd: doanh thu (QLQ, QLDM, tự doanh, QL nguồn vốn, khác) từ usp_Kct_TransactionListing; chi phí từ tcam_qlts_chi_phis + lỗ KD 6351 / đánh giá chênh lệch 6352; LNTT theo tháng.',
    legacyRoutes: ['GET /tcam/report/kqhdkd/kqhdkd'],
    params: [
      { key: 'months', label: 'Các tháng (1,2,3)', type: 'text', required: true },
      { key: 'year', label: 'Năm', type: 'int', required: true },
    ],
    exports: ['xlsx'],
    sources: ['BRAVO', 'FINSUPPORT'],
  };
  constructor(
    @Inject(BRAVO_READ_PORT) private readonly bravo: BravoReadPort,
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
  ) {}

  async compute(year: number, months: readonly number[]): Promise<KqhdkdData> {
    const [chiPhi, bangKe] = await Promise.all([
      this.fs.listTcamChiPhi(year, months),
      Promise.all(
        months.map((m) =>
          this.bravo.runReport('TransactionListingAll', {
            fromDate: `${year}-${pad(m)}-01`,
            toDate: `${year}-${pad(m)}-${pad(lastDay(year, m))}`,
          }),
        ),
      ),
    ]);
    return computeTcamKqhdkd(year, months, chiPhi, new Map(months.map((m, i) => [m, bangKe[i] ?? []])));
  }

  async run(params: ReportParams, _ctx: ReportContext): Promise<ReportResult> {
    const year = parseIntParam(params.year, 0, 0, 9999);
    const months = parseMonths(params.months);
    if (!year || months.length === 0) throw new ReportParamError('Thang hoac nam khong hop le');
    const d = await this.compute(year, months);
    const detailKeys = Object.keys(d.dataByMonth[0]?.chiPhiDetail ?? {});
    const dtKeys = Object.keys(d.dataByMonth[0]?.doanhThuDetail ?? {});
    const byMonth: ReportRow[] = d.dataByMonth.map((r) => ({
      month: String(r.month),
      doanhThu: r.doanhThu.toFixed(),
      chiPhi: r.chiPhi.toFixed(),
      thue: r.thue.toFixed(),
      loiNhuanTT: r.loiNhuanTT.toFixed(),
      ...Object.fromEntries(dtKeys.map((k) => [`dt_${k}`, r.doanhThuDetail[k]?.toFixed() ?? '0'])),
      ...Object.fromEntries(detailKeys.map((k) => [`cp_${k}`, r.chiPhiDetail[k]?.toFixed() ?? '0'])),
    }));
    return result(this.definition, { year: String(year), months: months.join(',') }, [
      {
        key: 'doanhThu',
        title: 'Doanh thu (cộng các tháng)',
        columns: [col('key', 'Chỉ tiêu'), col('value', 'Giá trị', 'decimal', 0)],
        rows: Object.entries(d.doanhThu).map(([key, v]) => ({ key, value: v.toFixed() })),
      },
      {
        key: 'chiPhiList',
        title: 'Chi phí theo khoản mục',
        columns: [col('code', 'Mã'), col('name', 'Khoản mục'), col('amount', 'Số tiền', 'decimal', 0)],
        rows: d.chiPhiList.map((x) => ({
          code: x.ExpenseCatgCode,
          name: x.ExpenseCatgName,
          amount: x.Amount.toFixed(),
        })),
      },
      {
        key: 'dataByMonth',
        title: 'Theo tháng',
        columns: [
          col('month', 'Tháng'),
          col('doanhThu', 'Doanh thu', 'decimal', 0),
          col('chiPhi', 'Chi phí', 'decimal', 0),
          col('thue', 'Thuế TNDN', 'decimal', 0),
          col('loiNhuanTT', 'LNTT', 'decimal', 0),
          ...dtKeys.map((k) => col(`dt_${k}`, `DT ${k}`, 'decimal', 0)),
          ...detailKeys.map((k) => col(`cp_${k}`, `CP ${k}`, 'decimal', 0)),
        ],
        rows: byMonth,
      },
    ]);
  }
}
