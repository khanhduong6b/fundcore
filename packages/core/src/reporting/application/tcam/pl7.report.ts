import { Decimal } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import {
  BRAVO_READ_PORT,
  type BravoReadPort,
  FINSUPPORT_READ_PORT,
  type FinsupportReadPort,
} from '../../../integration';
import { ALL_CUSTOMERS } from '../../domain/customer-scope';
import { legacyLocalDateInt } from '../../domain/legacy-date';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import { listCustomersAt } from '../../domain/tcam/customer-list';
import { computeTradeSummary } from '../../domain/tcam/trade-summary';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseDate, result } from '../report-kit';
import { WorkingDays } from '../working-days';
import { P_DATE } from './common';

const D = (v: string | null | undefined) => new Decimal(v ?? '0');
const titleCase = (s: string) =>
  s
    .toLowerCase()
    .split(' ')
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(' ');
const PLACE: Record<string, string> = {
  PS2: 'Ngân hàng BIDV – CN Nam Kỳ Khởi Nghĩa Tp.HCM',
  PS3: 'Công ty CP Chứng khoán Thành Công',
};

/**
 * Q17a – PL7 báo cáo NĐT ủy thác (getReportPL7).
 * D15: ngày LV = getPrevBusDate(date, 2)[1] (giống D14).
 * DETAIL (getDetailCustomer) và lọc Flex trade: rút gọn – trade summary nhánh Bravo (hasFlexData=false).
 */
