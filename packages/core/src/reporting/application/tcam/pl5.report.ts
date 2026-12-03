import { BusinessDate, Decimal } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import {
  BRAVO_READ_PORT,
  type BravoReadPort,
  FINSUPPORT_READ_PORT,
  type FinsupportReadPort,
} from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult, ReportRow } from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import {
  PL5_TABLE_I_KEYS,
  PL5_TABLE_II_KEYS,
  type Pl5CbDetails,
  pl5CashDeposit,
  pl5ContractName,
  pl5Portfolio,
  pl5TableI,
  pl5TableII,
  pl5TableIII,
  pl5TableIV,
} from '../../domain/tcam/pl5';
import { TCAM_CUSTODIAN_MODEL, type TcamCustodianNameDoc } from '../../infra/schemas/tcam-custodian-name.schema';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseDate, result } from '../report-kit';
import { WorkingDays } from '../working-days';
import { P_DATE } from './common';
import { FLEX_CUSTOMERS } from './customer-report.report';

const iso = (y: number, m0: number, d: number) => new Date(Date.UTC(y, m0, d)).toISOString().slice(0, 10);
const ddmmyyyy = (isoDate: string) => isoDate.split('-').reverse().join('/');
const EMPTY_CB: Pl5CbDetails = { phaiThuDetails: [], phaiTraDetails: [] };
const s = (v: unknown) =>
  v === null || v === undefined ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v);

/**
 * Q17 PL5 – getDataReportNDTUyThac (báo cáo NĐT ủy thác gửi UBCK).
 * Thông tin chung (khách/HĐ/lưu ký), I tài sản/nợ, II biến động giá trị danh mục, III danh mục đầu tư, IV bảng kê giao dịch.
 */
