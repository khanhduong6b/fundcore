import { Inject, Injectable } from '@nestjs/common';
import { FINSUPPORT_READ_PORT, type FinsupportReadPort } from '../../../integration';
import type {
  ReportColumn,
  ReportDefinition,
  ReportParams,
  ReportResult,
  ReportTable,
} from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import { dailyCcqAgents, normalizeLegacyCcqMonth, thirteenMonths } from '../../domain/tcgf/monthly';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseIntParam, result } from '../report-kit';

type Doc = Readonly<Record<string, unknown>>;
const txt = (v: unknown) =>
  v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);

/** Bảng thô cho mảng Bravo đã lưu (kqkd/xnt/dthd…): cột = hợp các khoá */
function rawTable(key: string, title: string, rows: unknown): ReportTable {
  const list = Array.isArray(rows) ? (rows as Doc[]) : [];
  const keys = [...new Set(list.flatMap((r) => (r && typeof r === 'object' ? Object.keys(r) : [])))];
  const columns: ReportColumn[] = keys.map((k) => col(k, k));
  return { key, title, columns, rows: list.map((r) => Object.fromEntries(keys.map((k) => [k, txt(r?.[k])]))) };
}

/** G1 – Báo cáo tháng TCGF = getDataMonthReportTCFG (đọc bản job đã lưu; không PDF/email) */
@Injectable()
export class TcgfMonthlyReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcgf.monthly',
    code: 'G1',
    fund: 'TCGF',
    title: 'TCGF – Báo cáo tháng',
    description:
      'Port getDataMonthReportTCFG: bản tháng mới nhất trong 13 tháng (tcsc_fin_tcgf_monthly_reports, chỉ đọc) gồm kqkd/xnt/dthd (+năm trước), ccq ngày (chuẩn hoá đại lý dạng cũ), ccqMonth 13 tháng, UnitNAV ≤ cuối tháng, chỉ số trong khoảng NAV.',
    legacyRoutes: ['GET /cfo/tcgf/getDataMonthReport'],
    params: [
      { key: 'month', label: 'Tháng', type: 'text', required: true },
      { key: 'year', label: 'Năm', type: 'text', required: true },
    ],
    exports: ['xlsx'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort) {}

  async run(params: ReportParams, _ctx: ReportContext): Promise<ReportResult> {
    const month = parseIntParam(params.month, 0, 1, 12);
    const year = parseIntParam(params.year, 0, 2000, 2100);
    if (!month || !year) throw new ReportParamError('Missing params year or month');
    const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const tdateInt = year * 10000 + month * 100 + last; // allow-number: dateInt
    const [docs, allNavs] = await Promise.all([
      this.fs.listTcgfMonthlyReports(thirteenMonths(year, month)),
      this.fs.listTcgfUnitNavs(),
    ]);
    const navs = allNavs.filter((n) => n.dateInt <= tdateInt).sort((a, b) => a.dateInt - b.dateInt);
    const index =
      navs.length > 0
        ? await this.fs.listIndex('VNINDEX', navs[0]?.dateInt ?? 0, navs[navs.length - 1]?.dateInt ?? 0)
        : [];
    const latest = (docs[docs.length - 1] ?? {}) as Doc;
    const ccq = Array.isArray(latest.ccq) ? (latest.ccq as Doc[]) : [];
    const warnings: string[] = [];
    if (!docs.length) warnings.push(`Chưa có báo cáo tháng TCGF đã lưu trong 13 tháng tới ${month}/${year}`);
    else if (Number(latest.year) !== year || Number(latest.month) !== month)
      warnings.push(
        `Chưa có bản ${month}/${year}; finsupport trả bản gần nhất ${txt(latest.month)}/${txt(latest.year)}`,
      );

    const months = docs.map((d) => {
      const ym = `${txt(d.year)}${txt(d.month).padStart(2, '0')}`;
      return { ym, m: normalizeLegacyCcqMonth(d.ccqMonth as Doc | undefined) };
    });
    const tot = ['slccqCaNhan', 'slccqToChuc', 'slccqTong', 'slndtCaNhan', 'slndtToChuc', 'slndtTong'] as const;
    return result(
      this.definition,
      { month: String(month), year: String(year), reportYear: txt(latest.year), reportMonth: txt(latest.month) },
      [
        {
          key: 'ccq',
          title: 'CCQ theo ngày',
          columns: [
            col('dateInt', 'Ngày'),
            col('slCaNhan', 'SL cá nhân', 'decimal', 0),
            col('slToChuc', 'SL tổ chức', 'decimal', 0),
            col('slTong', 'SL tổng', 'decimal', 0),
            col('ccqPhatHanh', 'CCQ phát hành', 'decimal', 0),
            col('ccqMuaVao', 'CCQ mua vào', 'decimal', 0),
            col('slNdtMua', 'NĐT mua', 'decimal', 0),
            col('slNdtBan', 'NĐT bán', 'decimal', 0),
            col('tyTrongCaNhan', 'Tỷ trọng CN %', 'decimal', 2),
            col('tyTrongToChuc', 'Tỷ trọng TC %', 'decimal', 2),
            col('isphatSinhGd', 'Phát sinh GD'),
          ],
          rows: ccq.map((e) => ({
            dateInt: txt(e.dateInt),
            slCaNhan: txt(e.slCaNhan),
            slToChuc: txt(e.slToChuc),
            slTong: txt(e.slTong),
            ccqPhatHanh: txt(e.ccqPhatHanh),
            ccqMuaVao: txt(e.ccqMuaVao),
            slNdtMua: txt(e.slNdtMua),
            slNdtBan: txt(e.slNdtBan),
            tyTrongCaNhan: txt(e.tyTrongCaNhan),
            tyTrongToChuc: txt(e.tyTrongToChuc),
            isphatSinhGd: e.isphatSinhGd ? 'x' : '',
          })),
        },
        {
          key: 'ccqAgents',
          title: 'CCQ theo ngày – đại lý',
          columns: [
            col('dateInt', 'Ngày'),
            col('agent', 'Đại lý'),
            col('gtPhatHanh', 'GT phát hành', 'decimal', 0),
            col('gtMuaVao', 'GT mua vào', 'decimal', 0),
            col('slNdtRecords', 'NĐT', 'decimal', 0),
            col('slNdtGdRecords', 'NĐT GD', 'decimal', 0),
          ],
          rows: ccq.flatMap((e) =>
            dailyCcqAgents(e).map((a) => ({
              dateInt: txt(e.dateInt),
              agent: a.label,
              gtPhatHanh: a.gtPhatHanh.toFixed(),
              gtMuaVao: a.gtMuaVao.toFixed(),
              slNdtRecords: a.slNdtRecords.toFixed(),
              slNdtGdRecords: a.slNdtGdRecords.toFixed(),
            })),
          ),
        },
        {
          key: 'ccqMonth',
          title: 'CCQ theo tháng (13 tháng)',
          columns: [col('ym', 'Tháng'), col('agent', 'Đại lý'), ...tot.map((k) => col(k, k, 'decimal', 0))],
          rows: months.flatMap(({ ym, m }) => [
            { ym, agent: 'Tổng', ...Object.fromEntries(tot.map((k) => [k, m.totals[k].toFixed()])) },
            ...Object.values(m.agents).map((a) => ({
              ym,
              agent: a.label,
              ...Object.fromEntries(tot.map((k) => [k, a[k].toFixed()])),
            })),
          ]),
        },
        {
          key: 'navccq',
          title: `UnitNAV đến ${tdateInt}`,
          columns: [col('dateInt', 'Ngày'), col('unitNav', 'UnitNAV', 'decimal', 4)],
          rows: navs.map((n) => ({ dateInt: String(n.dateInt), unitNav: n.unitNav })),
        },
        {
          key: 'index',
          title: 'VN-Index',
          columns: [col('dateInt', 'Ngày'), col('value', 'Điểm', 'decimal', 2)],
          rows: index.map((p) => ({ dateInt: String(p.dateInt), value: p.value })),
        },
        rawTable('kqkd', 'Cân đối kế toán (kqkd)', latest.kqkd),
        rawTable('kqkdLastYear', 'Cân đối kế toán năm trước', latest.kqkdLastYear),
        rawTable('xnt', 'Tổng hợp nhập xuất tồn', latest.xnt),
        rawTable('dthd', 'Cơ cấu doanh thu', latest.dthd),
        rawTable('dthdLastYear', 'Cơ cấu doanh thu năm trước', latest.dthdLastYear),
      ],
      {
        warnings,
        notes: [
          'Chỉ số: finsupport đọc marketTradingData (model không có trong bản nguồn) – fundcore dùng mdds_daily_index_datas VNINDEX',
          'navccq: chỉ UnitNAV (finsupport trả cả bản ghi tcsc_fin_tcgf_navs)',
          'PDF/email ngoài phạm vi',
        ],
      },
    );
  }
}
