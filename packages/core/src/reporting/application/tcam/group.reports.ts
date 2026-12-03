import { Decimal } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import { FINSUPPORT_READ_PORT, type FinsupportReadPort } from '../../../integration';
import { inScope } from '../../domain/customer-scope';
import type { ReportDefinition, ReportParams, ReportResult, ReportRow } from '../../domain/report-model';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseDate, result } from '../report-kit';
import { WorkingDays } from '../working-days';
import { P_DATE } from './common';
import { FLEX_CUSTOMERS } from './customer-report.report';

const D = (v: string | null | undefined) => new Decimal(v ?? '0');

/** Q13 – Danh mục cổ phiếu theo nhóm khách hàng (getPorfolioStock) */
@Injectable()
export class TcamGroupPortfolioReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.group-portfolio',
    code: 'Q13',
    fund: 'TCAM-QLDM',
    title: 'Danh mục cổ phiếu theo nhóm khách hàng',
    description:
      'Port getPorfolioStock: danh mục Bravo + Flex (CK) ngày làm việc gần nhất, tồn đầu = ngày làm việc trước, giá thị trường, beta, ngành.',
    legacyRoutes: ['GET /tcam/group/getPorfolioStock'],
    params: [P_DATE],
    exports: ['xlsx', 'pdf'],
    sources: ['FINSUPPORT'],
  };
  constructor(
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
    private readonly workingDays: WorkingDays,
  ) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const scope = await ctx.scope();
    const bus = await this.workingDays.recentOnOrBefore(date);
    const pre = (await this.workingDays.lastBefore(bus)) ?? bus;
    const di = bus.toDateInt();
    const [cur, flex, prev, prevFlex, betas, customers] = await Promise.all([
      this.fs.listBravoStockPortfolio(di),
      this.fs.listFlexStockPortfolio(di),
      this.fs.listBravoStockPortfolio(pre.toDateInt()),
      this.fs.listFlexStockPortfolio(pre.toDateInt()),
      this.fs.listBetas(),
      this.fs.listCustomers(),
    ]);
    const prevB = new Map(prev.map((p) => [`${p.customerCode}-${p.itemCode}`, p.closeInventory]));
    const prevF = new Map(prevFlex.map((p) => [`${p.customerCode}-${p.symbol}`, p.volume]));
    const beta = new Map(betas.map((b) => [b.ticker, b.beta]));
    // finsupport: khách Active có depositAccountCode (document) thuộc phạm vi
    const byCode = new Map(
      customers
        .filter((c) => c.status === 'Active' && inScope(scope, c.depositAccountCode))
        .map((c) => [c.customerCode, c]),
    );
    const flexCk = flex.filter((f) => f.assetId === 'CK' && inScope(scope, f.clientId)); // D9
    const symbols = [...new Set([...cur.map((c) => c.itemCode), ...flexCk.map((f) => f.symbol)])];
    const [prices, branches] = await Promise.all([
      this.fs.listClosePrices(di, symbols),
      this.fs.listSymbolBranches(symbols),
    ]);
    const price = new Map(prices.map((p) => [p.ticker, D(p.close)]));
    const branch = new Map(branches.map((b) => [b.symbol, b.branchLevel2]));
    const rows: ReportRow[] = [];
    const push = (r: {
      customerCode: string;
      clientId: string | null;
      customerName: string | null;
      itemCode: string;
      open: string | undefined;
      close: Decimal;
      cost: string;
    }) => {
      if (!r.close.greaterThan(0)) return;
      const mp = price.get(r.itemCode) ?? new Decimal(0);
      rows.push({
        customerCode: r.customerCode,
        clientId: r.clientId,
        customerName: r.customerName,
        itemCode: r.itemCode,
        branch: branch.get(r.itemCode) ?? null,
        openInventory: r.open ?? null,
        closeInventory: r.close.toFixed(),
        closeUnitCost: D(r.cost).toFixed(),
        marketPrice: mp.toFixed(),
        marketAmount: r.close.times(mp).toFixed(),
        beta: beta.get(r.itemCode) ?? null,
      });
    };
    for (const c of cur) {
      const cust = byCode.get(c.customerCode);
      if (!cust) continue;
      push({
        customerCode: c.customerCode,
        clientId: cust.depositAccountCode,
        customerName: cust.customerName,
        itemCode: c.itemCode,
        open: prevB.get(`${c.customerCode}-${c.itemCode}`),
        close: D(c.closeInventory),
        cost: c.closeUnitCost,
      });
    }
    for (const f of flexCk)
      push({
        customerCode: f.customerCode ?? '',
        clientId: f.clientId,
        customerName: null,
        itemCode: f.symbol,
        open: prevF.get(`${f.customerCode}-${f.symbol}`),
        close: D(f.volume),
        cost: f.costPrice,
      });
    return result(
      this.definition,
      { date: bus.iso },
      [
        {
          key: 'portfolio',
          title: `Danh mục ngày ${bus.iso}`,
          columns: [
            col('customerCode', 'Mã KH'),
            col('clientId', 'Số TK'),
            col('customerName', 'Tên KH'),
            col('itemCode', 'Mã CK'),
            col('branch', 'Ngành'),
            col('openInventory', `Tồn ${pre.iso}`, 'decimal', 0),
            col('closeInventory', 'Tồn cuối', 'decimal', 0),
            col('closeUnitCost', 'Giá vốn', 'money'),
            col('marketPrice', 'Giá TT', 'money'),
            col('marketAmount', 'Giá trị TT', 'money'),
            col('beta', 'Beta', 'decimal', 4),
          ],
          rows,
        },
      ],
      { notes: ['D9: dòng Flex (CN-10001) cũng lọc theo phạm vi truy cập (finsupport không lọc).'] },
    );
  }
}

