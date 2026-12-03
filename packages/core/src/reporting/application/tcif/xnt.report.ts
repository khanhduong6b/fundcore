import { Inject, Injectable } from '@nestjs/common';
import { FINSUPPORT_READ_PORT, type FinsupportReadPort, MISA_READ_PORT, type MisaReadPort } from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseDate, result } from '../report-kit';
import { P_DATE } from '../tcam/common';
import { TcifProTradeService } from './pro-trade.service';

/** F8a – Tổng hợp XNT TCIF (Misa TongHopKho + giá đóng nếu có). Email ngoài phạm vi. */
@Injectable()
export class TcifXntReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcif.xnt',
    code: 'F8',
    fund: 'TCIF',
    title: 'TCIF – Tổng hợp xuất nhập tồn',
    description: 'Port getTcifPortfolioData: Misa Proc_INR_GetINInventoryBalanceSummary + giá đóng cửa Mongo.',
    legacyRoutes: ['GET /tcif/tonghopxuatnhapton'],
    params: [P_DATE],
    exports: ['xlsx'],
    sources: ['MISA', 'FINSUPPORT'],
  };
  constructor(
    @Inject(MISA_READ_PORT) private readonly misa: MisaReadPort,
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
  ) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const rows = await this.misa.runReport('TongHopKho', { fromDate: date.iso, toDate: date.iso });
    const symbols = rows.map((r) => String(r.InventoryItemCode ?? '')).filter(Boolean);
    const prices = symbols.length ? await this.fs.listClosePrices(date.toDateInt(), symbols) : [];
    const priceMap = new Map(prices.map((p) => [p.ticker, p.close]));
    return result(
      this.definition,
      { date: date.iso },
      [
        {
          key: 'xnt',
          title: `XNT TCIF ${date.iso}`,
          columns: [
            col('itemCode', 'Mã'),
            col('itemName', 'Tên'),
            col('closingQty', 'Tồn KL', 'decimal', 0),
            col('closingAmount', 'Tồn GT', 'decimal', 0),
            col('marketPrice', 'Giá TT', 'decimal', 0),
          ],
          rows: rows.map((r) => {
            const code = String(r.InventoryItemCode ?? '');
            return {
              itemCode: code,
              itemName: String(r.InventoryItemName ?? r.InventoryItemCode ?? ''),
              closingQty: String(r.ClosingQuantity ?? r.CloseInventory ?? '0'),
              closingAmount: String(r.ClosingAmount ?? r.CloseAmount ?? '0'),
              marketPrice: priceMap.get(code) ?? '0',
            };
          }),
        },
      ],
      { notes: ['sendPortfolioEmail: ngoài phạm vi; portfolioByMonth: tcif.portfolio-by-month'] },
    );
  }
}

/** F8b – Pro.trade TCIF (tóm tắt từ Misa TongHopKho) */
@Injectable()
export class TcifProTradeReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcif.pro-trade',
    code: 'F8',
    fund: 'TCIF',
    title: 'TCIF – Pro.trade',
    description: 'Port getTcifProTradeData (rút gọn): tóm tắt từ Misa TongHopKho. D17: thiếu MG/XL danh mục.',
    legacyRoutes: ['GET /tcif/pro-trade'],
    params: [P_DATE],
    exports: ['xlsx'],
    sources: ['MISA'],
  };
  constructor(private readonly proTrade: TcifProTradeService) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const s = await this.proTrade.summary(date.iso);
    return result(
      this.definition,
      { date: date.iso },
      [
        {
          key: 'summary',
          title: `Pro.trade TCIF ${date.iso}`,
          columns: [col('key', 'Chỉ tiêu'), col('value', 'Giá trị', 'decimal', 0)],
          rows: [
            { key: 'totalCashOut', value: s.totalCashOut.toFixed() },
            { key: 'totalCashIn', value: s.totalCashIn.toFixed() },
            { key: 'totalEndingCost', value: s.totalEndingCost.toFixed() },
            { key: 'totalUnrealizedPnL', value: s.totalUnrealizedPnL.toFixed() },
            { key: 'totalCostBuyMG', value: s.totalCostBuyMG.toFixed() },
            { key: 'totalCostBuyXL', value: s.totalCostBuyXL.toFixed() },
          ],
        },
      ],
      { notes: ['D17: MG/XL = 0 khi chưa port TCGF_DanhMuc'] },
    );
  }
}
