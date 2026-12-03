import { Decimal } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import { FINSUPPORT_READ_PORT, type FinsupportReadPort } from '../../../integration';
import { inScope, scopeOf } from '../../domain/customer-scope';
import { legacyLocalDateInt } from '../../domain/legacy-date';
import type { ReportDefinition, ReportParams, ReportResult, ReportRow } from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import { listCustomersAt } from '../../domain/tcam/customer-list';
import { cumulativeTwr, expenseDescription, growthPct, REFERENCE_RATE } from '../../domain/tcam/customer-report';
import { htmlToPdf } from '../../infra/export/pdf.exporter';
import { generateHTMLWithCharts } from '../../infra/export/tcam-customer-report.legacy';
import { loadTextTemplate, TEMPLATES } from '../../infra/export/templates';
import type { ExportedFile, ReportContext, ReportHandler } from '../report-handler';
import { col, isoOfInt, parseDate, result } from '../report-kit';
import { WorkingDays } from '../working-days';
import { P_DATE } from './common';

/** khách có dữ liệu ở Flex (finsupport SPECIAL_CUSTOMER_CODE) */
export const FLEX_CUSTOMERS: ReadonlySet<string> = new Set(['CN-10001']);
const Z = new Decimal(0);
const D = (v: string | null | undefined) => new Decimal(v ?? '0');
const s = (d: Decimal) => d.toFixed();
const sumBy = <T>(xs: readonly T[], f: (x: T) => Decimal) => xs.reduce((a, x) => a.plus(f(x)), Z);

interface Holding {
  itemCode: string;
  itemName: string | null;
  openInventory: Decimal | null;
  closeInventory: Decimal;
  closeUnitCost: Decimal;
  marketPrice: Decimal;
  marketAmount: Decimal;
  /** ngành cấp 2 (tcsc_symbol_branch) – finsupport main thêm data[i].branch */
  branch?: string | null;
}

