import { BusinessDate, Decimal } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import {
  FINSUPPORT_READ_PORT,
  type FinsupportReadPort,
  MISA_READ_PORT,
  type MisaReadPort,
  type MisaRow,
} from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult, ReportRow } from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import { lastDayOfMonthInt } from '../../domain/tcif/kqhdkd';
import {
  distributionByMonth,
  type EquityBalance,
  luyKeMonths,
  luyKeRow,
  type PerformanceRow,
  performanceMonths,
  performanceRow,
  type YM,
  ymKey,
} from '../../domain/tcif/performance';
import {
  TCIF_PERF_BASELINE_MODEL,
  type TcifPerformanceBaselineDoc,
} from '../../infra/schemas/tcif-performance-baseline.schema';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseIntParam, result } from '../report-kit';
import { WorkingDays } from '../working-days';

const P_YEAR = { key: 'year', label: 'Năm', type: 'text' as const, required: true };
const P_MONTH = { key: 'month', label: 'Tháng', type: 'text' as const, required: true };
const dec = (v: unknown) => new Decimal(v === null || v === undefined || v === '' ? '0' : String(v));
const isoOf = (dateInt: number) => BusinessDate.fromDateInt(dateInt).iso;

const COLUMNS = [
  col('year', 'Năm'),
  col('month', 'Tháng'),
  col('nav', 'NAV', 'decimal', 0),
  col('nav_ccq', 'NAV/CCQ', 'decimal', 2),
  col('vnindexValue', 'VNINDEX', 'decimal', 2),
  col('percentDM', '% Danh mục', 'decimal', 4),
  col('percentVNIndex', '% VNINDEX', 'decimal', 4),
];
const toRow = (r: PerformanceRow): ReportRow => ({
  year: String(r.year),
  month: String(r.month),
  nav: r.nav.toFixed(),
  nav_ccq: r.navCcq ? r.navCcq.toDecimalPlaces(6).toFixed() : '',
  vnindexValue: r.vnindexValue.toFixed(),
  percentDM: r.percentDM ? r.percentDM.toDecimalPlaces(8).toFixed() : '',
  percentVNIndex: r.percentVNIndex ? r.percentVNIndex.toDecimalPlaces(8).toFixed() : '',
});

/** ngày làm việc cuối tháng (= mapBusDateMonths) cho các tháng từ 12/(y-2) đến m/y */
async function lastBusDays(wd: WorkingDays, y: number, m: number): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  let cy = y - 2;
  let cm = 12;
  while (cy < y || (cy === y && cm <= m)) {
    const d = await wd.recentOnOrBefore(BusinessDate.fromDateInt(lastDayOfMonthInt(cy, cm)));
    if (d.toDateInt() >= cy * 10000 + cm * 100 + 1) out.set(`${cy}-${cm}`, d.toDateInt());
    if (cm === 12) {
      cy++;
      cm = 1;
    } else cm++;
  }
  return out;
}

async function vnindexMap(fs: FinsupportReadPort, dates: Iterable<number>): Promise<Map<number, Decimal>> {
  const list = [...dates];
  if (!list.length) return new Map();
  const pts = await fs.listIndex('VNINDEX', Math.min(...list), Math.max(...list));
  return new Map(pts.map((p) => [p.dateInt, dec(p.value)]));
}

function equityFrom(rows: readonly MisaRow[]): EquityBalance | null {
  const f = (a: string) => rows.find((r) => String(r.AccountNumber ?? '') === a);
  const a411 = f('411');
  const a421 = f('421');
  if (!a411 || !a421) return null;
  return {
    c411: dec(a411.ClosingCreditAmount),
    c421: dec(a421.ClosingCreditAmount),
    d421: dec(a421.ClosingDebitAmount),
  };
}