/** Q14 – CB factors (phải thu/phải trả) + số dư tiền của các khách trong phạm vi */
@Injectable()
export class TcamCbFactorsReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.cbfactors',
    code: 'Q14',
    fund: 'TCAM-QLDM',
    title: 'Phải thu / phải trả (CB factors) và số dư tiền',
    description: 'Port getCBfactorsGroup + getCashBalance: CB factors Bravo, khách Flex lấy HC/OD/CB từ danh mục Flex.',
    legacyRoutes: ['GET /tcam/group/cbfactors', 'GET /tcam/customer/cbfactors', 'GET /tcam/customer/cashbalance'],
    params: [P_DATE],
    exports: ['xlsx', 'pdf'],
    sources: ['FINSUPPORT'],
  };
  constructor(@Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const scope = await ctx.scope();
    const di = date.toDateInt();
    const [cbs, flex, cash, customers] = await Promise.all([
      this.fs.listCbFactorsByDate(di),
      this.fs.listFlexStockPortfolio(di),
      this.fs.listCashBalancesByDate(di),
      this.fs.listCustomers(),
    ]);
    const flexByClient = new Map<string, typeof flex>();
    for (const f of flex) if (f.clientId) flexByClient.set(f.clientId, [...(flexByClient.get(f.clientId) ?? []), f]);
    const name = new Map(customers.map((c) => [c.customerCode, c]));
    const sum = (xs: typeof flex) => xs.reduce((a, x) => a.plus(D(x.volume)), new Decimal(0));
    const rows: ReportRow[] = [];
    const detail: ReportRow[] = [];
    const cashRows: ReportRow[] = [];
    for (const cb of cbs) {
      if (!inScope(scope, cb.clientId)) continue;
      const f = cb.clientId ? flexByClient.get(cb.clientId) : undefined;
      const isFlex = !!f?.some((x) => x.assetId === 'HC' || x.assetId === 'OD');
      // D10: finsupport cộng phải trả = −(mọi dòng Flex OD+HC của mọi khách); fundcore chỉ OD của chính khách
      const hc = f?.filter((x) => x.assetId === 'HC') ?? [];
      const od = f?.filter((x) => x.assetId === 'OD') ?? [];
      const phaiThu = isFlex ? sum(hc) : D(cb.phaiThu);
      const phaiTra = isFlex ? sum(od).negated() : D(cb.phaiTra);
      rows.push({
        clientId: cb.clientId,
        customerCode: cb.customerCode,
        customerName: name.get(cb.customerCode)?.customerName ?? null,
        phaiThu: phaiThu.toFixed(),
        phaiTra: phaiTra.toFixed(),
      });
      const details = isFlex
        ? [
            ...hc.map((x) => ({ kind: 'Phải thu', description: x.description, amount: D(x.volume) })),
            ...od.map((x) => ({ kind: 'Phải trả', description: x.description, amount: D(x.volume).negated() })),
          ]
        : [
            ...cb.phaiThuDetails.map((x) => ({ kind: 'Phải thu', description: x.description, amount: D(x.amount) })),
            ...cb.phaiTraDetails.map((x) => ({ kind: 'Phải trả', description: x.description, amount: D(x.amount) })),
          ];
      for (const d of details)
        detail.push({ clientId: cb.clientId, kind: d.kind, description: d.description, amount: d.amount.toFixed() });
    }
    for (const c of customers) {
      const cid = c.depositAccountCode;
      if (!cid || !inScope(scope, cid) || c.status !== 'Active') continue;
      const amount = FLEX_CUSTOMERS.has(c.customerCode)
        ? sum((flexByClient.get(cid) ?? []).filter((x) => x.assetId === 'CB'))
        : D(cash.find((b) => b.clientId === cid)?.amount);
      cashRows.push({
        clientId: cid,
        customerCode: c.customerCode,
        customerName: c.customerName,
        amount: amount.toFixed(),
      });
    }
    return result(
      this.definition,
      { date: date.iso },
      [
        {
          key: 'cbfactors',
          title: 'Phải thu / phải trả',
          columns: [
            col('clientId', 'Số TK'),
            col('customerCode', 'Mã KH'),
            col('customerName', 'Tên KH'),
            col('phaiThu', 'Phải thu', 'money'),
            col('phaiTra', 'Phải trả', 'money'),
          ],
          rows,
        },
        {
          key: 'details',
          title: 'Chi tiết',
          columns: [
            col('clientId', 'Số TK'),
            col('kind', 'Loại'),
            col('description', 'Diễn giải'),
            col('amount', 'Số tiền', 'money'),
          ],
          rows: detail,
        },
        {
          key: 'cash',
          title: 'Số dư tiền',
          columns: [
            col('clientId', 'Số TK'),
            col('customerCode', 'Mã KH'),
            col('customerName', 'Tên KH'),
            col('amount', 'Số dư', 'money'),
          ],
          rows: cashRows,
        },
      ],
      { notes: ['D10: khách Flex – phải trả chỉ gồm OD của chính khách (finsupport cộng cả HC/OD mọi khách).'] },
    );
  }
}
