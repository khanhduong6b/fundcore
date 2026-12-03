import { BusinessDate, Decimal } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import {
  BRAVO_READ_PORT,
  type BravoReadPort,
  FINSUPPORT_READ_PORT,
  type FinsupportReadPort,
  MISA_READ_PORT,
  type MisaReadPort,
} from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import { buildPortfolioByMonth, misaRealizedPl } from '../../domain/shared/portfolio-by-month';
import { REALIZED_ACCOUNT_PAIRS, sumRealizedMonth } from '../../domain/tcam/pro-trade';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseIntParam, result } from '../report-kit';
import { WorkingDays } from '../working-days';

const P_MONTH = { key: 'month', label: 'Tháng (1–12)', type: 'text' as const, required: true };
const P_YEAR = { key: 'year', label: 'Năm', type: 'text' as const, required: true };

async function resolveMonthEnd(
  year: number,
  month: number,
  today: BusinessDate,
  wd: WorkingDays,
): Promise<BusinessDate> {
  const nextStart = BusinessDate.parse(
    `${month === 12 ? year + 1 : year}-${String(month === 12 ? 1 : month + 1).padStart(2, '0')}-01`,
  );
  const recent = await wd.recentOnOrBefore(nextStart);
  const lastBefore = await wd.lastBefore(nextStart);
  let dateEnd = recent;
  if (recent.equals(nextStart) && lastBefore) dateEnd = lastBefore;
  if (today.compare(recent) <= 0) dateEnd = today.addDays(-1);
  return dateEnd;
}

function portfolioTable(title: string, built: ReturnType<typeof buildPortfolioByMonth>) {
  return {
    key: 'portfolio',
    title,
    columns: [
      col('itemCode', 'Mã'),
      col('itemName', 'Tên'),
      col('branch', 'Ngành'),
      col('index', 'Sàn'),
      col('closeInventory', 'Tồn KL', 'decimal', 0),
      col('unitCost', 'Giá vốn BQ', 'decimal', 0),
      col('totalCost', 'Tổng vốn', 'decimal', 0),
      col('marketPrice', 'Giá TT', 'decimal', 0),
      col('marketValue', 'GT TT', 'decimal', 0),
      col('profitLoss', 'Lãi/lỗ', 'decimal', 0),
    ],
    rows: built.rows.map((r) => ({
      itemCode: r.itemCode,
      itemName: r.itemName,
      branch: r.branch,
      index: r.index,
      closeInventory: r.closeInventory.toFixed(),
      unitCost: r.unitCost.toFixed(),
      totalCost: r.totalCost.toFixed(),
      marketPrice: r.marketPrice.toFixed(),
      marketValue: r.marketValue.toFixed(),
      profitLoss: r.profitLoss.toFixed(),
    })),
  };
}

function summaryTable(built: ReturnType<typeof buildPortfolioByMonth>) {
  return {
    key: 'summary',
    title: 'Tổng hợp',
    columns: [col('key', 'Chỉ tiêu'), col('value', 'Giá trị', 'decimal', 0)],
    rows: [
      { key: 'totalItems', value: String(built.summary.totalItems) },
      { key: 'totalClosingBalance', value: built.summary.totalClosingBalance.toFixed() },
      { key: 'totalCost', value: built.summary.totalCost.toFixed() },
      { key: 'totalMarketValue', value: built.summary.totalMarketValue.toFixed() },
      { key: 'totalProfitLoss', value: built.summary.totalProfitLoss.toFixed() },
    ],
  };
}

function extrasTable(rows: { key: string; label: string; value: string }[]) {
  return {
    key: 'extras',
    title: 'Lãi lỗ đã thực hiện / VN-Index',
    columns: [col('key', 'Mã'), col('label', 'Chỉ tiêu'), col('value', 'Giá trị', 'decimal', 2)],
    rows,
  };
}

