import { existsSync } from 'node:fs';
import { BusinessDate } from '@fundcore/kernel';
import { Test } from '@nestjs/testing';
import ExcelJS from 'exceljs';
import mongoose from 'mongoose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type AuthUser,
  BRAVO_READ_PORT,
  type BravoReportName,
  type BravoVsdTrade,
  FLEX_REPORT_PORT,
  FundcoreCoreModule,
  MISA_READ_PORT,
  ReportingFacade,
  type ReportResult,
} from '../src';
import { generateHTMLWithCharts } from '../src/reporting/infra/export/tcam-customer-report.legacy';
import { loadTextTemplate, TEMPLATES } from '../src/reporting/infra/export/templates';
import { BRAVO_TCAM_REPORTS } from './fixtures/bravo-tcam';
import { seedFinsupportTcam } from './fixtures/finsupport-tcam';
import { migrateUp } from './support/migrate';
import { startReplSet } from './support/mongo';

let stop: () => Promise<void>;
let close: () => Promise<void>;
let reports: ReportingFacade;
const admin: AuthUser = { id: 'admin', email: 'admin@example.test', roles: ['admin'], funds: ['*'] };
const staff: AuthUser = { id: 'nv1', email: 'nv1@example.test', roles: ['ops'], funds: ['*'] };
const stranger: AuthUser = { id: 'x', email: 'x@example.test', roles: ['viewer'], funds: ['*'] };
const today = BusinessDate.parse('2026-12-03');

beforeAll(async () => {
  const rs = await startReplSet();
  stop = rs.stop;
  await migrateUp(rs.uri);
  const legacyUri = rs.uri.replace('/fundcore_test', '/finsupport_fixture');
  const conn = await mongoose.createConnection(legacyUri).asPromise();
  if (!conn.db) throw new Error('no db');
  await seedFinsupportTcam(conn.db);
  await conn.close();
  Object.assign(process.env, {
    MONGODB_URI: rs.uri,
    NODE_ENV: 'test',
    FINSUPPORT_MODE: 'mongo',
    FINSUPPORT_MONGODB_URI: legacyUri,
    FINSUPPORT_LEGACY_TZ: 'Asia/Ho_Chi_Minh',
    FLEX_MODE: 'http',
    FLEX_API_URL: 'http://flex.test',
    FLEX_TRADE_CUSTODY_ACCOUNT: 'TKFLEX',
    FLEX_CUSTODY_ACCOUNTS: 'TKFLEX,TK001',
  });
  const trades: BravoVsdTrade[] = [
    {
      transDate: '2026-09-02',
      paymentDate: '2026-09-04',
      itemCode: 'AAA',
      quantity: '1000',
      unitCost: '30000',
      amount: '30000000',
      paymentAmount: '30000000',
      securityCode: 'VND',
    },
    {
      transDate: '2026-09-03',
      paymentDate: '2026-09-05',
      itemCode: 'BBB',
      quantity: '2000',
      unitCost: '35000',
      amount: '70000000',
      paymentAmount: '70000000',
      securityCode: 'TCSC',
    },
  ];
  const fakeBravo = {
    system: 'BRAVO',
    getVsdTrades: async () => trades,
    runReport: async (name: BravoReportName) => BRAVO_TCAM_REPORTS[name],
  };
  const fakeFlex = {
    system: 'FLEX',
    aggregate: async (key: string) => {
      if (key === 'ROD0040')
        return [
          {
            ItemCode: 'CCC',
            ItemName: 'Cổ phiếu CCC',
            ReceiptQuantity: 10,
            ReceiptAmount: 100_000,
            DeliveryQuantity: 5,
            Amount2: 55_000,
            FeeBuy: 150,
            FeeSell: 80,
            taxSellAMT: 55,
          },
        ];
      if (key === 'RCI1020') return [{ taxTNCNCoTuc: 42 }];
      return [];
    },
  };
  const fakeMisa = {
    system: 'MISA',
    getGeneralJournal: async () => [],
    getTrialBalance: async () => [],
    getInventorySummary: async () => [],
    runReport: async (name: string) => {
      if (name === 'CanDoiTaiKhoan')
        return [
          { AccountNumber: '112', ClosingDebitAmount: 1_000_000 },
          { AccountNumber: '1281', ClosingDebitAmount: 500_000 },
          { AccountNumber: '121114', ClosingDebitAmount: 50_000 },
          { AccountNumber: '3371', ClosingCreditAmount: 10_000 },
        ];
      if (name === 'SoNhatKyChung')
        return [
          {
            AccountNumber: '13182',
            CorrespondingAccountNumber: '5111',
            JournalMemo: 'co tuc AAA',
            DebitAmount: 100_000,
          },
          { AccountNumber: '11211', CorrespondingAccountNumber: '13182', JournalMemo: 'nhan AAA', DebitAmount: 40_000 },
        ];
      if (name === 'TongHopKho')
        return [
          {
            InventoryItemCode: 'AAA',
            InventoryItemName: 'AAA',
            ClosingQuantity: 100,
            ClosingAmount: 1_000_000,
            InwardAmount: 200_000,
            OutwardAmount: 50_000,
            MarketAmount: 1_200_000,
          },
        ];
      return [];
    },
  };
  const mod = await Test.createTestingModule({ imports: [FundcoreCoreModule.forRoot()] })
    .overrideProvider(BRAVO_READ_PORT)
    .useValue(fakeBravo)
    .overrideProvider(FLEX_REPORT_PORT)
    .useValue(fakeFlex)
    .overrideProvider(MISA_READ_PORT)
    .useValue(fakeMisa)
    .compile();
  const app = await mod.init();
  close = () => app.close();
  reports = app.get(ReportingFacade);
});

