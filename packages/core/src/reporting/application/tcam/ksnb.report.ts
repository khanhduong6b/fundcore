import { BusinessDate, Decimal } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import {
  BRAVO_READ_PORT,
  type BravoReadPort,
  FINSUPPORT_READ_PORT,
  type FinsupportReadPort,
} from '../../../integration';
import { ALL_CUSTOMERS } from '../../domain/customer-scope';
import type { ReportDefinition, ReportParams, ReportResult, ReportRow } from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import { listCustomersAt } from '../../domain/tcam/customer-list';
import { type KsnbGroup, ksnbTable1, ksnbTable2, ksnbTrades } from '../../domain/tcam/ksnb';
import { TCAM_IC_SETTING_MODEL, type TcamIcReportSettingDoc } from '../../infra/schemas/tcam-ic-report-setting.schema';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseIntParam, result } from '../report-kit';
import { TcifInvestmentActivitiesReport } from '../tcif/investment-activities.report';
import { WorkingDays } from '../working-days';

const pad = (n: number) => String(n).padStart(2, '0');
const dec = (v: unknown) => {
  const s = v === null || v === undefined || v === '' ? '0' : String(v);
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : new Decimal(0);
};
const GROUP_LABEL: Record<KsnbGroup, string> = {
  CN_TN: 'Cá nhân trong nước',
  TC_TN: 'Tổ chức trong nước',
  CN_NN: 'Cá nhân nước ngoài',
  TC_NN: 'Tổ chức nước ngoài',
};

/**
 * C8 – Dữ liệu cung cấp KSNB (exportBCHDThang → getDataFileBCHD → sheet NOTE).
 * Bảng 1 (quy mô/giá dịch vụ TCGF–TCIF), bảng 2 (HĐ QLDM theo nhóm NĐT), bảng 3 (giao dịch tự doanh).
 */
