import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import {
  BRAVO_READ_PORT,
  type BravoReadPort,
  FINSUPPORT_READ_PORT,
  type FinsupportReadPort,
} from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult, ReportRow, ReportTable } from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import { OPEX_R1, OPEX_R2, type OpexLineDef, opexByDept, opexManagement, opexMonthly } from '../../domain/tcam/opex';
import { TCAM_OPEX_DEPT_MODEL, type TcamOpexDeptSettingDoc } from '../../infra/schemas/tcam-opex-dept-setting.schema';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseIntParam, result } from '../report-kit';

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

/** C2 – OPEX TCAM: năm (R1/R2 theo tháng), theo phòng × khoản mục (tháng), quản trị (tháng) */
@Injectable()
export class TcamOpexReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.opex',
    code: 'C2',
    fund: 'TCAM',
    title: 'TCAM – OPEX',
    description:
      'Port getOPEXreport (R1/R2 12 tháng từ SoTongHopTaiKhoan), getOPEXDeptReportByMonth (BangKeChungTu TK 6* theo phòng × khoản mục), getOPEXmanagementData (QLDM/QLQ/Tự doanh/QL chung).',
    legacyRoutes: [
      'GET /cfo/tcam/opex-report',
      'GET /cfo/tcam/opex-report-by-dept-month',
      'GET /cfo/tcam/opex-management',
    ],
    params: [
      {
        key: 'view',
        label: 'Kiểu xem',
        type: 'select',
        default: 'year',
        options: [
          { value: 'year', label: 'Theo năm (R1/R2)' },
          { value: 'dept', label: 'Theo phòng × khoản mục (tháng)' },
          { value: 'management', label: 'Quản trị (tháng)' },
        ],
      },
      { key: 'year', label: 'Năm', type: 'int', required: true },
      { key: 'month', label: 'Tháng (dept/management)', type: 'int' },
    ],
    exports: ['xlsx'],
    sources: ['FINSUPPORT', 'BRAVO'],
  };
  constructor(
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
    @Inject(BRAVO_READ_PORT) private readonly bravo: BravoReadPort,
    @InjectModel(TCAM_OPEX_DEPT_MODEL) private readonly deptSettings: Model<TcamOpexDeptSettingDoc>,
  ) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const view = String(params.view ?? 'year');
    const [ty, tm] = ctx.clock.today.iso.split('-').map(Number) as [number, number];
    const year = parseIntParam(params.year, ty, 2000, 2100);
    if (view === 'year') return this.yearView(year);
    const month = parseIntParam(params.month, tm, 0, 99);
    if (month < 1 || month > 12) throw new ReportParamError('Thang khong hop le');
    const settings = await this.deptSettings.findOne({ key: 'default' }).lean();
    if (!settings) throw new ReportParamError('Thiếu cấu hình tcam_opex_dept_settings (chạy migration)');
    const [bangKe, catg, soTongHop] = await Promise.all([
      this.fs.listTcamBangKeOpex(year, month),
      this.bravo.runReport('ExpenseCatgList', {}),
      view === 'management' ? this.fs.listTcamSoTongHopTaiKhoan(year, month) : Promise.resolve([]),
    ]);
    const by = opexByDept(bangKe, catg, settings);
    const echo = { view, year: String(year), month: String(month) };
    if (view === 'management') {
      const rows = opexManagement(by, soTongHop).map((r) => ({
        key: r.key,
        name: r.name,
        qldm: r.qldm.toFixed(),
        qlq: r.qlq.toFixed(),
        tudoanh: r.tudoanh.toFixed(),
        qlchung: r.qlchung.toFixed(),
      }));
      return result(this.definition, echo, [
        {
          key: 'management',
          title: `OPEX quản trị ${month}/${year}`,
          columns: [
            col('key', 'Mã'),
            col('name', 'Chỉ tiêu'),
            col('qldm', 'QLDM', 'decimal', 0),
            col('qlq', 'QLQ', 'decimal', 0),
            col('tudoanh', 'Tự doanh', 'decimal', 0),
            col('qlchung', 'QL chung', 'decimal', 0),
          ],
          rows,
        },
      ]);
    }
    const deptCols = by.deptColumns.map((d) => col(`d_${d.code}`, d.name, 'decimal', 0));
    const rows: ReportRow[] = by.rows.map((r) => {
      const o: Record<string, string> = {
        expenseCatgCode: r.expenseCatgCode,
        expenseCatgName: r.expenseCatgName,
        total: r.total.toFixed(),
      };
      for (const d of by.deptColumns) o[`d_${d.code}`] = (r.valuesByDept.get(d.code) ?? null)?.toFixed() ?? '';
      return o;
    });
    return result(
      this.definition,
      { ...echo, grandTotal: by.grandTotal.toFixed() },
      [
        {
          key: 'byDept',
          title: `OPEX theo phòng ${month}/${year}`,
          columns: [
            col('expenseCatgCode', 'Mã KM'),
            col('expenseCatgName', 'Khoản mục'),
            ...deptCols,
            col('total', 'Tổng', 'decimal', 0),
          ],
          rows,
        },
      ],
      { notes: ['Mã phòng ánh xạ theo cấu hình tcam_opex_dept_settings (seed từ DEPT_CODE_MAPPING finsupport)'] },
    );
  }

  private async yearView(year: number): Promise<ReportResult> {
    const data = await this.fs.listTcamSoTongHopTaiKhoan(year);
    const table = (key: string, title: string, lines: readonly OpexLineDef[]): ReportTable => ({
      key,
      title,
      columns: [col('key', 'Mã'), col('name', 'Chỉ tiêu'), ...MONTHS.map((m) => col(`m${m}`, `T${m}`, 'decimal', 0))],
      rows: lines.map((l) => {
        const v = opexMonthly(data, l);
        const o: Record<string, string> = { key: l.key, name: l.name };
        MONTHS.forEach((m, i) => {
          o[`m${m}`] = (v[i] ?? v[0])?.toFixed() ?? '0';
        });
        return o;
      }),
    });
    return result(
      this.definition,
      { view: 'year', year: String(year) },
      [table('R1', 'R1 – Chi phí theo đối tượng', OPEX_R1), table('R2', 'R2 – Chi phí hoạt động / QLDN', OPEX_R2)],
      {
        notes: [
          'Dòng cha CP1/CP2 = 0 như finsupport (giao diện tự cộng)',
          'Tháng lấy month || Month || PeriodMonth || 1',
        ],
      },
    );
  }
}