/** Q24 – portfolioByMonth TCAM (Bravo XNT + giá/ngành Mongo). Email ngoài phạm vi. */
@Injectable()
export class TcamPortfolioByMonthReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.portfolio-by-month',
    code: 'Q24',
    fund: 'TCAM-QLDM',
    title: 'TCAM – Danh mục theo tháng',
    description: 'Port getTcamPortfolioDataByMonth: TongHopNhapXuatTon + giá đóng + symbolBranch.',
    legacyRoutes: ['GET /tcam/portfolioByMonth'],
    params: [P_MONTH, P_YEAR],
    exports: ['xlsx'],
    sources: ['BRAVO', 'FINSUPPORT'],
  };
  constructor(
    @Inject(BRAVO_READ_PORT) private readonly bravo: BravoReadPort,
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
    private readonly wd: WorkingDays,
  ) {}

  /** Danh mục TCAM cuối tháng (giá CCQ theo finsupport main: TCGF = UnitNAV, TCIF = giá vốn BQ) – dùng cả cho C4 */
  async compute(year: number, month: number, today: BusinessDate) {
    const dateEnd = await resolveMonthEnd(year, month, today, this.wd);
    const start = BusinessDate.parse(`${year}-${String(month).padStart(2, '0')}-01`);
    const inventory = await this.bravo.runReport('TongHopNhapXuatTon', {
      fromDate: start.iso,
      toDate: dateEnd.iso,
    });
    const codes = inventory.map((r) => String(r.ItemCode ?? '')).filter(Boolean);
    const [prices, branches, tcgfNav] = await Promise.all([
      codes.length ? this.fs.listClosePricesOnOrBefore(dateEnd.toDateInt(), codes) : { dateInt: null, rows: [] },
      codes.length ? this.fs.listSymbolBranches(codes) : [],
      codes.includes('TCGF') ? this.fs.findTcgfUnitNav(dateEnd.toDateInt()) : Promise.resolve(null),
    ]);
    const built = buildPortfolioByMonth(inventory, prices.rows, branches, {
      codeKey: 'ItemCode',
      tcamEquity: { tcgfUnitNav: tcgfNav ? new Decimal(tcgfNav) : null, tcgfFallback: 'avgCost' },
    });
    return { dateEnd, built };
  }

  /**
   * = getTcamPortfolioData (danh mục TCAM theo ngày): XNT Bravo từ ngày đến ngày, giá getStockPrice (≤ ngày),
   * TCGF = UnitNAV ≤ ngày (thiếu → giá đóng cửa), TCIF = giá vốn BQ; bỏ dòng tồn ≤ 0. Dùng cho donut C4.
   */
  async computeDaily(date: BusinessDate) {
    const inventory = await this.bravo.runReport('TongHopNhapXuatTon', { fromDate: date.iso, toDate: date.iso });
    const codes = inventory.map((r) => String(r.ItemCode ?? '')).filter(Boolean);
    const [prices, branches, tcgfNav] = await Promise.all([
      codes.length ? this.fs.listClosePricesOnOrBefore(date.toDateInt(), codes) : { dateInt: null, rows: [] },
      codes.length ? this.fs.listSymbolBranches(codes) : [],
      this.fs.findTcgfUnitNav(date.toDateInt()),
    ]);
    return buildPortfolioByMonth(inventory, prices.rows, branches, {
      codeKey: 'ItemCode',
      tcamEquity: { tcgfUnitNav: tcgfNav ? new Decimal(tcgfNav) : null, tcgfFallback: 'close', dropZero: true },
    });
  }

  /** VN-Index đóng cửa gần nhất ≤ ngày cuối kỳ (vnindexClose của getTcamPortfolioDataByMonth) */
  async vnindexClose(dateEnd: BusinessDate): Promise<Decimal | null> {
    const v = await this.fs.findIndexOnOrBefore('VNINDEX', dateEnd.toDateInt());
    return v ? new Decimal(v.value) : null;
  }

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const month = parseIntParam(params.month, 0, 1, 12);
    const year = parseIntParam(params.year, 0, 2000, 2100);
    if (!month || !year) throw new ReportParamError('Thiếu tháng/năm hợp lệ');
    const { dateEnd, built } = await this.compute(year, month, ctx.clock.today);
    // laiLoDaThucHien (từ đầu năm `year`) / laiLoDaThucHienMonth (từ đầu tháng của dateEnd) = reportLaiLoDaThucHien_TCAM
    const listings = (fromDate: string) =>
      Promise.all(
        REALIZED_ACCOUNT_PAIRS.map((p) =>
          this.bravo.runReport('TransactionListing', {
            fromDate,
            toDate: dateEnd.iso,
            debitAccounts: p.debit,
            creditAccounts: p.credit,
          }),
        ),
      );
    const [ytd, mtd, vnindex] = await Promise.all([
      listings(`${year}-01-01`),
      listings(`${dateEnd.iso.slice(0, 7)}-01`),
      this.fs.findIndexOnOrBefore('VNINDEX', dateEnd.toDateInt()),
    ]);
    const extras = extrasTable([
      { key: 'laiLoDaThucHien', label: 'Lãi lỗ đã thực hiện lũy kế năm', value: sumRealizedMonth(ytd).toFixed() },
      { key: 'laiLoDaThucHienMonth', label: 'Lãi lỗ đã thực hiện trong tháng', value: sumRealizedMonth(mtd).toFixed() },
      { key: 'vnindexClose', label: 'VN-Index đóng cửa', value: vnindex ? vnindex.value : '' },
    ]);
    return result(
      this.definition,
      { month: String(month), year: String(year), dateEnd: dateEnd.iso },
      [portfolioTable(`Danh mục TCAM ${month}/${year} (đến ${dateEnd.iso})`, built), summaryTable(built), extras],
      {
        notes: [
          'Lãi lỗ đã thực hiện = TransactionListing 138811/5152 + 1311/5151 − 6351/12111 (6353/3311 bị finsupport bỏ)',
          'sendPortfolioEmail: ngoài phạm vi',
        ],
        warnings: vnindex ? [] : ['Không có VN-Index đến ngày cuối kỳ'],
      },
    );
  }
}