afterAll(async () => {
  await close?.();
  await stop?.();
});

const rowsOf = (r: ReportResult, key = 'summary') => r.tables.find((t) => t.key === key)?.rows ?? [];
const vnd = (s: unknown) => Math.round(Number(s)); // chỉ để so sánh trong test

describe('reporting TCAM-QLDM qua FinsupportMongoAdapter (fixture ẩn danh)', () => {
  it('catalog có Q2–Q4', () => {
    expect(reports.catalog().map((d) => d.code)).toEqual(expect.arrayContaining(['Q2', 'Q3', 'Q4']));
  });

  it('Q2 phí theo ngày: KH001 khớp golden và số finsupport đã lưu', async () => {
    const r = await reports.run('tcam.fees', { date: '30/06/2026' }, admin, { today });
    const kh1 = rowsOf(r).find((x) => x.customerCode === 'KH001');
    expect(vnd(kh1?.totalFee)).toBe(49515068);
    expect(vnd(kh1?.diffTotalFee)).toBe(0);
    expect(rowsOf(r).some((x) => x.customerCode === 'KH009')).toBe(false);
  });

  it('Q2 có dòng VonKyMoi sau chốt sổ (HĐ gia hạn) và chi tiết dòng vốn', async () => {
    const r = await reports.run('tcam.fees', { date: '2026-09-30', customerCode: 'KH002' }, admin, { today });
    const lines = rowsOf(r, 'lines');
    expect(lines[0]?.expenseCode).toBe('VonKyMoi');
    expect(lines[0]?.amount).toBe('1100000000');
    expect(lines[0]?.docDate).toBe('2026-07-01');
    expect(lines.map((l) => l.expenseCode)).toEqual(['VonKyMoi', 'NB102']);
    const s = rowsOf(r)[0];
    expect(s?.totalDeposit).toBe('1150000000');
  });

  it('Q3 phí giả định: tính đến ngày dự kiến kết thúc HĐ', async () => {
    const r = await reports.run('tcam.presumed-fees', { date: '2026-06-30', customerCode: 'KH001' }, admin, { today });
    const lines = rowsOf(r, 'lines');
    expect(lines[0]?.countDays).toBe(361); // 05/01 -> 31/12 + 1
    expect(String(lines[0]?.profitHope)).toMatch(/^\d+$/); // làm tròn từng dòng
  });

  it('Q4 phí chốt sổ: cộng NB607 cùng ngày, NB101 tổng hợp, NAV mới', async () => {
    const r = await reports.run('tcam.fee-qldm', { date: '2026-09-30', customerCode: 'KH002' }, admin, { today });
    const s = rowsOf(r)[0];
    expect(s?.nav).toBe('1182000000');
    expect(s?.nb607).toBe('2000000');
    expect(s?.lastSubmitDate).toBe('2026-06-30');
    expect(
      rowsOf(r, 'lines')
        .map((l) => l.expenseCode)
        .sort(),
    ).toEqual(['NB101', 'NB102']);
    expect(Number(s?.newNav)).toBeLessThan(1_182_000_000);
  });

  it('phạm vi truy cập: GroupAccess; danh sách rỗng => không thấy ai (khác finsupport, có chủ đích)', async () => {
    const asStaff = await reports.run('tcam.fees', { date: '2026-09-30' }, staff, { today });
    expect(rowsOf(asStaff).map((x) => x.customerCode)).toEqual(['KH002']);
    const asStranger = await reports.run('tcam.fees', { date: '2026-09-30' }, stranger, { today });
    expect(rowsOf(asStranger)).toHaveLength(0);
  });

  it('xuất Excel chung', async () => {
    const f = await reports.export('tcam.fees', 'xlsx', { date: '2026-06-30' }, admin, { today });
    expect(f.filename).toMatch(/\.xlsx$/);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(f.body as unknown as ArrayBuffer);
    expect(wb.worksheets.length).toBeGreaterThan(0);
  });

  it('Q1 danh mục: vốn + snapshot + TWR từ đầu HĐ', async () => {
    const r = await reports.run('tcam.danh-muc', { date: '2026-09-30', category: 'all' }, admin, { today });
    const kh2 = rowsOf(r).find((x) => x.customerCode === 'KH002');
    expect(kh2?.contractHWM).toBe('1100000000');
    expect(kh2?.currentCapital).toBe('1150000000');
    expect(kh2?.nav).toBe('1180000000');
    expect(Number(kh2?.twr)).toBeCloseTo(0.1, 10);
    const kh1 = rowsOf(r).find((x) => x.customerCode === 'KH001');
    expect(kh1?.contractHWM).toBe('1000000000');
    expect(kh1?.commitedCapital).toBe('1000000000');
    expect(Number(kh1?.twr)).toBeCloseTo(0.3, 10);
  });

  it('Q5 NAV, Q6 TWR, Q7 vốn hiện tại, Q8 dòng tiền', async () => {
    const navs = await reports.run('tcam.navs', { date: '2026-09-30' }, admin, { today });
    expect(rowsOf(navs, 'navs').map((x) => x.customerCode)).toEqual(['KH002']);
    const twr = await reports.run('tcam.twr', { clientId: 'TK002', toDate: '2026-09-30' }, admin, { today });
    const last = rowsOf(twr, 'twr').at(-1);
    expect(last?.vnindexRaw).toBe('1313');
    expect(last?.prevVnindexRaw).toBe('1300');
    const cap = await reports.run('tcam.current-capital', { fromDate: '2026-09-01', toDate: '2026-09-30' }, admin, {
      today,
    });
    expect(rowsOf(cap, 'capital').map((x) => x.total)).toEqual(['2150000000', '2150000000.5']);
    const cf = await reports.run('tcam.cashflow', { fromDate: '2026-01-01' }, admin, { today });
    expect(rowsOf(cf, 'cashflow').map((x) => x.expenseCatgCode)).toEqual(['NB101', 'NB102']);
    const cfStranger = await reports.run('tcam.cashflow', {}, stranger, { today });
    expect(cfStranger.tables).toHaveLength(0);
  });

  it('Q9 thống kê GD CTCK + Excel theo template finsupport', async () => {
    const r = await reports.run('tcam.total-transvalue', { fromDate: '2026-09-01', toDate: '2026-09-30' }, admin, {
      today,
    });
    expect(rowsOf(r).map((x) => [x.securityCode, x.status])).toEqual([
      ['VND', '-'],
      ['TCSC', 'CẢNH BÁO VƯỢT CTY CÓ LIÊN QUAN'],
    ]);
    const f = await reports.export(
      'tcam.total-transvalue',
      'xlsx',
      { fromDate: '2026-09-01', toDate: '2026-09-30' },
      admin,
      { today },
    );
    expect(f.filename).toBe('TCAM_QLDM_THỐNG KÊ GIAO DỊCH NGÀY 2026-09-30.xlsx');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(f.body as unknown as ArrayBuffer);
    const tk = wb.getWorksheet('Thong ke');
    expect(tk?.getRow(2).getCell(1).value).toBe('VND');
    expect(tk?.getRow(4).getCell(1).value).toBe('TỔNG');
    expect(tk?.getRow(4).getCell(2).value).toBe(100000000);
    expect(wb.getWorksheet('Detail')?.getCell('A1').value).toBe('THỐNG KÊ GIAO DỊCH CÁC CÔNG TY CHỨNG KHOÁN  NĂM 2026');
    expect(wb.getWorksheet('Detail')?.getCell('F5').value).toBe(100000000);
  });

  it('Q10 PCRT: số KH đầu/cuối kỳ, tăng/giảm, GD > 400 triệu + Excel template', async () => {
    const params = { fromDate: '2026-01-01', toDate: '2026-09-30', strValue: '3' };
    const r = await reports.run('tcam.pcrt', params, admin, { today });
    const total = rowsOf(r, 'summary').find((x) => x.label === 'TOTAL');
    expect(total).toMatchObject({ pre: 1, increase: 2, decrease: 1, curr: 2, ratio: '1' });
    expect(rowsOf(r, 'summary')[5]).toMatchObject({ pre: 1, curr: 2 }); // tổ chức nước ngoài
    expect(rowsOf(r, 'increase').map((x) => x.docNo)).toEqual(['HD001', 'HD002B']);
    expect(rowsOf(r, 'decrease').map((x) => x.docNo)).toEqual(['HD002A']);
    expect(rowsOf(r, 'other').map((x) => x.value)).toEqual([1, 3]);
    const denied = await reports.run('tcam.pcrt', params, stranger, { today });
    expect(denied.tables).toHaveLength(0);
    const f = await reports.export('tcam.pcrt', 'xlsx', params, admin, { today });
    expect(f.filename).toBe('20260101_20260930 BC QLDM_PCRT.xlsx');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(f.body as unknown as ArrayBuffer);
    const ws = wb.getWorksheet('BC QLDM_PCRT');
    expect([
      ws?.getCell('B10').value,
      ws?.getCell('C10').value,
      ws?.getCell('D10').value,
      ws?.getCell('E10').value,
    ]).toEqual([1, 2, 1, 2]);
    expect(ws?.getCell('F9').value).toBe(1);
    expect([ws?.getCell('B12').value, ws?.getCell('B13').value]).toEqual([1, 3]);
    expect(ws?.getCell('A1').value).toBe('Kỳ báo cáo từ 01/01/2026 đến 30/09/2026');
  });

  it('Q11 Pro.trade: giá TT, lãi/lỗ chưa/đã thực hiện, cổ tức, mã đã bán hết + Excel template', async () => {
    const r = await reports.run('tcam.pro-trade', { date: '2026-09-30' }, admin, { today });
    const rows = rowsOf(r, 'portfolio');
    expect(rows.map((x) => x.symbol)).toEqual(['AAA', 'BBB', 'TCGF', 'TOTAL']);
    expect(rows[0]).toMatchObject({
      marketPrice: '12000',
      unrealized: '1400000',
      realized: '130000',
      deliveryAmount: '1100000',
      index: 'HNX',
    });
    expect(rows[1]).toMatchObject({ realized: '300000', index: 'HOSE', closeInventory: '0' });
    expect(rows[2]).toMatchObject({
      marketPrice: '11000.46',
      closeUnitCost: '10500.56',
      unrealized: '49990',
      deliveryAmount: null,
    });
    expect(rows[3]).toMatchObject({
      unrealized: '1449990',
      realized: '430000',
      accumulated: '1879990',
      deliveryAmount: '1100000',
    });
    expect(r.warnings.length).toBe(1);
    const months = rowsOf(r, 'realized');
    expect(months).toHaveLength(10);
    expect(months[0]).toEqual({ month: '2026-01-31', realized: '10' });
    expect(months[8]).toEqual({ month: '2026-09-30', realized: '430000' });
    expect(months[9]).toEqual({ month: 'Accumulated P&L', realized: '90' });
    expect((await reports.run('tcam.pro-trade', { date: '2026-09-30' }, stranger, { today })).tables).toHaveLength(0);
    const f = await reports.export('tcam.pro-trade', 'xlsx', { date: '2026-09-30' }, admin, { today });
    expect(f.filename).toBe('TCAM.Pro.Trade - Daily Report Sep 30 2026.xlsx');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(f.body as unknown as ArrayBuffer);
    const ws = wb.getWorksheet('Sep 30, 2026');
    expect(ws?.getCell('A2').value).toBe('As at Sep 30, 2026');
    expect([ws?.getCell('A6').value, ws?.getCell('N6').value, ws?.getCell('O6').value]).toEqual([
      'AAA',
      12000,
      1400000,
    ]);
    expect([ws?.getCell('A9').value, ws?.getCell('Q9').value]).toEqual(['TOTAL', 1879990]);
    expect(ws?.getCell('P12').value).toBe('Realized P&L'); // nhãn template bị đẩy xuống
    expect(ws?.getCell('P13').value).toBe(10);
    expect([ws?.getCell('O22').value, ws?.getCell('P22').value]).toEqual(['Accumulated P&L', 90]);
  });

  it('Q12 báo cáo khách hàng: danh mục, phải trả nhập tay, TWR lũy kế', async () => {
    const params = { clientId: 'TK002', date: '2026-09-30' };
    const r = await reports.run('tcam.customer-report', params, admin, { today });
    const p = rowsOf(r, 'portfolio');
    expect(p[0]).toMatchObject({ itemCode: 'AAA', marketAmount: '12000000', pl: '2000000', plPct: '20' });
    expect(p.map((x) => x.itemCode)).toEqual(['AAA', 'Tổng']); // ZZZ đã bán hết (KL 0) bị lọc như finsupport
    expect(rowsOf(r, 'cash').some((x) => x.label === '  Phí lưu ký (nhập tay)' && x.amount === '-1000')).toBe(true);
    const twr = rowsOf(r, 'twr');
    expect(twr.map((x) => x.twr)).toEqual(['1.1', '3.641']);
    expect(twr.at(-1)?.interest).toBe('0.06');
    const sum = rowsOf(r, 'summary');
    expect(sum.find((x) => x.key === 'tsslLuyKeNav')?.value).toBe('364.1');
    expect((await reports.run('tcam.customer-report', params, stranger, { today })).tables).toHaveLength(0);
    // template HTML finsupport: điền đủ placeholder, có dữ liệu khách + 4 biểu đồ
    const html = await generateHTMLWithCharts(
      JSON.parse(r.meta?.pdfData ?? '{}'),
      loadTextTemplate(TEMPLATES.tcamCustomerReportVi),
    );
    expect(html).toContain('Khách hàng Hai');
    expect(html).toContain('TK002');
    expect(html).not.toMatch(/\{\{[A-Z_]+\}\}/);
    expect(html.match(/new Chart\(/g)?.length).toBe(4);
  });

  it('Q13 danh mục theo nhóm (Bravo + Flex, lọc phạm vi) và Q14 phải thu/trả + số dư tiền', async () => {
    const g = await reports.run('tcam.group-portfolio', { date: '2026-09-30' }, admin, { today });
    expect(rowsOf(g, 'portfolio').map((x) => [x.clientId, x.itemCode, x.marketAmount])).toEqual([
      ['TK002', 'AAA', '12000000'],
      ['TK010', 'AAA', '120000'],
    ]);
    expect(
      rowsOf(await reports.run('tcam.group-portfolio', { date: '2026-09-30' }, stranger, { today }), 'portfolio'),
    ).toHaveLength(0);
    const cb = await reports.run('tcam.cbfactors', { date: '2026-09-30' }, admin, { today });
    expect(rowsOf(cb, 'cbfactors')).toEqual([
      { clientId: 'TK002', customerCode: 'KH002', customerName: 'Khách hàng Hai', phaiThu: '0', phaiTra: '2000000' },
    ]);
    expect(rowsOf(cb, 'details')[0]).toMatchObject({ kind: 'Phải trả', amount: '2000000' });
    expect(rowsOf(cb, 'cash').find((x) => x.clientId === 'TK002')?.amount).toBe('5000000');
    expect(
      rowsOf(await reports.run('tcam.cbfactors', { date: '2026-09-30' }, stranger, { today }), 'cbfactors'),
    ).toHaveLength(0);
  });

  it('Q15 tổng hợp đầu tư KH: NAV đầu kỳ = chốt sổ gần nhất, lợi nhuận, VNINDEX', async () => {
    const r = await reports.run('tcam.investment-summary', { clientId: 'TK002', date: '2026-09-30' }, admin, { today });
    const v = Object.fromEntries(rowsOf(r).map((x) => [x.key, x.value]));
    expect(v).toMatchObject({
      navDauKy: '1100000000.4',
      navKyTruoc: '0',
      navKyNay: '1180000000',
      loiNhuanLuyKe: '79999999.6',
      vnindexKyNay: '1313',
      vnindexKyTruoc: '1300',
      vnindexDauKy: null,
    });
    expect(
      (await reports.run('tcam.investment-summary', { clientId: 'TK002' }, stranger, { today })).tables,
    ).toHaveLength(0);
  });

  it('Q20 tổng quan KH theo năm + NAV theo tháng (chỉ admin)', async () => {
    const o = await reports.run('tcam.customer-overview', { year: '2026' }, admin, { today });
    expect(rowsOf(o).map((x) => x.value)).toEqual(['1150000100', '1050000000', 2]);
    expect((await reports.run('tcam.customer-overview', { year: '2026' }, stranger, { today })).tables).toHaveLength(0);
    const n = await reports.run('tcam.nav-by-month', { year: '2026', month: '9' }, admin, { today });
    expect(rowsOf(n, 'navs').map((x) => [x.customerCode, x.nav])).toEqual([['KH002', '1180000000']]);
    expect(
      rowsOf(await reports.run('tcam.nav-by-month', { year: '2026', month: '2' }, admin, { today }), 'navs'),
    ).toHaveLength(0);
  });

  const browser = [
    '/usr/bin/google-chrome',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    process.env.PDF_BROWSER_PATH ?? '',
  ].some((p) => p && existsSync(p));
  it.runIf(browser)('xuất PDF qua puppeteer-core + browser hệ thống', async () => {
    const f = await reports.export('tcam.fee-qldm', 'pdf', { date: '2026-09-30' }, admin, { today });
    expect(f.body.subarray(0, 5).toString()).toBe('%PDF-');
    const c = await reports.export('tcam.customer-report', 'pdf', { clientId: 'TK002', date: '2026-09-30' }, admin, {
      today,
    });
    expect(c.body.subarray(0, 5).toString()).toBe('%PDF-');
    expect(c.filename).toBe('Khách hàng Hai_20260930.pdf');
  });
  it('Q16 trade summary: Bravo + Flex (TKFLEX) và Bravo-only', async () => {
    const all = await reports.run('tcam.trade-summary', { fromDate: '2026-09-01', toDate: '2026-09-30' }, admin, today);
    const sum = rowsOf(all, 'summary');
    const by = (k: string) => sum.find((r) => r.key === k)?.value;
    // Bravo buy 1_000_000 + Flex buy 100_000
    expect(vnd(by('buyTotalAmount'))).toBe(1_100_000);
    expect(vnd(by('sellTotalAmount'))).toBe(655_000); // 600_000 + 55_000
    expect(vnd(by('feeBrokerBuy'))).toBe(3_150); // 3000 + 150
    expect(vnd(by('taxTNCNCoTuc'))).toBe(800); // off-balance ghi đè Flex (42) trong mode all
    const flexOnly = await reports.run(
      'tcam.trade-summary',
      { fromDate: '2026-09-01', toDate: '2026-09-30', custodycd: 'TKFLEX' },
      admin,
      today,
    );
    expect(vnd(rowsOf(flexOnly, 'summary').find((r) => r.key === 'buyTotalAmount')?.value)).toBe(100_000);
    expect(vnd(rowsOf(flexOnly, 'summary').find((r) => r.key === 'taxTNCNCoTuc')?.value)).toBe(42);
    const bravoOnly = await reports.run(
      'tcam.trade-summary',
      { fromDate: '2026-09-01', toDate: '2026-09-30', custodycd: 'TK002' },
      admin,
      today,
    );
    expect(vnd(rowsOf(bravoOnly, 'summary').find((r) => r.key === 'feeBrokerBuy')?.value)).toBe(3_000);
    expect(vnd(rowsOf(bravoOnly, 'summary').find((r) => r.key === 'buyAllocationFee')?.value)).toBe(3_000); // 10M * 0.0003
  });
  it('Q20 dinh-ky + period-close status (fundcore own)', async () => {
    const dk = await reports.run('tcam.dinh-ky', { date: '2026-09-30' }, admin, today);
    const meta = rowsOf(dk, 'meta');
    expect(meta.find((r) => r.key === 'doanhThuDuKien')?.value).toBe('50500000'); // 1.5M+9M+40M từ fixture reportData
    expect(Number(meta.find((r) => r.key === 'customersCurrent')?.value)).toBeGreaterThan(0);
    const st = await reports.run(
      'tcam.period-close-status',
      { tabName: 'dinh-ky', periodKey: '2026-09' },
      admin,
      today,
    );
    expect(rowsOf(st, 'status')[0]?.value).toBe('chưa chốt');
  });
  it('Q18 bangke-tncn, Q21 allocation, Q22 mngt-fee KH, Q24 buy-sell/xnt, Q17 PL7', async () => {
    const tncn = await reports.run('tcam.bangke-tncn', { month: '9', year: '2026' }, admin, today);
    expect(tncn.tables[0]?.key).toBe('tncn');
    const alloc = await reports.run('tcam.allocation', { date: '2026-09-30' }, admin, today);
    expect(rowsOf(alloc, 'allocations').length).toBeGreaterThanOrEqual(1);
    const mngt = await reports.run('tcam.mngt-fee-customers', {}, admin, today);
    expect(rowsOf(mngt, 'customers').length).toBeGreaterThanOrEqual(2);
    const bs = await reports.run('tcam.buy-sell', { fromDate: '2026-09-01', toDate: '2026-09-30' }, admin, today);
    expect(rowsOf(bs, 'buySell').length).toBeGreaterThanOrEqual(1);
    const xnt = await reports.run('tcam.xnt', { date: '2026-09-30' }, admin, today);
    expect(xnt.tables[0]?.key).toBe('xnt');
    const pl7 = await reports.run('tcam.pl7', { date: '2026-09-30', productType: 'ALL' }, admin, today);
    expect(rowsOf(pl7, 'customers').length).toBeGreaterThanOrEqual(1);
    expect(rowsOf(pl7, 'summary').find((r) => r.key === 'totalCN' || r.key === 'totalTC')).toBeTruthy();
  });
  it('F1 TCIF nav-daily + F8 xnt/pro-trade (Misa fake)', async () => {
    const nav = await reports.run('tcif.nav-daily', { date: '2026-09-30' }, admin, today);
    expect(rowsOf(nav, 'nav').find((r) => r.key === 'tongTSQuanLy')).toBeTruthy();
    expect(vnd(rowsOf(nav, 'nav').find((r) => r.key === 'phaiThuCoTuc')?.value)).toBe(60_000);
    const xnt = await reports.run('tcif.xnt', { date: '2026-09-30' }, admin, today);
    expect(rowsOf(xnt, 'xnt')[0]?.itemCode).toBe('AAA');
    const pt = await reports.run('tcif.pro-trade', { date: '2026-09-30' }, admin, today);
    expect(vnd(rowsOf(pt, 'summary').find((r) => r.key === 'totalEndingCost')?.value)).toBe(1_000_000);
  });
  it('G4/G9 TCGF + Q23 data-check uploads list', async () => {
    const xnt = await reports.run('tcgf.xnt', { fromDate: '2026-09-01', toDate: '2026-09-30' }, admin, today);
    expect(rowsOf(xnt, 'xnt')[0]?.itemCode).toBe('AAA');
    const ccq = await reports.run('tcgf.xnt-ccq', { fromDate: '2026-09-01', toDate: '2026-09-30' }, admin, today);
    expect(rowsOf(ccq, 'ccq').length).toBeGreaterThanOrEqual(1);
    const nav = await reports.run('tcgf.nav-daily', { date: '2026-09-30' }, admin, today);
    expect(rowsOf(nav, 'balance').length).toBeGreaterThanOrEqual(1);
    const dc = await reports.run('tcam.data-check-uploads', {}, admin, today);
    expect(dc.tables[0]?.key).toBe('uploads');
  });
});
