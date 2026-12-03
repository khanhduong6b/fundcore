import { Decimal } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import {
  BRAVO_READ_PORT,
  type BravoReadPort,
  FINSUPPORT_READ_PORT,
  type FinsupportReadPort,
  FLEX_REPORT_PORT,
  type FlexReportPort,
} from '../../../integration';
import { APP_CONFIG, type AppConfig } from '../../../platform';
import { inScope } from '../../domain/customer-scope';
import {
  type ReportDefinition,
  ReportParamError,
  type ReportParams,
  type ReportResult,
} from '../../domain/report-model';
import { computeTradeSummary, rci1020Pipeline, rod0040Pipeline, type TradeRow } from '../../domain/tcam/trade-summary';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, optionalText, parseDate, result } from '../report-kit';
import { P_FROM, P_TO } from './common';

const list = (s: string): string[] =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
const dec = (v: unknown): string => {
  const s = String(v ?? '').trim();
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s).toFixed() : '0';
};

/** Q16 – Tổng hợp giao dịch mua/bán (getTradeSummary): Bravo + Flex (ROD0040/RCI1020) cho TK giao dịch ở Flex */
@Injectable()
export class TcamTradeSummaryReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.trade-summary',
    code: 'Q16',
    fund: 'TCAM-QLDM',
    title: 'Tổng hợp giao dịch mua/bán',
    description:
      'Port getTradeSummary: Bravo usp_Vcd_TongHopNhapXuatTonCK + bảng cân đối TK ngoài bảng (phí môi giới, thuế TNCN) + phí phân bổ từ bảng kê chứng từ; TK FLEX_TRADE_CUSTODY_ACCOUNT lấy sổ lệnh Flex ROD0040 và thuế cổ tức RCI1020.',
    legacyRoutes: ['GET /tcam/tradeSummary', 'GET /tcam/customer/tradeSummary'],
    params: [
      { ...P_FROM, required: true },
      P_TO,
      { key: 'custodycd', label: 'Số TK lưu ký (trống = tất cả)', type: 'text' },
    ],
    exports: ['xlsx', 'pdf'],
    sources: ['BRAVO', 'FINSUPPORT', 'FLEX'],
  };
  constructor(
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
    @Inject(BRAVO_READ_PORT) private readonly bravo: BravoReadPort,
    @Inject(FLEX_REPORT_PORT) private readonly flex: FlexReportPort,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const to = parseDate(params.toDate, 'Đến ngày', ctx.clock.today);
    const from = parseDate(params.fromDate, 'Từ ngày');
    if (from.toDateInt() > to.toDateInt()) throw new ReportParamError('Từ ngày phải trước Đến ngày');
    const custodycd = optionalText(params, 'custodycd') ?? '';
    const scope = await ctx.scope();
    if (!custodycd && scope.kind !== 'all')
      return result(this.definition, { custodycd }, [], {
        warnings: ['Chỉ quản trị xem được tổng hợp tất cả khách hàng'],
      });
    if (custodycd && !inScope(scope, custodycd))
      return result(this.definition, { custodycd }, [], { warnings: ['Không có quyền xem khách hàng này'] });
    const tradeAcc = this.cfg.FLEX_TRADE_CUSTODY_ACCOUNT.trim();
    let customerId = '';
    if (custodycd && custodycd !== tradeAcc) {
      const c = (await this.fs.listCustomers()).find((x) => x.depositAccountCode === custodycd);
      if (!c) throw new ReportParamError(`Không tìm thấy khách hàng: ${custodycd}`);
      customerId = c.customerId ?? '';
    }
    const mode = !custodycd ? 'all' : custodycd === tradeAcc ? 'flex' : 'bravo';
    const warnings: string[] = [];
    const [inventory, offBalance, voucherDays] = await Promise.all([
      this.bravo.runReport('TongHopNhapXuatTonCK', { fromDate: from.iso, toDate: to.iso, customerId }),
      this.bravo.runReport('CanDoiTaiKhoanNgoaiBang', { fromDate: from.iso, toDate: to.iso, customerId }),
      this.fs.listBravoVoucherDays(from.toDateInt(), to.toDateInt(), customerId || undefined),
    ]);
    let flexTrades: TradeRow[] = [];
    let flexDividendTax: Decimal | null = null;
    if (mode !== 'bravo') {
      if (!tradeAcc) warnings.push('Chưa cấu hình FLEX_TRADE_CUSTODY_ACCOUNT: bỏ qua giao dịch từ Flex');
      else {
        const [y, m, d] = to.iso.split('-');
        const dateStr = `${d}/${m}/${y}`;
        const [trades, rci] = await Promise.all([
          this.flex.aggregate('ROD0040', dateStr, rod0040Pipeline(tradeAcc, from.iso, to.iso)),
          this.flex.aggregate('RCI1020', dateStr, rci1020Pipeline(tradeAcc, from.toDateInt(), to.toDateInt())),
        ]);
        flexTrades = trades;
        flexDividendTax = new Decimal(dec(rci[0]?.taxTNCNCoTuc));
      }
    }
    const s = computeTradeSummary({
      mode,
      inventory,
      offBalance,
      voucherDays,
      flexTrades,
      flexDividendTax,
      noAllocationFee: list(this.cfg.FLEX_CUSTODY_ACCOUNTS).includes(custodycd),
    });
    const line = (side: 'Mua' | 'Bán', r: TradeRow) => ({
      side,
      itemCode: String(r.ItemCode ?? ''),
      itemName: String(r.ItemName ?? ''),
      quantity: dec(side === 'Mua' ? r.ReceiptQuantity : r.DeliveryQuantity),
      amount: dec(side === 'Mua' ? r.ReceiptAmount : r.Amount2),
    });
    const rows = [...s.buy.data.map((r) => line('Mua', r)), ...s.sell.data.map((r) => line('Bán', r))];
    const summary = [
      ['buyTotalAmount', 'Tổng giá trị mua', s.buy.totalAmount],
      ['buyTotalQuantity', 'Tổng KL mua', s.buy.totalQuantity],
      ['buyAllocationFee', 'Phí phân bổ mua', s.buy.allocationFee],
      ['feeBrokerBuy', 'Phí môi giới mua', s.buy.brokerFee],
      ['sellTotalAmount', 'Tổng giá trị bán', s.sell.totalAmount],
      ['sellTotalQuantity', 'Tổng KL bán', s.sell.totalQuantity],
      ['sellAllocationFee', 'Phí phân bổ bán', s.sell.allocationFee],
      ['feeBrokerSell', 'Phí môi giới bán', s.sell.brokerFee],
      ['taxTNCNSell', 'Thuế TNCN bán', s.sell.taxTNCNSell],
      ['taxTNCNCoTuc', 'Thuế TNCN cổ tức', s.sell.taxTNCNCoTuc],
    ] as const;
    return result(
      this.definition,
      { fromDate: from.iso, toDate: to.iso, custodycd },
      [
        {
          key: 'summary',
          title: 'Tổng hợp',
          columns: [col('label', 'Chỉ tiêu'), col('value', 'Giá trị', 'decimal', 0)],
          rows: summary.map(([key, label, v]) => ({ key, label, value: v.toFixed() })),
        },
        {
          key: 'trades',
          title: 'Chi tiết theo mã',
          columns: [
            col('side', 'Loại'),
            col('itemCode', 'Mã CK'),
            col('itemName', 'Tên CK'),
            col('quantity', 'Khối lượng', 'decimal', 0),
            col('amount', 'Giá trị', 'decimal', 0),
          ],
          rows,
        },
      ],
      { warnings, notes: [`Nguồn: ${mode === 'flex' ? 'Flex' : mode === 'all' ? 'Bravo + Flex' : 'Bravo'}`] },
    );
  }
}