/** F5 – Hiệu quả đầu tư TCIF theo tháng = getDataReportPerformenceTCIF */
@Injectable()
export class TcifPerformanceReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcif.performance',
    code: 'F5',
    fund: 'TCIF',
    title: 'TCIF – Hiệu quả đầu tư so với VNINDEX',
    description:
      'Port getDataReportPerformenceTCIF: NAV = 411C + 421C − 421D (Misa cân đối ngày cuối tháng) + phân phối 42141; NAV 2022–2023 lấy từ cấu hình tcif_performance_baselines; NAV/CCQ = NAV/5.000.000; so với 12/2022.',
    legacyRoutes: ['GET /tcif/report/performence'],
    params: [P_YEAR, P_MONTH],
    exports: ['xlsx'],
    sources: ['MISA', 'FINSUPPORT'],
  };
  constructor(
    @Inject(MISA_READ_PORT) private readonly misa: MisaReadPort,
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
    @InjectModel(TCIF_PERF_BASELINE_MODEL) private readonly baselines: Model<TcifPerformanceBaselineDoc>,
    private readonly wd: WorkingDays,
  ) {}

  async run(params: ReportParams, _ctx: ReportContext): Promise<ReportResult> {
    const y = parseIntParam(params.year, 0, 2022, 2100);
    const m = parseIntParam(params.month, 0, 1, 12);
    if (!y || !m) throw new ReportParamError('Thiếu năm/tháng hợp lệ');
    const months = performanceMonths(y, m);
    const conf = await this.baselines.find({ kind: { $in: ['navFixed', 'vnindexBase'] } }).lean();
    const navFixed = new Map(conf.filter((c) => c.kind === 'navFixed' && c.nav).map((c) => [ymKey(c), dec(c.nav)]));
    const warnings: string[] = [];
    const navBase = navFixed.get('2022-12');
    if (!navBase) throw new ReportParamError('Chưa seed tcif_performance_baselines (migration 00009)');
    const busDays = await lastBusDays(this.wd, y, m);
    const [vn, journal] = await Promise.all([
      vnindexMap(this.fs, busDays.values()),
      this.misa.runReport('SoNhatKyChung', { fromDate: `${y - 1}-01-01`, toDate: isoOf(lastDayOfMonthInt(y, m)) }),
    ]);
    const vnBase = vn.get(20221231) ?? dec(conf.find((c) => c.kind === 'vnindexBase')?.vnindexValue ?? '0');
    const distribution = distributionByMonth(journal);
    const rows: ReportRow[] = [];
    for (const x of months) {
      const key = ymKey(x);
      let equity: EquityBalance | null = null;
      if (!navFixed.has(key)) {
        const iso = isoOf(lastDayOfMonthInt(x.year, x.month));
        equity = equityFrom(await this.misa.runReport('CanDoiTaiKhoan', { fromDate: iso, toDate: iso }));
        if (!equity) warnings.push(`${key}: thiếu dư TK 411/421 (finsupport lỗi 500) – NAV coi 0`);
      }
      const bd = busDays.get(key);
      const r = performanceRow(
        x,
        navFixed,
        equity,
        distribution,
        (bd && vn.get(bd)) || new Decimal(0),
        vnBase,
        navBase,
      );
      rows.push(toRow(r));
    }
    return result(
      this.definition,
      { year: String(y), month: String(m) },
      [{ key: 'performance', title: `Hiệu quả TCIF đến ${m}/${y}`, columns: COLUMNS, rows }],
      { warnings, notes: ['NAV lịch sử 2022–2023 đọc từ collection cấu hình fundcore tcif_performance_baselines'] },
    );
  }
}

/** F5 – Hiệu quả lũy kế = getDataReportPerformanceLuyKe */
@Injectable()
export class TcifPerformanceLuyKeReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcif.performance-luyke',
    code: 'F5',
    fund: 'TCIF',
    title: 'TCIF – Hiệu quả lũy kế từ 12/2022',
    description:
      'Port getDataReportPerformanceLuyKe: lịch sử 12/2022–12/2023 từ tcif_performance_baselines; từ 01/2025 NAV = 411C + 421C − 421D (tcam_tcif_account_balances), NAV/CCQ = NAV/(4111C/10000).',
    legacyRoutes: ['GET /tcif/report/performence-luyke'],
    params: [P_YEAR, P_MONTH],
    exports: ['xlsx'],
    sources: ['FINSUPPORT'],
  };
  constructor(
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
    @InjectModel(TCIF_PERF_BASELINE_MODEL) private readonly baselines: Model<TcifPerformanceBaselineDoc>,
    private readonly wd: WorkingDays,
  ) {}

  async run(params: ReportParams, _ctx: ReportContext): Promise<ReportResult> {
    const y = parseIntParam(params.year, 0, 2022, 2100);
    const m = parseIntParam(params.month, 0, 1, 12);
    if (!y || !m) throw new ReportParamError('Thiếu năm/tháng hợp lệ');
    const hist = (await this.baselines.find({ kind: 'luykeHistory' }).lean()).sort(
      (a, b) => a.year - b.year || a.month - b.month,
    );
    const start = hist[0];
    if (!start?.nav) throw new ReportParamError('Chưa seed tcif_performance_baselines (migration 00009)');
    const navStart = dec(start.nav);
    const vnStart = dec(start.vnindexValue);
    const rows: ReportRow[] = hist.map((h) => ({
      year: String(h.year),
      month: String(h.month),
      nav: dec(h.nav).toFixed(),
      nav_ccq: '',
      vnindexValue: dec(h.vnindexValue).toFixed(),
      percentDM: dec(h.percentDM).toFixed(),
      percentVNIndex: dec(h.percentVNIndex).toFixed(),
    }));
    const [balances, busDays] = await Promise.all([
      this.fs.listTcifAccountBalances([y - 2, y - 1, y], ['411', '421', '4111']),
      lastBusDays(this.wd, y, m),
    ]);
    const vn = await vnindexMap(this.fs, busDays.values());
    const warnings: string[] = [];
    for (const x of luyKeMonths(y, m) as YM[]) {
      const dt = lastDayOfMonthInt(x.year, x.month);
      const f = (a: string) => balances.find((b) => b.accountNumber === a && b.dateInt === dt);
      const b411 = f('411');
      const b421 = f('421');
      const b4111 = f('4111');
      const equity =
        b411 && b421
          ? { c411: dec(b411.closingCredit), c421: dec(b421.closingCredit), d421: dec(b421.closingDebit) }
          : null;
      if (!equity) warnings.push(`${ymKey(x)}: thiếu dư TK 411/421 ngày ${dt} (finsupport lỗi 500)`);
      const bd = busDays.get(ymKey(x));
      rows.push(
        toRow(
          luyKeRow(
            x,
            equity,
            b4111 ? dec(b4111.closingCredit) : null,
            (bd && vn.get(bd)) || new Decimal(0),
            vnStart,
            navStart,
          ),
        ),
      );
    }
    return result(
      this.definition,
      { year: String(y), month: String(m) },
      [{ key: 'luyke', title: `Hiệu quả lũy kế đến ${m}/${y}`, columns: COLUMNS, rows }],
      { warnings },
    );
  }
}
