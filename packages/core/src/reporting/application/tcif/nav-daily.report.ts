import { Decimal } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import { MISA_READ_PORT, type MisaReadPort } from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import { computeTcifNavDaily, journalFromDateIso } from '../../domain/tcif/nav-daily';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseDate, result } from '../report-kit';
import { P_DATE } from '../tcam/common';
import { WorkingDays } from '../working-days';
import { TcifProTradeService } from './pro-trade.service';

const pct = (v: Decimal, total: Decimal) => (total.isZero() ? '0' : v.div(total).toFixed());

/** F1 – NAV cuối ngày TCIF (getDataReportNavDaily) */
@Injectable()
export class TcifNavDailyReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcif.nav-daily',
    code: 'F1',
    fund: 'TCIF',
    title: 'TCIF – NAV cuối ngày',
    description:
      'Port getDataReportNavDaily: Misa cân đối TK + sổ nhật ký chung + tóm tắt Pro.trade T/T-1. D16: mốc sổ nhật ký.',
    legacyRoutes: ['GET /cfo/tcif/report-nav-daily', 'GET /cfo/tcif/export/report-nav-daily'],
    params: [P_DATE],
    exports: ['xlsx', 'pdf'],
    sources: ['MISA'],
  };
  constructor(
    @Inject(MISA_READ_PORT) private readonly misa: MisaReadPort,
    private readonly workingDays: WorkingDays,
    private readonly proTrade: TcifProTradeService,
  ) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const bus = await this.workingDays.recentOnOrBefore(date);
    const prev = (await this.workingDays.lastBefore(bus)) ?? bus;
    const fromJournal = journalFromDateIso(bus.iso);
    const [cdps, journal, proT, proT1] = await Promise.all([
      this.misa.runReport('CanDoiTaiKhoan', { fromDate: bus.iso, toDate: bus.iso }),
      this.misa.runReport('SoNhatKyChung', { fromDate: fromJournal, toDate: bus.iso }),
      this.proTrade.summary(bus.iso),
      this.proTrade.summary(prev.iso),
    ]);
    const nav = computeTcifNavDaily(cdps, journal, proT, proT1);
    const t = nav.tongTSQuanLy;
    const row = (key: string, label: string, value: Decimal) => ({
      key,
      label,
      value: value.toFixed(),
      percent: pct(value, t),
    });
    return result(
      this.definition,
      { date: date.iso, businessDate: bus.iso, journalFrom: fromJournal },
      [
        {
          key: 'nav',
          title: `NAV TCIF ${bus.iso}`,
          columns: [
            col('label', 'Chỉ tiêu'),
            col('value', 'Giá trị', 'decimal', 0),
            col('percent', 'Tỷ trọng', 'decimal', 4),
          ],
          rows: [
            row('tongTSQuanLy', 'Tổng TS quản lý', nav.tongTSQuanLy),
            row('tienKhaDung', 'Tiền khả dụng', nav.tienKhaDung),
            row('tienBanChoVe', 'Tiền bán chờ về', nav.tienBanChoVe),
            row('chungKhoan', 'Chứng khoán', nav.chungKhoan),
            row('taiSanKhac', 'Tài sản khác', nav.taiSanKhac),
            row('phaiThuPhaiTra', 'Phải thu/phải trả', nav.phaiThuPhaiTra),
            row('soDuNo112', 'Dư Nợ 112', nav.soDuNo112),
            row('soDuNo1281', 'Dư Nợ 1281', nav.soDuNo1281),
            row('phaiTraPhiHD', 'Phải trả phí HĐ', nav.phaiTraPhiHD),
            row('phaiThuCoTuc', 'Phải thu cổ tức', nav.phaiThuCoTuc),
            row('phaiTraTienMuaCK', 'Phải trả tiền mua CK', nav.phaiTraTienMuaCK),
          ],
        },
        {
          key: 'coTuc',
          title: 'Chi tiết cổ tức',
          columns: [col('title', 'Khoản'), col('value', 'Giá trị', 'decimal', 0)],
          rows: nav.listCoTuc.map((x) => ({ title: x.title, value: x.value.toFixed() })),
        },
      ],
      { notes: ['D16: journalFromDateIso', 'Pro.trade MG/XL từ Mongo TCGF_DanhMuc nếu có; thiếu thì 0 (D17)'] },
    );
  }
}
