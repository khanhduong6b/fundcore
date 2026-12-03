import { Decimal } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import {
  BRAVO_READ_PORT,
  type BravoReadPort,
  FINSUPPORT_READ_PORT,
  type FinsupportReadPort,
} from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import {
  activeXnt,
  REALIZED_ACCOUNT_PAIRS,
  realizedMonthValue,
  SUMMARY_KEYS,
  sellAllSymbols,
  tcgfProTradeSnapshot,
} from '../../domain/tcgf/pro-trade-snapshot';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseDate, result } from '../report-kit';
import { P_DATE } from '../tcam/common';
import { WorkingDays } from '../working-days';

const pad = (x: number) => String(x).padStart(2, '0');

/** Pro.trade TCGF = buildTcgfProTradeSnapshot (danh mục ngày + lãi lỗ đã thực hiện theo tháng) */
@Injectable()
export class TcgfProTradeReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcgf.pro-trade',
    code: 'G9',
    fund: 'TCGF',
    title: 'TCGF – Pro.trade',
    description:
      'Port buildTcgfProTradeSnapshot: Bravo XNT E01 ngày × danh mục tcgf_danh_mucs (giá vốn đầu/cuối, bán trong tháng), cổ tức B30AccDoc, phí MG 0,12% / XL 0,03%, lãi chưa/đã thực hiện, mã bán hết; lãi lỗ đã thực hiện từng tháng (TransactionListing 3 cặp TK − giá vốn bán).',
    legacyRoutes: ['GET /tcgf/pro-trade', 'GET /cfo/tcgf/pro-trade/daily'],
    params: [P_DATE],
    exports: ['xlsx'],
    sources: ['BRAVO', 'FINSUPPORT'],
  };
  constructor(
    @Inject(BRAVO_READ_PORT) private readonly bravo: BravoReadPort,
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
    private readonly wd: WorkingDays,
  ) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const dateInt = date.toDateInt();
    const y = Number(date.iso.slice(0, 4)); // allow-number: năm
    const m = Number(date.iso.slice(5, 7)); // allow-number: tháng
    const monthStartIso = `${y}-${pad(m)}-01`;
    const monthStartInt = y * 10000 + m * 100 + 1; // allow-number: dateInt
    const prevDay = await this.wd.lastBefore(date);
    const [xnt, coTuc] = await Promise.all([
      this.bravo.runReport('TongHopNhapXuatTonTCGFRaw', { fromDate: date.iso, toDate: date.iso }),
      this.bravo.runReport('LaiLoCoTucTCGF', { fromDate: monthStartIso, toDate: date.iso }),
    ]);
    const echo = { date: date.iso };
    if (!activeXnt(xnt).length) {
      return result(this.definition, echo, [], { warnings: ['Không có dữ liệu cho ngày này'] });
    }
    const [danhMucPrev, danhMucSellMonth, danhMucCurrent] = await Promise.all([
      prevDay ? this.fs.listTcgfDanhMuc(prevDay.toDateInt(), prevDay.toDateInt(), false) : Promise.resolve([]),
      this.fs.listTcgfDanhMuc(monthStartInt, dateInt, true),
      this.fs.listTcgfDanhMuc(dateInt, dateInt, false),
    ]);
    const symbols = [
      ...new Set([...activeXnt(xnt).map((d) => String(d.ItemCode ?? '')), ...sellAllSymbols(xnt, danhMucSellMonth)]),
    ].filter(Boolean);
    const [prices, branches] = await Promise.all([
      this.fs.listClosePrices(dateInt, symbols),
      this.fs.listSymbolBranches(symbols),
    ]);
    const snap = tcgfProTradeSnapshot({
      xnt,
      coTuc,
      prices: new Map(prices.map((p) => [p.ticker, new Decimal(p.close)])),
      exchanges: new Map(branches.map((b) => [b.symbol, b.index ?? ''])),
      danhMucPrev,
      danhMucCurrent,
      danhMucSellMonth,
    });

    // lãi lỗ đã thực hiện theo tháng 1..m
    const byMonth: { month: string; date: string; value: string }[] = [];
    for (let mm = 1; mm <= m; mm++) {
      const startIso = `${y}-${pad(mm)}-01`;
      const endIso = mm === m ? date.iso : `${y}-${pad(mm)}-${pad(new Date(Date.UTC(y, mm, 0)).getUTCDate())}`;
      const startInt = y * 10000 + mm * 100 + 1; // allow-number: dateInt
      const endInt = Number(endIso.replace(/-/g, '')); // allow-number: dateInt
      const [sell, ...bravoRows] = await Promise.all([
        this.fs.listTcgfDanhMuc(startInt, endInt, true),
        ...REALIZED_ACCOUNT_PAIRS.map(([debitAccounts, creditAccounts]) =>
          this.bravo.runReport('TransactionListing', {
            fromDate: startIso,
            toDate: endIso,
            debitAccounts,
            creditAccounts,
          }),
        ),
      ]);
      byMonth.push({
        month: String(mm),
        date: endIso,
        value: realizedMonthValue(
          bravoRows as Record<string, unknown>[][],
          sell as Record<string, unknown>[],
        ).toFixed(),
      });
    }
    const missing = symbols.filter((s) => !prices.some((p) => p.ticker === s));
    const numCols: [string, string, number][] = [
      ['openingBalanceVol', 'KL đầu kỳ', 0],
      ['openingBalanceTotalCost', 'Giá vốn đầu kỳ', 0],
      ['openingBalanceAvgCost', 'Giá vốn BQ đầu kỳ', 2],
      ['volIncrease', 'KL mua', 0],
      ['cashOut', 'Tiền mua', 0],
      ['costBuyMG', 'Phí MG mua', 0],
      ['costBuyXL', 'Phí XL mua', 0],
      ['volDecrease', 'KL bán', 0],
      ['cashIn', 'Tiền bán', 0],
      ['costSellMG', 'Phí MG bán', 0],
      ['costSellXL', 'Phí XL bán', 0],
      ['endingVol', 'KL cuối kỳ', 0],
      ['endingTotalCost', 'Giá vốn cuối kỳ', 0],
      ['endingAvgCost', 'Giá vốn BQ cuối kỳ', 2],
      ['mp', 'Giá TT', 0],
      ['unrealizedPnL', 'Lãi chưa TH', 0],
      ['realizedPnL', 'Lãi đã TH', 0],
      ['accumulatedPnL', 'Lãi lũy kế', 0],
      ['closeAmount', 'CloseAmount Bravo', 0],
    ];
    const last = byMonth[byMonth.length - 1]?.value ?? '0';
    return result(
      this.definition,
      { ...echo, dateInt: String(dateInt), prevWorkingDay: prevDay?.iso ?? '' },
      [
        {
          key: 'lines',
          title: `Pro.trade TCGF ${date.iso}`,
          columns: [
            col('ticker', 'Mã'),
            col('listed', 'Sàn'),
            col('stockName', 'Tên'),
            ...numCols.map(([k, t, dp]) => col(k, t, 'decimal', dp)),
            col('notes', 'Ghi chú'),
          ],
          rows: snap.rows.map((r) => ({
            ticker: r.ticker,
            listed: r.listed,
            stockName: r.stockName,
            ...Object.fromEntries(numCols.map(([k]) => [k, (r[k as keyof typeof r] as Decimal).toFixed()])),
            notes: '',
          })),
        },
        {
          key: 'summary',
          title: 'Tổng',
          columns: [col('key', 'Chỉ tiêu'), col('value', 'Giá trị', 'decimal', 0)],
          rows: [
            { key: 'totalItems', value: String(snap.summary.totalItems) },
            ...SUMMARY_KEYS.map((k) => ({ key: k, value: snap.summary[k].toFixed() })),
            { key: 'laiLoDaThucHien', value: last },
          ],
        },
        {
          key: 'laiLoDaThucHienByMonth',
          title: `Lãi lỗ đã thực hiện theo tháng ${y}`,
          columns: [col('month', 'Tháng'), col('date', 'Đến ngày'), col('value', 'Giá trị', 'decimal', 0)],
          rows: byMonth,
        },
      ],
      {
        warnings: missing.length ? [`Thiếu giá đóng cửa: ${missing.join(', ')} (mp = 0)`] : [],
        notes: [
          'Giá/sàn: finsupport gọi ResController.getStockPrice (không có trong bản nguồn) – fundcore dùng tcsc_stock_trading_data.close + tcsc_symbol_branches.index',
          'Email ngoài phạm vi',
        ],
      },
    );
  }
}
