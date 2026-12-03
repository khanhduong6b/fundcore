import { Decimal } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import {
  BRAVO_READ_PORT,
  type BravoReadPort,
  FINSUPPORT_READ_PORT,
  type FinsupportReadPort,
} from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseDate, result } from '../report-kit';
import { P_DATE, P_FROM, P_TO } from '../tcam/common';

const n = (v: unknown): Decimal => {
  if (v === null || v === undefined || v === '') return new Decimal(0);
  const s = String(v).trim();
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : new Decimal(0);
};

/** G9 – NĐT CCQ (Bravo B30FundCertificatesTrading SELECT allowlist). */
@Injectable()
export class TcgfInvestorCcqReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcgf.investor-ccq',
    code: 'G9',
    fund: 'TCGF',
    title: 'TCGF – Giao dịch NĐT CCQ',
    description: 'Port getInvestorccq: SELECT B30FundCertificatesTrading theo CreatedAt.',
    legacyRoutes: ['GET /tcgf/getInvestorccq'],
    params: [{ ...P_FROM, required: true }, P_TO],
    exports: ['xlsx'],
    sources: ['BRAVO'],
  };
  constructor(@Inject(BRAVO_READ_PORT) private readonly bravo: BravoReadPort) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const to = parseDate(params.toDate, 'Đến ngày', ctx.clock.today);
    const from = parseDate(params.fromDate, 'Từ ngày');
    if (from.toDateInt() > to.toDateInt()) throw new ReportParamError('Từ ngày phải trước Đến ngày');
    const fromDateTime = `${from.iso}T00:00:00`;
    const toExclusive = to.addDays(1);
    const toDateTimeExclusive = `${toExclusive.iso}T00:00:00`;
    const rows = await this.bravo.runReport('InvestorCcqTrans', { fromDateTime, toDateTimeExclusive });
    return result(this.definition, { fromDate: from.iso, toDate: to.iso }, [
      {
        key: 'trans',
        title: `NĐT CCQ ${from.iso} → ${to.iso}`,
        columns: [
          col('dateInt', 'Ngày', 'decimal', 0),
          col('transDate', 'TransDate'),
          col('itemCode', 'Mã'),
          col('quantity', 'KL', 'decimal', 0),
          col('amount', 'GT', 'decimal', 0),
          col('customerId', 'KH'),
        ],
        rows: rows.slice(0, 5000).map((r) => ({
          dateInt: String(r.dateInt ?? ''),
          transDate: String(r.TransDate ?? ''),
          itemCode: String(r.ItemCode ?? r.FundCertificateCode ?? ''),
          quantity: String(r.Quantity ?? r.TransQuantity ?? '0'),
          amount: String(r.Amount ?? r.TransAmount ?? '0'),
          customerId: String(r.CustomerId ?? r.InvestorId ?? ''),
        })),
      },
    ]);
  }
}

/** G9 – Pro.trade TCGF (tóm tắt từ XNT E01 × giá). */
@Injectable()
export class TcgfProTradeReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcgf.pro-trade',
    code: 'G9',
    fund: 'TCGF',
    title: 'TCGF – Pro.trade',
    description: 'Port getTcgfProTradeData (rút gọn): XNT E01 × giá đóng.',
    legacyRoutes: ['GET /tcgf/pro-trade', 'GET /cfo/tcgf/pro-trade/daily'],
    params: [P_DATE],
    exports: ['xlsx'],
    sources: ['BRAVO', 'FINSUPPORT'],
  };
  constructor(
    @Inject(BRAVO_READ_PORT) private readonly bravo: BravoReadPort,
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
  ) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const xnt = await this.bravo.runReport('TongHopNhapXuatTonTCGF', { fromDate: date.iso, toDate: date.iso });
    const codes = xnt.map((r) => String(r.ItemCode ?? '')).filter(Boolean);
    const prices = codes.length ? await this.fs.listClosePrices(date.toDateInt(), codes) : [];
    const priceMap = new Map(prices.map((p) => [p.ticker, n(p.close)]));
    let totalCost = new Decimal(0);
    let totalMkt = new Decimal(0);
    const rows = xnt.map((r) => {
      const code = String(r.ItemCode ?? '');
      const qty = n(r.CloseInventory ?? r.ClosingQuantity);
      const cost = n(r.OriginalCloseAmount ?? r.CloseAmount);
      const px = priceMap.get(code) ?? new Decimal(0);
      const mkt = qty.times(px);
      totalCost = totalCost.plus(cost);
      totalMkt = totalMkt.plus(mkt);
      return {
        itemCode: code,
        itemName: String(r.ItemName ?? ''),
        qty: qty.toFixed(),
        cost: cost.toFixed(),
        marketPrice: px.toFixed(),
        marketValue: mkt.toFixed(),
        unrealized: mkt.minus(cost).toFixed(),
      };
    });
    return result(
      this.definition,
      { date: date.iso },
      [
        {
          key: 'lines',
          title: `Pro.trade TCGF ${date.iso}`,
          columns: [
            col('itemCode', 'Mã'),
            col('itemName', 'Tên'),
            col('qty', 'KL', 'decimal', 0),
            col('cost', 'Vốn', 'decimal', 0),
            col('marketPrice', 'Giá', 'decimal', 0),
            col('marketValue', 'GT TT', 'decimal', 0),
            col('unrealized', 'Lãi chưa thực hiện', 'decimal', 0),
          ],
          rows,
        },
        {
          key: 'summary',
          title: 'Tóm tắt',
          columns: [col('key', 'Chỉ tiêu'), col('value', 'Giá trị', 'decimal', 0)],
          rows: [
            { key: 'totalCost', value: totalCost.toFixed() },
            { key: 'totalMarketValue', value: totalMkt.toFixed() },
            { key: 'totalUnrealized', value: totalMkt.minus(totalCost).toFixed() },
          ],
        },
      ],
      { notes: ['Không full buildTcgfProTradeSnapshot (cổ tức/CW/BOND phân loại rút gọn)'] },
    );
  }
}