@Injectable()
export class TcamPl7Report implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.pl7',
    code: 'Q17',
    fund: 'TCAM-QLDM',
    title: 'PL7 – Báo cáo nhà đầu tư ủy thác',
    description:
      'Port getReportPL7: KH (loại CN-10001), NAV−phải trả, AUM (newNav + NB101/102/201), danh mục CP NY/CY/UPCOM, phí NB607 (cashflow v2), HĐĐT Bravo, tổng hợp GD Bravo trong tháng.',
    legacyRoutes: ['GET /tcam/getReportPL7'],
    params: [P_DATE, { key: 'productType', label: 'Loại SP (ALL|PS2|PS3|…)', type: 'text', default: 'ALL' }],
    exports: ['xlsx'],
    sources: ['FINSUPPORT', 'BRAVO'],
  };
  constructor(
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
    @Inject(BRAVO_READ_PORT) private readonly bravo: BravoReadPort,
    private readonly workingDays: WorkingDays,
  ) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    if ((await ctx.scope()).kind !== 'all') return result(this.definition, {}, [], { warnings: ['PL7 chỉ admin'] });
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const productType = (params.productType ?? 'ALL').trim().toUpperCase() || 'ALL';
    const onOrBefore = await this.workingDays.recentOnOrBefore(date);
    const bus = (await this.workingDays.lastBefore(onOrBefore)) ?? onOrBefore; // D15 = [1]
    const dateInt = bus.toDateInt();
    const monthStart = `${date.iso.slice(0, 8)}01`;
    const customers = await this.fs.listCustomers();
    const atBus = listCustomersAt(customers, dateInt, ctx.clock, { scope: ALL_CUSTOMERS, qldmOnly: false }).filter(
      (c) => c.customer.customerCode !== 'CN-10001',
    );
    const atDate = listCustomersAt(customers, date.toDateInt(), ctx.clock, {
      scope: ALL_CUSTOMERS,
      qldmOnly: false,
    });
    const productOf = new Map(atDate.map((c) => [c.customer.customerCode, c.activeContract?.productType ?? '']));
    const [stocks, flows, submitted, navs, cbs, v2, hopDong, inventory, offBalance, voucherDays] = await Promise.all([
      this.fs.listBravoStockPortfolio(dateInt),
      this.fs.listCashFlowsInRange({
        fromDateInt: 20_000_101,
        toDateInt: dateInt,
        expenseCodes: ['NB101', 'NB102', 'NB201'],
      }),
      this.fs.listSubmittedNavs(),
      this.fs.listNavReportsByDate(dateInt),
      this.fs.listCbFactorsByDate(dateInt),
      this.fs.listCashFlowsV2({
        fromDateInt: Number(monthStart.replaceAll('-', '')),
        toDateInt: date.toDateInt(),
        expenseCatgCode: 'NB607',
        account: '02411',
        page: 1,
        size: 50_000,
      }),
      this.bravo.runReport('BaoCaoChiTietHopDongDauTu', { toDate: date.iso }),
      this.bravo.runReport('TongHopNhapXuatTonCK', {
        fromDate: monthStart,
        toDate: date.iso,
        customerId: '',
      }),
      this.bravo.runReport('CanDoiTaiKhoanNgoaiBang', {
        fromDate: monthStart,
        toDate: date.iso,
        customerId: '',
      }),
      this.fs.listBravoVoucherDays(Number(monthStart.replaceAll('-', '')), date.toDateInt()),
    ]);
    const navMap = new Map(navs.map((n) => [n.customerCode, D(n.nav)]));
    const cbMap = new Map(cbs.map((c) => [c.customerCode, D(c.phaiTra)]));
    const sorted = [...atBus].sort((a, b) => {
      const w = (code: string, lang: string | null | undefined) =>
        (code.slice(0, 2) === 'CN' ? 0 : 2) + (lang === 'en' ? 1 : 0);
      return w(a.customer.customerCode, a.customer.language) - w(b.customer.customerCode, b.customer.language);
    });
    let filtered = sorted.map((listed, i) => {
      const code = listed.customer.customerCode;
      const pt = productOf.get(code) ?? listed.activeContract?.productType ?? '';
      const nav = navMap.get(code) ?? new Decimal(0);
      const phaiTra = cbMap.get(code) ?? new Decimal(0);
      const startInt = listed.activeContract?.startingDate
        ? legacyLocalDateInt(listed.activeContract.startingDate, ctx.clock)
        : 0;
      const aumFlows = flows.filter((f) => f.customerCode === code && f.dateInt >= startInt);
      const lastSub = submitted
        .filter((n) => n.customerCode === code && n.dateInt <= dateInt)
        .sort((a, b) => b.dateInt - a.dateInt)[0];
      let aum = D(lastSub?.newNav).toDecimalPlaces(0);
      for (const f of aumFlows) aum = aum.plus(D(f.amount));
      const stk = stocks.filter((s) => s.customerCode === code);
      const sumQty = (pred: (s: (typeof stk)[0]) => boolean) =>
        stk.filter(pred).reduce((a, s) => a.plus(s.closeInventory), new Decimal(0));
      const sumVal = (pred: (s: (typeof stk)[0]) => boolean) =>
        stk.filter(pred).reduce((a, s) => a.plus(s.marketAmount), new Decimal(0));
      const ny = (s: (typeof stk)[0]) => s.itemGroupCode === 'CPNY' && s.stockExchangeCode !== 'UPCOM';
      const up = (s: (typeof stk)[0]) => s.itemGroupCode === 'CPNY' && s.stockExchangeCode === 'UPCOM';
      const cy = (s: (typeof stk)[0]) => s.itemGroupCode === 'CPCY';
      return {
        stt: i + 1,
        fullName: titleCase(listed.customer.customerName),
        customerId: listed.customer.customerId ?? '',
        depositAccountCode: listed.customer.depositAccountCode ?? '',
        customerCode: code,
        productType: pt,
        place: PLACE[pt] ?? '',
        type: code.slice(0, 2),
        nav: nav.minus(phaiTra).toFixed(),
        aum: aum.toFixed(),
        asset: nav.toFixed(),
        totalStockNy: sumQty(ny).toFixed(),
        totalStockNyUpcom: sumQty(up).toFixed(),
        totalStockCy: sumQty(cy).toFixed(),
        totalValueNy: sumVal(ny).toFixed(),
        totalValueNyUpcom: sumVal(up).toFixed(),
        totalValueCy: sumVal(cy).toFixed(),
      };
    });
    if (productType !== 'ALL') filtered = filtered.filter((r) => r.productType === productType);
    const formatContract = (doc: string) => (/\/PL.$/.test(doc) ? doc.slice(0, -4) : doc);
    const docNos =
      productType === 'ALL'
        ? null
        : new Set(
            customers
              .flatMap((c) => c.contracts)
              .filter((k) => k.productType === productType && k.docNo)
              .map((k) => formatContract(String(k.docNo))),
          );
    const valueRows = v2.rows.filter((r) => {
      if (String(r.extra.Account ?? '') !== '02411' && r.extra.Account != null) {
        /* account already filtered in query when supported */
      }
      const debit = D(String(r.extra.DebitAmount ?? r.amount));
      const credit = D(String(r.extra.CreditAmount ?? '0'));
      if (debit.isZero() && credit.isZero() && D(r.amount).isZero()) return false;
      if (!docNos) return true;
      const doc = String(r.extra.DocNoSO ?? '');
      return docNos.has(formatContract(doc));
    });
    const valueService = valueRows.reduce((a, r) => a.plus(D(String(r.extra.DebitAmount ?? r.amount))), new Decimal(0));
    const idSet = new Set(filtered.map((r) => r.customerId).filter(Boolean));
    const hopDongRows = hopDong
      .filter((r) => idSet.has(String(r.CustomerId ?? '')))
      .map((r) => ({
        customerId: String(r.CustomerId ?? ''),
        customerCode: String(r.CustomerCode ?? ''),
        customerName: String(r.CustomerName ?? ''),
        loanOriginalAmount: String(r.LoanOriginalAmount ?? '0'),
      }));
    // gộp HĐ theo CustomerId
    const hdMap = new Map<
      string,
      { customerId: string; customerCode: string; customerName: string; loanOriginalAmount: Decimal }
    >();
    for (const r of hopDongRows) {
      const cur = hdMap.get(r.customerId) ?? {
        customerId: r.customerId,
        customerCode: r.customerCode,
        customerName: r.customerName,
        loanOriginalAmount: new Decimal(0),
      };
      cur.loanOriginalAmount = cur.loanOriginalAmount.plus(r.loanOriginalAmount);
      hdMap.set(r.customerId, cur);
    }
    const trade = computeTradeSummary({
      mode: 'bravo',
      inventory,
      offBalance,
      voucherDays,
      flexTrades: [],
      flexDividendTax: null,
      noAllocationFee: false,
    });
    return result(
      this.definition,
      { date: date.iso, productType, businessDate: bus.iso },
      [
        {
          key: 'summary',
          title: 'Tổng hợp',
          columns: [col('key', 'Chỉ tiêu'), col('value', 'Giá trị')],
          rows: [
            { key: 'totalCN', value: String(filtered.filter((r) => r.type === 'CN').length) },
            { key: 'totalTC', value: String(filtered.filter((r) => r.type === 'TC').length) },
            { key: 'valueService', value: valueService.toFixed() },
            { key: 'buyTotalAmount', value: trade.buy.totalAmount.toFixed() },
            { key: 'sellTotalAmount', value: trade.sell.totalAmount.toFixed() },
          ],
        },
        {
          key: 'customers',
          title: `NĐT tại ${bus.iso}`,
          columns: [
            col('stt', 'STT', 'decimal', 0),
            col('fullName', 'Họ tên'),
            col('customerCode', 'Mã'),
            col('productType', 'SP'),
            col('type', 'Loại'),
            col('place', 'Nơi lưu ký'),
            col('nav', 'NAV', 'decimal', 0),
            col('aum', 'AUM', 'decimal', 0),
            col('asset', 'Tài sản', 'decimal', 0),
            col('totalStockNy', 'KL NY', 'decimal', 0),
            col('totalValueNy', 'GT NY', 'decimal', 0),
            col('totalStockCy', 'KL CY', 'decimal', 0),
            col('totalValueCy', 'GT CY', 'decimal', 0),
          ],
          rows: filtered,
        },
        {
          key: 'valueService',
          title: 'NB607 / 02411 trong tháng',
          columns: [col('customerCode', 'Mã KH'), col('customerName', 'Tên'), col('amount', 'Debit', 'decimal', 0)],
          rows: valueRows.map((r) => ({
            customerCode: r.customerCode ?? '',
            customerName: r.customerName ?? '',
            amount: D(String(r.extra.DebitAmount ?? r.amount)).toFixed(),
          })),
        },
        {
          key: 'hopDong',
          title: 'HĐ đầu tư Bravo',
          columns: [
            col('customerId', 'CustomerId'),
            col('customerCode', 'Mã'),
            col('customerName', 'Tên'),
            col('loanOriginalAmount', 'Dư nợ gốc', 'decimal', 0),
          ],
          rows: [...hdMap.values()].map((r) => ({
            ...r,
            loanOriginalAmount: r.loanOriginalAmount.toFixed(),
          })),
        },
      ],
      {
        notes: [
          'D15: ngày LV = getPrevBusDate(date,2)[1]',
          'DETAIL getDetailCustomer và nhánh Flex trade summary: chưa port đủ – tradeSummary dùng Bravo (hasFlexData=false)',
          'PL5 (getDataReportNDTUyThac): chưa port (nhiều SP Bravo + portfolio chi tiết)',
        ],
      },
    );
  }
}