@Injectable()
export class TcamPl5Report implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.pl5',
    code: 'Q17',
    fund: 'TCAM-QLDM',
    title: 'TCAM – PL5 NĐT ủy thác (UBCK)',
    description:
      'Port getDataReportNDTUyThac đầy đủ (I–IV): Bravo ngoại bảng / XNT CK / đánh giá DM / bảng kê chứng từ + danh mục CP Bravo/Flex, CB factors, số dư tiền, khách/HĐ (Mongo finsupport); tên lưu ký từ cấu hình tcam_custodian_names.',
    legacyRoutes: ['GET /tcam/report/pl5'],
    params: [
      P_DATE,
      { key: 'customerCode', label: 'Mã khách hàng', type: 'text', required: true },
      { key: 'customerId', label: 'Mã khách Bravo (CustomerId)', type: 'text', required: true },
      { key: 'clientId', label: 'Tài khoản (client_id)', type: 'text', required: true },
      { key: 'docNo', label: 'Số hợp đồng', type: 'text', required: true },
    ],
    exports: ['xlsx'],
    sources: ['BRAVO', 'FINSUPPORT'],
  };
  constructor(
    @Inject(BRAVO_READ_PORT) private readonly bravo: BravoReadPort,
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
    private readonly wd: WorkingDays,
    @InjectModel(TCAM_CUSTODIAN_MODEL) private readonly custodians: Model<TcamCustodianNameDoc>,
  ) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const customerId = String(params.customerId ?? '').trim();
    const clientId = String(params.clientId ?? '').trim();
    const docNo = String(params.docNo ?? '').trim();
    const customerCode = String(params.customerCode ?? '').trim();
    if (!customerCode || !customerId || !clientId || !docNo)
      throw new ReportParamError('Thiếu customerCode / customerId / clientId / docNo');
    const [y, m, d] = date.iso.split('-').map(Number) as [number, number, number];
    const fDate = iso(y, m - 1, 1);
    const tDate = date.iso;
    const fDatePre = iso(y, m - 2, 1);
    const tDatePre = iso(y, m - 1, 0);
    const tDatePre2 = iso(y, m - 2, 0);
    const lastPreYear = `${y - 1}-12-31`;
    const dates = Array.from({ length: d }, (_, i) => iso(y, m - 1, i + 1));
    const [busCur, busPre] = await Promise.all([
      this.wd.recentOnOrBefore(date),
      this.wd.recentOnOrBefore(BusinessDate.parse(tDatePre)),
    ]);
    const busPrePre = await this.wd.recentOnOrBefore(BusinessDate.parse(tDatePre2));
    const [customer, productType, cbCur, cbPre, bCur, fCur, bPre, fPre, bPrePre, fPrePre] = await Promise.all([
      this.fs.findCustomer(customerCode),
      this.fs.findTcamContractProductType(customerCode, docNo),
      this.fs.findCbFactorDetailsByClient(clientId, date.toDateInt()),
      this.fs.findCbFactorDetailsByClient(clientId, BusinessDate.parse(tDatePre).toDateInt()),
      this.fs.listBravoStockPortfolio(busCur.toDateInt(), customerCode),
      this.fs.listFlexStockPortfolio(busCur.toDateInt(), { customerCode }),
      this.fs.listBravoStockPortfolio(busPre.toDateInt(), customerCode),
      this.fs.listFlexStockPortfolio(busPre.toDateInt(), { customerCode }),
      this.fs.listBravoStockPortfolio(busPrePre.toDateInt(), customerCode),
      this.fs.listFlexStockPortfolio(busPrePre.toDateInt(), { customerCode }),
    ]);
    if (!customer) throw new ReportParamError(`Không tìm thấy khách hàng ${customerCode}`);
    const priceMap = async (dateInt: number, codes: string[]) =>
      new Map(
        (codes.length ? await this.fs.listClosePrices(dateInt, codes) : []).map(
          (p) => [p.ticker, new Decimal(p.close)] as const,
        ),
      );
    const codesOf = (b: readonly { itemCode: string }[], f: readonly { symbol: string }[]) => [
      ...b.map((x) => x.itemCode),
      ...f.map((x) => x.symbol),
    ];
    const [pxCur, pxPre] = await Promise.all([
      priceMap(busCur.toDateInt(), codesOf(bCur, fCur)),
      priceMap(busPre.toDateInt(), codesOf(bPre, fPre)),
    ]);
    // portfolio kỳ này: tồn đầu = cuối tháng trước; portfolio kỳ trước (gọi với ngày cuối tháng trước): tồn đầu = cuối tháng trước nữa
    const portfolio = pl5Portfolio(bCur, fCur, bPre, fPre, pxCur);
    const portfolioPre = pl5Portfolio(bPre, fPre, bPrePre, fPrePre, pxPre);
    const isFlex = FLEX_CUSTOMERS.has(customerCode);
    // finsupport getCBfactors: khách Flex → chi tiết OD/HC không có ExpenseCatgCode/accountCode ⇒ mọi tra cứu = 0
    const cb = isFlex ? EMPTY_CB : (cbCur ?? EMPTY_CB);
    const cbP = isFlex ? EMPTY_CB : (cbPre ?? EMPTY_CB);
    const custodian = productType ? await this.custodians.findOne({ productType }).lean() : null;
    const nb = (fromDate: string, toDate: string) =>
      this.bravo.runReport('CanDoiTaiKhoanNgoaiBangRaw', { fromDate, toDate, customerId });
    const xnt = (fromDate: string, toDate: string) =>
      this.bravo.runReport('TongHopNhapXuatTonCK', { fromDate, toDate, customerId });
    const dg = (toDate: string) => this.bravo.runReport('InventoryReportByWarehouseCK', { toDate, customerId });
    const [cash, nbCur, nbPre, xCur, xPre, xYtd, dCur, dPre1, dPre2, dPreYear, bangKe] = await Promise.all([
      this.fs.listTcamCustomerCashBalances(clientId, [busCur.toDateInt(), busPre.toDateInt()]),
      nb(fDate, tDate),
      nb(fDatePre, tDatePre),
      xnt(fDate, tDate),
      xnt(fDatePre, tDatePre),
      xnt(`${y}-01-01`, tDate),
      dg(tDate),
      dg(tDatePre),
      dg(tDatePre2),
      dg(lastPreYear),
      Promise.all(dates.map((x) => this.bravo.runReport('BangKeChungTu', { fromDate: x, toDate: x, customerId }))),
    ]);
    const t2 = pl5TableII({
      nb: nbCur,
      nbPre,
      docNo,
      xnt: xCur,
      xntPre: xPre,
      xntYtd: xYtd,
      dg: dCur,
      dgPre1: dPre1,
      dgPre2: dPre2,
      dgPreYear: dPreYear,
    });
    const rowsII: ReportRow[] = PL5_TABLE_II_KEYS.map(([key, label]) => {
      const t = t2[key];
      return {
        key,
        label,
        trong_ky: t ? t.trong_ky.toFixed() : '0',
        ky_truoc: t ? t.ky_truoc.toFixed() : '0',
        luy_ke: t ? t.luy_ke.toFixed() : '0',
      };
    });
    const rowsIV: ReportRow[] = pl5TableIV(bangKe).map((r) => ({
      docDate: s(r.DocDate),
      docNo: s(r.DocNo),
      type: r.Type,
      itemCode: s(r.ItemCode),
      quantity: s(r.Quantity),
      unitPrice: s(r.UnitPrice ?? r.UnitCost),
      amount: s(r.Amount),
    }));
    const cashDep = pl5CashDeposit(cash);
    const t1 = pl5TableI(portfolio, portfolioPre, cashDep, cb, cbP);
    const t3 = pl5TableIII(portfolio, t1.totalStockCurr, cashDep.trong_ky, cb, cbP);
    const warnings: string[] = [];
    if (productType && !custodian)
      warnings.push(`Chưa cấu hình tên lưu ký cho product_type ${productType} (tcam_custodian_names)`);
    const info: ReportRow[] = [
      { key: 'bank', value: custodian?.name ?? '' },
      { key: 'investorName', value: customer.customerName },
      { key: 'account', value: clientId },
      { key: 'bankAccountNo', value: customer.bankAccountNo ?? '' },
      { key: 'docNo', value: pl5ContractName(docNo) },
      { key: 'reportDate', value: ddmmyyyy(date.iso) },
      { key: 'createDate', value: ddmmyyyy(ctx.clock.today.iso) },
      { key: 'month', value: String(m).padStart(2, '0') },
      { key: 'year', value: String(y) },
    ];
    const rowsI: ReportRow[] = PL5_TABLE_I_KEYS.map(([key, label]) => {
      const t = t1.rows[key];
      return { key, label, trong_ky: t ? t.trong_ky.toFixed() : '0', ky_truoc: t ? t.ky_truoc.toFixed() : '0' };
    });
    const opt = (v: Decimal | null) => (v === null ? '' : v.toFixed());
    const rowsStock: ReportRow[] = portfolio.map((h) => ({
      itemCode: h.itemCode,
      itemName: h.itemName,
      itemGroupCode: h.itemGroupCode,
      stockExchangeCode: h.stockExchangeCode,
      openInventory: opt(h.openInventory),
      closeInventory: h.closeInventory.toFixed(),
      closeUnitCost: h.closeUnitCost.toFixed(),
      marketPrice: h.marketPrice.toFixed(),
      marketAmount: h.marketAmount.toFixed(),
      preMarketAmount: (t1.preMarket.get(h.itemCode) ?? new Decimal(0)).toFixed(),
    }));
    const rowsIII: ReportRow[] = t3.summary.map((r) => ({
      key: r.key,
      label: r.label,
      closeInventory: opt(r.closeInventory),
      value: r.value.toFixed(),
      ratio: r.ratio,
    }));
    const rowsIIIDetail: ReportRow[] = t3.holdings.map((x) => ({
      group: x.group,
      itemCode: x.holding.itemCode,
      itemName: x.holding.itemName,
      closeInventory: x.holding.closeInventory.toFixed(),
      marketPrice: x.holding.marketPrice.toFixed(),
      marketAmount: x.holding.marketAmount.toFixed(),
      ratio: x.ratio,
    }));
    return result(
      this.definition,
      { date: date.iso, customerCode, customerId, clientId, docNo, month: String(m).padStart(2, '0'), year: String(y) },
      [
        { key: 'info', title: 'Thông tin chung', columns: [col('key', 'Trường'), col('value', 'Giá trị')], rows: info },
        {
          key: 'tableI',
          title: 'I. Tài sản và nợ',
          columns: [
            col('key', 'Mã'),
            col('label', 'Chỉ tiêu'),
            col('trong_ky', 'Kỳ này', 'decimal', 0),
            col('ky_truoc', 'Kỳ trước', 'decimal', 0),
          ],
          rows: rowsI,
        },
        {
          key: 'tableIStocks',
          title: 'I. Chi tiết cổ phiếu (coPhieuDetail)',
          columns: [
            col('itemCode', 'Mã CK'),
            col('itemName', 'Tên'),
            col('itemGroupCode', 'Nhóm'),
            col('stockExchangeCode', 'Sàn'),
            col('openInventory', 'Tồn đầu', 'decimal', 0),
            col('closeInventory', 'Tồn cuối', 'decimal', 0),
            col('closeUnitCost', 'Giá vốn', 'decimal', 0),
            col('marketPrice', 'Giá TT', 'decimal', 0),
            col('marketAmount', 'Giá trị TT', 'decimal', 0),
            col('preMarketAmount', 'GT TT kỳ trước', 'decimal', 0),
          ],
          rows: rowsStock,
        },
        {
          key: 'tableII',
          title: 'II. Biến động giá trị danh mục',
          columns: [
            col('key', 'Mã'),
            col('label', 'Chỉ tiêu'),
            col('trong_ky', 'Kỳ này', 'decimal', 0),
            col('ky_truoc', 'Kỳ trước', 'decimal', 0),
            col('luy_ke', 'Lũy kế năm', 'decimal', 0),
          ],
          rows: rowsII,
        },
        {
          key: 'tableIII',
          title: 'III. Danh mục đầu tư',
          columns: [
            col('key', 'Mã'),
            col('label', 'Chỉ tiêu'),
            col('closeInventory', 'Số lượng', 'decimal', 0),
            col('value', 'Giá trị', 'decimal', 0),
            col('ratio', 'Tỷ trọng', 'decimal', 4),
          ],
          rows: rowsIII,
        },
        {
          key: 'tableIIIDetail',
          title: 'III. Chi tiết cổ phiếu',
          columns: [
            col('group', 'Nhóm'),
            col('itemCode', 'Mã CK'),
            col('itemName', 'Tên'),
            col('closeInventory', 'Số lượng', 'decimal', 0),
            col('marketPrice', 'Giá TT', 'decimal', 0),
            col('marketAmount', 'Giá trị TT', 'decimal', 0),
            col('ratio', 'Tỷ trọng', 'decimal', 4),
          ],
          rows: rowsIIIDetail,
        },
        {
          key: 'tableIV',
          title: 'IV. Bảng kê giao dịch',
          columns: [
            col('docDate', 'Ngày CT'),
            col('docNo', 'Số CT'),
            col('type', 'Loại'),
            col('itemCode', 'Mã CK'),
            col('quantity', 'KL', 'decimal', 0),
            col('unitPrice', 'Giá', 'decimal', 0),
            col('amount', 'Giá trị', 'decimal', 0),
          ],
          rows: rowsIV,
        },
      ],
      {
        notes: [
          'CP chưa niêm yết (CPCY) định giá 10.000đ/CP như finsupport',
          'Khách Flex (SPECIAL_CUSTOMER_CODE): CB factors không có mã khoản mục ⇒ phải thu/trả = 0 như finsupport',
          'Tiền gửi / CB factors theo đúng ngày (CB) và ngày làm việc gần nhất (tiền, danh mục)',
        ],
        warnings,
      },
    );
  }
}