/** Q12 – Báo cáo khách hàng QLDM (dữ liệu của PDF gửi khách: buildCustomerReportData) */
@Injectable()
export class TcamCustomerReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.customer-report',
    code: 'Q12',
    fund: 'TCAM-QLDM',
    title: 'Báo cáo danh mục gửi khách hàng (PDF)',
    description:
      'Port buildCustomerReportData + exportPdf: tóm tắt đầu tư (NAV, lợi nhuận, TSSL so VNINDEX/lãi suất 6%), danh mục, phải thu/phải trả, dòng vốn, TWR lũy kế.',
    legacyRoutes: ['POST /tcam/export-pdf', 'POST /tcam/send-mail-pdf'],
    params: [{ key: 'clientId', label: 'Số TK lưu ký khách hàng', type: 'text', required: true }, P_DATE],
    exports: ['pdf', 'xlsx'],
    sources: ['FINSUPPORT'],
  };
  constructor(
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
    private readonly workingDays: WorkingDays,
  ) {}

  /** = getPortfolioStockByCustomer: Bravo (+ Flex 'CK'), tồn đầu = cuối tháng trước, thêm mã đã bán hết */
  private async portfolio(customerCode: string, date: ReturnType<typeof parseDate>): Promise<Holding[]> {
    const bus = await this.workingDays.recentOnOrBefore(date);
    const firstOfMonth = parseDate(`${date.iso.slice(0, 7)}-01`, 'Ngày');
    const pre = await this.workingDays.recentOnOrBefore(firstOfMonth.addDays(-1));
    const di = bus.toDateInt();
    const [cur, flex, prev, prevFlex] = await Promise.all([
      this.fs.listBravoStockPortfolio(di, customerCode),
      this.fs.listFlexStockPortfolio(di, { customerCode }),
      this.fs.listBravoStockPortfolio(pre.toDateInt(), customerCode),
      this.fs.listFlexStockPortfolio(pre.toDateInt(), { customerCode }),
    ]);
    const flexCk = flex.filter((f) => f.assetId === 'CK');
    const prices = new Map(
      (
        await this.fs.listClosePrices(di, [...new Set([...cur.map((c) => c.itemCode), ...flex.map((f) => f.symbol)])])
      ).map((p) => [p.ticker, D(p.close)]),
    );
    const prevB = new Map(prev.map((p) => [p.itemCode, D(p.closeInventory)]));
    const prevF = new Map(prevFlex.map((p) => [p.symbol, D(p.volume)]));
    const out: Holding[] = cur.map((c) => {
      const mp = prices.get(c.itemCode) ?? Z;
      return {
        itemCode: c.itemCode,
        itemName: c.itemName,
        openInventory: prevB.get(c.itemCode) ?? null,
        closeInventory: D(c.closeInventory),
        closeUnitCost: D(c.closeUnitCost),
        marketPrice: mp,
        marketAmount: D(c.closeInventory).times(mp),
      };
    });
    for (const f of flexCk) {
      const mp = prices.get(f.symbol) ?? Z;
      out.push({
        itemCode: f.symbol,
        itemName: null,
        openInventory: prevF.get(f.symbol) ?? null,
        closeInventory: D(f.volume),
        closeUnitCost: D(f.costPrice),
        marketPrice: mp,
        marketAmount: D(f.volume).times(mp),
      });
    }
    const sold = (code: string, open: Decimal, cost: Decimal): Holding => ({
      itemCode: code,
      itemName: null,
      openInventory: open,
      closeInventory: Z,
      closeUnitCost: cost,
      marketPrice: Z,
      marketAmount: Z,
    });
    for (const p of prev)
      if (!out.some((o) => o.itemCode === p.itemCode))
        out.push(sold(p.itemCode, D(p.closeInventory), D(p.closeUnitCost)));
    // finsupport: mọi bản ghi Flex kỳ trước (không lọc asset_id) chưa có trong danh mục
    for (const p of prevFlex)
      if (!out.some((o) => o.itemCode === p.symbol)) out.push(sold(p.symbol, D(p.volume), D(p.costPrice)));
    // finsupport main gán branch bằng find(item => item.symbol = itemCode) (phép gán '=' → luôn bản ghi đầu và ghi đè symbol).
    // Khác biệt có chủ ý: tra đúng theo mã (===) và chỉ lấy BranchLevel2.
    const branches = new Map(
      (await this.fs.listSymbolBranches([...new Set(out.map((o) => o.itemCode))])).map((b) => [
        b.symbol,
        b.branchLevel2,
      ]),
    );
    for (const o of out) o.branch = branches.get(o.itemCode) ?? null;
    return out;
  }

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const clientId = (params.clientId ?? '').trim();
    if (!clientId) throw new ReportParamError('Thiếu số TK lưu ký khách hàng');
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const scope = await ctx.scope();
    if (!inScope(scope, clientId))
      return result(this.definition, {}, [], { warnings: ['Không có quyền xem khách hàng này'] });
    const dateInt = date.toDateInt();
    // finsupport: getCustomerList(ngày báo cáo − 7 giờ) => HĐ bắt đầu đúng ngày báo cáo chưa tính (D8)
    const listed = listCustomersAt(await this.fs.listCustomers(), date.addDays(-1).toDateInt(), ctx.clock, {
      scope: scopeOf([clientId]),
      qldmOnly: false,
    })[0];
    if (!listed) throw new ReportParamError(`Không tìm thấy khách hàng: ${clientId}`);
    const customer = listed.customer;
    const code = customer.customerCode;
    const language = customer.language || 'vi';

    const holdings = (await this.portfolio(code, date)).filter((h) => h.closeInventory.greaterThan(0));
    const pl = (h: Holding) => h.marketPrice.minus(h.closeUnitCost).times(h.closeInventory);
    const totalValueStock = sumBy(holdings, (h) => h.marketAmount);

    const manual = await this.fs.listManualCbFactors(code, dateInt);
    const manualSum = sumBy(manual, (m) => D(m.amount));
    let phaiThu = Z;
    let phaiTraRaw = Z;
    let phaiThuDetails: { description: string | null; amount: Decimal }[] = [];
    let phaiTraDetails: { description: string | null; amount: Decimal }[] = [];
    let tienMat = Z;
    if (FLEX_CUSTOMERS.has(code)) {
      const flex = await this.fs.listFlexStockPortfolio(dateInt, { clientId });
      const hc = flex.filter((f) => f.assetId === 'HC');
      const od = flex.filter((f) => f.assetId === 'OD');
      phaiThu = sumBy(hc, (f) => D(f.volume));
      phaiTraRaw = sumBy(od, (f) => D(f.volume)).negated();
      phaiThuDetails = hc.map((f) => ({ description: f.description, amount: D(f.volume) }));
      phaiTraDetails = od.map((f) => ({ description: f.description, amount: D(f.volume).negated() }));
      tienMat = sumBy(
        flex.filter((f) => f.assetId === 'CB'),
        (f) => D(f.volume),
      );
    } else {
      const cb = await this.fs.findCbFactors(code, dateInt);
      phaiThu = D(cb?.phaiThu);
      phaiTraRaw = D(cb?.phaiTra);
      phaiThuDetails = (cb?.phaiThuDetails ?? []).map((x) => ({ description: x.description, amount: D(x.amount) }));
      phaiTraDetails = (cb?.phaiTraDetails ?? []).map((x) => ({ description: x.description, amount: D(x.amount) }));
      tienMat = D((await this.fs.listCashBalancesByDate(dateInt)).find((b) => b.clientId === clientId)?.amount);
    }
    const phaiTra = phaiTraRaw.minus(manualSum).negated();
    const totalValue = totalValueStock.plus(phaiThu).plus(phaiTra).plus(tienMat);

    const prevDay = await this.workingDays.lastBefore(date);
    const prevInt = prevDay?.toDateInt() ?? 0;
    const [lastNew, nav, prevNav, vni, vniPrev, flows, fees] = await Promise.all([
      this.fs.findLastSubmittedNav({ clientId }, 99_991_231, 'lte'),
      this.fs.findNav(code, dateInt, 'eq'),
      this.fs.findNav(code, prevInt, 'eq'),
      this.fs.listIndex('VNINDEX', dateInt, dateInt),
      this.fs.listIndex('VNINDEX', prevInt, prevInt),
      this.fs.listCashFlows({
        customerCode: code,
        fromDateInt: dateInt,
        toDateInt: dateInt,
        expenseCodes: ['NB101', 'NB201', 'NB102'],
      }),
      this.fs.listStoredFees('fee', { dateInt, customerCode: code }),
    ]);
    const startInt = listed.activeContract?.startingDate
      ? legacyLocalDateInt(listed.activeContract.startingDate, ctx.clock)
      : dateInt;
    let benchDate = lastNew ? lastNew.dateInt : startInt;
    const bd = parseDate(isoOfInt(benchDate) ?? date.iso, 'Ngày');
    if (!(await this.workingDays.isWorkingDay(bd)))
      benchDate = (await this.workingDays.lastBefore(bd))?.toDateInt() ?? benchDate;
    const vniBench = (await this.fs.listIndex('VNINDEX', benchDate, benchDate))[0];

    const totalCf = sumBy(flows, (f) => D(f.amount));
    const navKyTruoc = D(prevNav?.nav).plus(totalCf);
    const navNow = nav ? D(nav.nav) : Z;
    const navKyNay = navNow.isZero() ? navKyTruoc : navNow;
    const listFees = [...(fees[0]?.listFees ?? [])]
      .map((f) => ({
        code: String(f.expense_code ?? ''),
        docdate: f.docdate ? String(f.docdate) : null,
        amount: D(f.amount as string | null),
        profitHope: D(f.profitHope as string | null),
        horizon: D(f.horizon as string | null),
      }))
      .sort((a, b) => {
        const t = Date.parse(a.docdate ?? '') - Date.parse(b.docdate ?? '');
        if (t) return t;
        return (a.code === 'VonKyMoi' ? -1 : 0) - (b.code === 'VonKyMoi' ? -1 : 0);
      });
    const totalAmount = sumBy(listFees, (f) => f.amount);
    const totalProfitHope = sumBy(listFees, (f) => f.profitHope);
    const twr = cumulativeTwr(await this.fs.listTwr(clientId, startInt, dateInt));
    const last = twr[twr.length - 1];
    const vNow = D(vni[0]?.value);
    const vPrev = D(vniPrev[0]?.value);
    const vStart = D(vniBench?.value);
    const pct = (d: Decimal) => d.toDecimalPlaces(10).toFixed();
    const summary: ReportRow[] = [
      ['navDauKy', 'Vốn đầu tư (đầu kỳ)', s(totalAmount), 'money'],
      ['navKyTruoc', 'NAV kỳ trước', s(navKyTruoc), 'money'],
      ['navKyNay', 'NAV kỳ này', s(navKyNay), 'money'],
      ['loiNhuanKyNay', 'Lợi nhuận kỳ này', s(navKyNay.minus(navKyTruoc)), 'money'],
      ['loiNhuanLuyKe', 'Lợi nhuận lũy kế', s(navKyNay.minus(totalAmount)), 'money'],
      ['totalProfitHope', 'Lợi nhuận kỳ vọng', s(totalProfitHope), 'money'],
      ['totalPl', 'Tổng lãi/lỗ', s(navKyNay.minus(totalAmount)), 'money'],
      ['vnindexDauKy', 'VNINDEX đầu kỳ', s(vStart), 'index'],
      ['vnindexKyTruoc', 'VNINDEX kỳ trước', s(vPrev), 'index'],
      ['vnindexKyNay', 'VNINDEX kỳ này', s(vNow), 'index'],
      ['tsslKyNayNav', 'TSSL kỳ này – NAV (%)', pct(growthPct(navKyNay, navKyTruoc)), 'pct'],
      ['tsslLuyKeNav', 'TSSL lũy kế – NAV/TWR (%)', pct((last?.twr ?? Z).times(100)), 'pct'],
      ['tsslKyNayVnindex', 'TSSL kỳ này – VNINDEX (%)', pct(growthPct(vNow, vPrev)), 'pct'],
      ['tsslLuyKeVnindex', 'TSSL lũy kế – VNINDEX (%)', pct(growthPct(vNow, vStart)), 'pct'],
      [
        'tsslKyNayLaiSuat',
        'TSSL kỳ này – lãi suất 6%/năm (%)',
        pct(REFERENCE_RATE.dividedBy(365).times(7).times(100)),
        'pct',
      ],
      ['tsslLuyKeLaiSuat', 'TSSL lũy kế – lãi suất (%)', pct((last?.interest ?? Z).times(100)), 'pct'],
    ].map(([key, label, value, kind]) => ({
      key: key ?? '',
      label: label ?? '',
      value: value ?? null,
      kind: kind ?? '',
    }));
    return result(
      this.definition,
      { clientId, date: date.iso },
      [
        {
          key: 'summary',
          title: 'Tóm tắt đầu tư',
          columns: [col('label', 'Chỉ tiêu'), col('value', 'Giá trị', 'decimal', 2)],
          rows: summary,
        },
        {
          key: 'portfolio',
          title: 'Danh mục cổ phiếu',
          columns: [
            col('itemCode', 'Mã CK'),
            col('branch', 'Ngành'),
            col('closeInventory', 'Khối lượng', 'decimal', 0),
            col('closeUnitCost', 'Giá vốn', 'money'),
            col('marketPrice', 'Giá thị trường', 'money'),
            col('marketAmount', 'Giá trị thị trường', 'money'),
            col('pl', 'Lãi/lỗ', 'money'),
            col('plPct', 'Lãi/lỗ (%)', 'decimal', 2),
            col('weight', 'Tỷ trọng (%)', 'decimal', 2),
          ],
          rows: [
            ...holdings.map((h) => ({
              itemCode: h.itemCode,
              branch: h.branch ?? null,
              closeInventory: s(h.closeInventory),
              closeUnitCost: s(h.closeUnitCost),
              marketPrice: s(h.marketPrice),
              marketAmount: s(h.marketAmount),
              pl: s(pl(h)),
              plPct: pct(
                h.closeUnitCost.greaterThan(0) ? h.marketPrice.dividedBy(h.closeUnitCost).minus(1).times(100) : Z,
              ),
              weight: pct(totalValue.greaterThan(0) ? h.marketAmount.dividedBy(totalValue).times(100) : Z),
            })),
            {
              itemCode: 'Tổng',
              closeInventory: s(sumBy(holdings, (h) => h.closeInventory)),
              marketAmount: s(totalValueStock),
              pl: s(sumBy(holdings, pl)),
            },
          ],
        },
        {
          key: 'cash',
          title: 'Tiền, phải thu, phải trả',
          columns: [col('label', 'Khoản mục'), col('amount', 'Số tiền', 'money')],
          rows: [
            { label: 'Tiền mặt', amount: s(tienMat) },
            { label: 'Phải thu', amount: s(phaiThu) },
            ...phaiThuDetails.map((x) => ({ label: `  ${x.description ?? ''}`, amount: s(x.amount) })),
            { label: 'Phải trả', amount: s(phaiTra) },
            ...phaiTraDetails.map((x) => ({ label: `  ${x.description ?? ''}`, amount: s(x.amount) })),
            ...manual.map((m) => ({ label: `  ${m.description ?? ''} (nhập tay)`, amount: s(D(m.amount).negated()) })),
            { label: 'Tổng tài sản', amount: s(totalValue) },
          ],
        },
        {
          key: 'cashflow',
          title: 'Dòng vốn',
          columns: [col('docDate', 'Ngày', 'date'), col('description', 'Diễn giải'), col('amount', 'Số tiền', 'money')],
          rows: [
            ...listFees.map((f) => ({
              docDate: f.docdate ? isoOfInt(legacyLocalDateInt(f.docdate, ctx.clock)) : null,
              description: expenseDescription(f.code, language),
              amount: s(f.amount),
            })),
            { description: 'Tổng', amount: s(totalAmount) },
          ],
        },
        {
          key: 'twr',
          title: 'TWR lũy kế',
          columns: [
            col('date', 'Ngày', 'date'),
            col('twr', 'TWR', 'percent', 2),
            col('vnindex', 'VNINDEX', 'percent', 2),
            col('interest', 'Lãi suất 6%', 'percent', 2),
          ],
          rows: twr.map((t) => ({
            date: isoOfInt(t.dateInt),
            twr: pct(t.twr),
            vnindex: pct(t.vnindex),
            interest: pct(t.interest),
          })),
        },
      ],
      {
        subtitle: `${customer.customerName} – TK ${clientId} – ngôn ngữ ${language}`,
        notes: ['D8: danh sách khách lấy tại ngày trước ngày báo cáo (finsupport trừ 7 giờ).'],
        meta: {
          // shape buildCustomerReportData cho template PDF; đổi Decimal -> number chỉ ở ranh giới trình bày
          pdfData: JSON.stringify({
            customer: {
              customerName: customer.customerName,
              customer_code: code,
              depositAccountCode: clientId,
              language,
            },
            reportDate: `${date.iso.slice(8, 10)}/${date.iso.slice(5, 7)}/${date.iso.slice(0, 4)}`,
            investmentSummary: Object.fromEntries(summary.map((x) => [x.key, Number(x.value)])),
            porfolioCustomer: holdings.map((h) => ({
              itemCode: h.itemCode,
              closeInventory: h.closeInventory.toNumber(),
              closeUnitCost: h.closeUnitCost.toNumber(),
              marketPrice: h.marketPrice.toNumber(),
              marketAmount: h.marketAmount.toNumber(),
              pl: pl(h).toNumber(),
              plPct: h.closeUnitCost.greaterThan(0)
                ? h.marketPrice.dividedBy(h.closeUnitCost).minus(1).times(100).toNumber()
                : 0,
            })),
            portfolioTotal: {
              totalVolume: sumBy(holdings, (h) => h.closeInventory).toNumber(),
              totalValue: totalValue.toNumber(),
              totalValueStock: totalValueStock.toNumber(),
              totalProfit: sumBy(holdings, pl).toNumber(),
            },
            cbFactor: { phaiThu: phaiThu.toNumber(), phaiTra: phaiTra.toNumber(), tienMat: tienMat.toNumber() },
            twr: twr.map((t) => ({
              dateInt: t.dateInt,
              twr: t.twr.toNumber(),
              vnindex: t.vnindex.toNumber(),
              interest: t.interest.toNumber(),
            })),
            cashFlowReport: listFees.map((f) => ({
              expense_code: f.code,
              docdate: f.docdate,
              docDate: f.docdate
                ? (isoOfInt(legacyLocalDateInt(f.docdate, ctx.clock)) ?? '').split('-').reverse().join('/')
                : '',
              description: expenseDescription(f.code, language),
              amount: f.amount.toNumber(),
              horizon: f.horizon.toNumber(),
              profitHope: f.profitHope.toNumber(),
            })),
            totalAmount: totalAmount.toNumber(),
            totalProfitHope: totalProfitHope.toNumber(),
          }),
        },
      },
    );
  }

  /** PDF theo template finsupport customer_template_{vi,en}.html (Chart.js, A3 ngang) */
  async exportPdf(r: ReportResult, _ctx: ReportContext, opts: { browserPath?: string }): Promise<ExportedFile> {
    const raw = r.meta?.pdfData;
    if (!raw) throw new ReportParamError('Không có dữ liệu để xuất PDF');
    const data = JSON.parse(raw) as { customer: { customerName: string; language: string } };
    const tpl = loadTextTemplate(
      data.customer.language === 'vi' ? TEMPLATES.tcamCustomerReportVi : TEMPLATES.tcamCustomerReportEn,
    );
    const html = await generateHTMLWithCharts(data, tpl);
    const body = await htmlToPdf(html, opts.browserPath, {
      format: 'A3',
      margin: { top: '0.5in', right: '0.5in', bottom: '0.5in', left: '0.5in' },
      viewport: { width: 1587, height: 1123 },
      waitForCanvases: 4,
      settleMs: 1500,
    });
    return {
      filename: `${data.customer.customerName}_${(r.params.date ?? '').replaceAll('-', '')}.pdf`,
      contentType: 'application/pdf',
      body,
    };
  }
}