@Injectable()
export class TcamKsnbReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.ksnb',
    code: 'C8',
    fund: 'TCAM',
    title: 'TCAM/TCIF/TCGF – Dữ liệu cung cấp KSNB',
    description:
      'Port getDataFileBCHD (phần Excel KSNB): bảng 1 TCIF (F2 D7/D27) + TCGF, bảng 2 phí QLDM (SoTongHopCongNo 13221) / số HĐ / GTTT theo CN–TC × trong nước–nước ngoài, bảng 3 mua bán tự doanh (XNT + SoChiTietCongNo 1311).',
    legacyRoutes: ['POST /cfo/tcam/report-bchd (file KSNB)'],
    params: [
      { key: 'month', label: 'Tháng', type: 'int', required: true },
      { key: 'year', label: 'Năm', type: 'int', required: true },
    ],
    exports: ['xlsx'],
    sources: ['BRAVO', 'MISA', 'FINSUPPORT'],
  };
  constructor(
    @Inject(BRAVO_READ_PORT) private readonly bravo: BravoReadPort,
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
    @InjectModel(TCAM_IC_SETTING_MODEL) private readonly settings: Model<TcamIcReportSettingDoc>,
    private readonly tcif: TcifInvestmentActivitiesReport,
    private readonly wd: WorkingDays,
  ) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const month = parseIntParam(params.month, 0, 1, 12);
    const year = parseIntParam(params.year, 0, 2000, 2100);
    if (!month || !year) throw new ReportParamError('Thiếu tháng/năm hợp lệ');
    const from = `${year}-${pad(month)}-01`;
    const end = BusinessDate.parse(`${year}-${pad(month)}-${pad(new Date(Date.UTC(year, month, 0)).getUTCDate())}`);
    const ytd = `${year}-01-01`;
    const conf = await this.settings.findOne({ key: 'default' }).lean();
    const exclude = conf?.ksnbExcludeCustomerCodes ?? [];
    // FlexService.getPrevBusDate(cuối tháng)[1]: ngày làm việc liền trước ngày làm việc cuối cùng ≤ cuối tháng
    const lastBus = await this.wd.recentOnOrBefore(end);
    const navDate = (await this.wd.lastBefore(lastBus)) ?? lastBus;
    const [congNo, congNoLuyKe, xnt, xntLuyKe, cn1311, cn1311LuyKe, customers, navs, tcif] = await Promise.all([
      this.bravo.runReport('SoTongHopCongNo', { fromDate: from, toDate: end.iso, account: '13221' }),
      this.bravo.runReport('SoTongHopCongNo', { fromDate: ytd, toDate: end.iso, account: '13221' }),
      this.bravo.runReport('TongHopNhapXuatTon', { fromDate: from, toDate: end.iso }),
      this.bravo.runReport('TongHopNhapXuatTon', { fromDate: ytd, toDate: end.iso }),
      this.bravo.runReport('SoChiTietCongNo', { fromDate: from, toDate: end.iso, account: '1311' }),
      this.bravo.runReport('SoChiTietCongNo', { fromDate: ytd, toDate: end.iso, account: '1311' }),
      this.fs.listCustomers(),
      this.fs.listNavsByDate(navDate.toDateInt()),
      this.tcif.run({ reportType: 'month', year: String(year), month: String(month) }, ctx),
    ]);
    const rowsOf = (k: string) => tcif.tables.find((t) => t.key === k)?.rows ?? [];
    const d7 = rowsOf('kqhd').find((r) => r.key === 'D7');
    const d27 = rowsOf('cdts').find((r) => r.key === 'D27');
    const t1 = ksnbTable1({
      tcgfSoLuongCCQ: null,
      tcgfTaiSanRong: null,
      tcgfPhiQlQuy: null,
      tcgfPhiQlQuyLuyKe: null,
      bangKe: null,
      bangKeLuyKe: null,
      tcifD7: dec(d7?.value),
      tcifD7Acc: dec(d7?.accValue),
      tcifD27: dec(d27?.value),
    });
    const active = listCustomersAt(customers, end.toDateInt(), ctx.clock, { scope: ALL_CUSTOMERS, qldmOnly: false })
      .map((l) => ({ code: l.customer.customerCode, name: l.customer.customerName }))
      .filter((c) => !exclude.includes(c.code));
    const t2 = ksnbTable2({
      congNo,
      congNoLuyKe,
      languageByCode: new Map(customers.map((c) => [c.customerCode, c.language])),
      activeCustomers: active,
      navs: navs.map((n) => ({ customerCode: n.customerCode, nav: dec(n.nav) })),
    });
    const t3 = ksnbTrades({ xnt, xntLuyKe, congNo1311: cn1311, congNo1311LuyKe: cn1311LuyKe });
    const f = (x: Decimal | null | undefined) => (x === null || x === undefined ? null : x.toFixed());
    const groups: KsnbGroup[] = ['CN_TN', 'TC_TN', 'CN_NN', 'TC_NN'];
    const t2Rows: ReportRow[] = groups.map((g) => ({
      group: GROUP_LABEL[g],
      contracts: String(t2.contracts[g]),
      marketValue: f(t2.marketValue[g]),
      fee: f(t2.fee[g]),
      feeLuyKe: f(t2.feeLuyKe[g]),
    }));
    const tot = t2.totals;
    t2Rows.push({
      group: 'Tổng',
      contracts: String(tot.contracts),
      marketValue: String(tot.marketValue),
      fee: String(tot.fee),
      feeLuyKe: String(tot.feeLuyKe),
    });
    const dec2 = (k: string, label: string) => ({ key: k, label, value: f(t1[k]) });
    return result(
      this.definition,
      { year: String(year), month: String(month), navDate: navDate.iso },
      [
        {
          key: 'table1',
          title: 'Bảng 1 – Quy mô quỹ & giá dịch vụ quản lý (đồng)',
          columns: [col('key', 'Mã'), col('label', 'Chỉ tiêu'), col('value', 'Giá trị', 'decimal', 0)],
          rows: [
            dec2('slCCQLuuHanh', 'TCGF – Số lượng CCQ lưu hành (H6)'),
            dec2('tsRongQuy', 'TCGF – Tài sản ròng (H7)'),
            dec2('tongGiaTriDVQL', 'TCGF – Tổng giá trị DV quản lý (H8)'),
            dec2('phiQLQuyMoTraCtyQlq', 'TCGF – Phí QL quỹ trả công ty QLQ (H9)'),
            dec2('giaDichVuMuaLai', 'TCGF – Giá dịch vụ mua lại (H13)'),
            dec2('quyTCIF', 'TCIF – Vốn quỹ (K6)'),
            dec2('tsRongTCIF', 'TCIF – Tài sản ròng D27 (K7)'),
            dec2('tongGiaTriDVQLTCIF', 'TCIF – Tổng giá trị DV quản lý (K8)'),
            dec2('chiPhiQl', 'TCIF – Chi phí quản lý D7 (K9)'),
            dec2('totalVon', 'Tổng vốn (L6/M6)'),
            dec2('totalTsRong', 'Tổng tài sản ròng (L7/M7)'),
            dec2('totalGiaTriDV', 'Tổng giá trị DV (L8)'),
            dec2('totalGiaTriDVQL', 'Tổng giá trị DV quản lý (L9)'),
            dec2('totalGiaDVMuaLai', 'Tổng giá DV mua lại (L13)'),
            dec2('tongGiaTriDVQLLuyKe', 'Lũy kế – Tổng giá trị DV quản lý (M8)'),
            dec2('giaDVLuyKe', 'Lũy kế – Giá DV quản lý (M9)'),
            dec2('giaDichVuMuaLaiLuyKe', 'Lũy kế – Giá DV mua lại (M13)'),
          ],
        },
        {
          key: 'table2',
          title: 'Bảng 2 – Hợp đồng QLDM theo nhóm nhà đầu tư (D–G 21–28)',
          columns: [
            col('group', 'Nhóm NĐT'),
            col('contracts', 'Số HĐ', 'decimal', 0),
            col('marketValue', 'Giá trị thị trường (NAV)', 'decimal', 0),
            col('fee', 'Phí QLDM tháng', 'decimal', 0),
            col('feeLuyKe', 'Phí QLDM lũy kế', 'decimal', 0),
          ],
          rows: t2Rows,
        },
        {
          key: 'table3',
          title: 'Bảng 3 – Giao dịch chứng khoán tự doanh (dòng 43/45/56)',
          columns: [col('key', 'Chỉ tiêu'), col('value', 'Giá trị', 'decimal', 0)],
          rows: Object.entries(t3).map(([key, v]) => ({ key, value: f(v) })),
        },
      ],
      {
        warnings: [
          'TCGF (bảng 1: SL CCQ, tài sản ròng, phí QL quỹ, giá DV mua lại) chưa có nguồn: cần port calcTCGFMonthlyReport và proc Bravo E01 usp_Kct_BangKeChiTietChungTuTheoTaiKhoan (pool TCAM_OPEN, chưa có trong allowlist) – đang tính như 0',
          ...(exclude.length
            ? []
            : ['Chưa cấu hình ksnbExcludeCustomerCodes (finsupport loại 1 khách khỏi số HĐ/GTTT)']),
        ],
        notes: [
          `GTTT = NAV đã lưu (tcam_qlts_navs) ngày ${navDate.iso}; finsupport tính lại bằng calDataCustomerNavReport (chưa port)`,
          'Sheet "Chi tiết giá thị trường" (tên khách) không xuất trong JSON/Excel fundcore để tránh PII; template KSNB: xem docs',
        ],
      },
    );
  }
}