/** F8 – portfolioByMonth TCIF (Misa TongHopKho). */
@Injectable()
export class TcifPortfolioByMonthReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcif.portfolio-by-month',
    code: 'F8',
    fund: 'TCIF',
    title: 'TCIF – Danh mục theo tháng',
    description: 'Port getTcifPortfolioDataByMonth: Misa TongHopKho + giá/ngành + lãi lỗ đã thực hiện (SoNhatKyChung).',
    legacyRoutes: ['GET /tcif/portfolioByMonth'],
    params: [P_MONTH, P_YEAR],
    exports: ['xlsx'],
    sources: ['MISA', 'FINSUPPORT'],
  };
  constructor(
    @Inject(MISA_READ_PORT) private readonly misa: MisaReadPort,
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
    private readonly wd: WorkingDays,
  ) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const month = parseIntParam(params.month, 0, 1, 12);
    const year = parseIntParam(params.year, 0, 2000, 2100);
    if (!month || !year) throw new ReportParamError('Thiếu tháng/năm hợp lệ');
    const dateEnd = await resolveMonthEnd(year, month, ctx.clock.today, this.wd);
    const start = BusinessDate.parse(`${year}-${String(month).padStart(2, '0')}-01`);
    const inventory = await this.misa.runReport('TongHopKho', { fromDate: start.iso, toDate: dateEnd.iso });
    const codes = inventory.map((r) => String(r.InventoryItemCode ?? '')).filter(Boolean);
    const [prices, branches] = await Promise.all([
      codes.length ? this.fs.listClosePrices(dateEnd.toDateInt(), codes) : [],
      codes.length ? this.fs.listSymbolBranches(codes) : [],
    ]);
    const built = buildPortfolioByMonth(inventory, prices, branches, {
      codeKey: 'InventoryItemCode',
      amountKey: 'ClosingAmount',
    });
    // laiLoDaThucHien(Month): SoNhatKyChung [đầu tháng|đầu năm, ngày cuối tháng dương lịch]
    const lastDay = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
    const [nkcMonth, nkcYear] = await Promise.all([
      this.misa.runReport('SoNhatKyChung', { fromDate: start.iso, toDate: lastDay }),
      this.misa.runReport('SoNhatKyChung', { fromDate: `${year}-01-01`, toDate: lastDay }),
    ]);
    const extras = extrasTable([
      { key: 'laiLoDaThucHien', label: 'Lãi lỗ đã thực hiện lũy kế năm', value: misaRealizedPl(nkcYear).toFixed() },
      {
        key: 'laiLoDaThucHienMonth',
        label: 'Lãi lỗ đã thực hiện trong tháng',
        value: misaRealizedPl(nkcMonth).toFixed(),
      },
    ]);
    return result(
      this.definition,
      { month: String(month), year: String(year), dateEnd: dateEnd.iso },
      [portfolioTable(`Danh mục TCIF ${month}/${year}`, built), summaryTable(built), extras],
      {
        notes: [
          'Lãi lỗ đã thực hiện = NKC 5114/9111 − 9111/63214 + 5111/9111 (công thức mới finsupport)',
          'email ngoài phạm vi',
        ],
      },
    );
  }
}

/** G9 – portfolioByMonth TCGF (Bravo E01 XNT + giá). */
@Injectable()
export class TcgfPortfolioByMonthReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcgf.portfolio-by-month',
    code: 'G9',
    fund: 'TCGF',
    title: 'TCGF – Danh mục theo tháng',
    description: 'Port getTcgfPortfolioDataByMonth (rút gọn XNT): Bravo TongHopNhapXuatTonTCGF + giá.',
    legacyRoutes: ['GET /tcgf/portfolioByMonth'],
    params: [P_MONTH, P_YEAR],
    exports: ['xlsx'],
    sources: ['BRAVO', 'FINSUPPORT'],
  };
  constructor(
    @Inject(BRAVO_READ_PORT) private readonly bravo: BravoReadPort,
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
    private readonly wd: WorkingDays,
  ) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const month = parseIntParam(params.month, 0, 1, 12);
    const year = parseIntParam(params.year, 0, 2000, 2100);
    if (!month || !year) throw new ReportParamError('Thiếu tháng/năm hợp lệ');
    const dateEnd = await resolveMonthEnd(year, month, ctx.clock.today, this.wd);
    const inventory = await this.bravo.runReport('TongHopNhapXuatTonTCGF', {
      fromDate: dateEnd.iso,
      toDate: dateEnd.iso,
    });
    const codes = inventory.map((r) => String(r.ItemCode ?? '')).filter(Boolean);
    const [prices, branches] = await Promise.all([
      codes.length ? this.fs.listClosePrices(dateEnd.toDateInt(), codes) : [],
      codes.length ? this.fs.listSymbolBranches(codes) : [],
    ]);
    const built = buildPortfolioByMonth(inventory, prices, branches, { codeKey: 'ItemCode' });
    return result(
      this.definition,
      { month: String(month), year: String(year), dateEnd: dateEnd.iso },
      [portfolioTable(`Danh mục TCGF ${month}/${year}`, built), summaryTable(built)],
      {
        notes: [
          'finsupport dùng buildTcgfProTradeSnapshot đầy đủ; bản này xấp xỉ từ XNT cuối kỳ',
          'email ngoài phạm vi',
        ],
      },
    );
  }
}
