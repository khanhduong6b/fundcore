import { type BusinessDate, Decimal } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import type ExcelJS from 'exceljs';
import {
  BRAVO_READ_PORT,
  type BravoReadPort,
  FINSUPPORT_READ_PORT,
  type FinsupportReadPort,
} from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult, ReportRow } from '../../domain/report-model';
import {
  computeProTrade,
  type ProTradeResult,
  REALIZED_ACCOUNT_PAIRS,
  sumRealizedMonth,
} from '../../domain/tcam/pro-trade';
import { loadTemplate, TEMPLATES, THIN_BORDER, XLSX_CONTENT_TYPE } from '../../infra/export/templates';
import { NUMFMT_MONEY } from '../../infra/export/xlsx.exporter';
import type { ExportedFile, ReportContext, ReportHandler } from '../report-handler';
import { col, parseDate, result } from '../report-kit';
import { P_DATE } from './common';

const pad = (n: number) => String(n).padStart(2, '0');
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const s = (d: Decimal | null) => (d === null ? null : d.toFixed());
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** toLocaleDateString('en-US', {month:'short', day:'2-digit', year:'numeric'}) => "Nov 17, 2025" */
const enDate = (iso: string) => `${MONTHS_EN[Number(iso.slice(5, 7)) - 1]} ${iso.slice(8, 10)}, ${iso.slice(0, 4)}`;

/** Q11 – TCAM Pro.trade daily report (danh mục tự doanh TCAM) */
@Injectable()
export class TcamProTradeReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.pro-trade',
    code: 'Q11',
    fund: 'TCAM-QLDM',
    title: 'TCAM Pro.trade – Daily report',
    description:
      'Port getDataProTrade + downloadReportProTrade: tồn đầu/cuối, mua/bán, giá thị trường, lãi/lỗ chưa/đã thực hiện, lãi/lỗ đã thực hiện theo tháng.',
    legacyRoutes: ['GET /tcam/pro-trade', 'GET /tcam/download/pro-trade'],
    params: [P_DATE],
    exports: ['xlsx', 'pdf'],
    sources: ['BRAVO', 'FINSUPPORT'],
  };
  constructor(
    @Inject(BRAVO_READ_PORT) private readonly bravo: BravoReadPort,
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
  ) {}

  /** Tính Pro.trade TCAM cho ngày (dùng chung với C3 NAV report – summaryPortfolio) */
  async compute(date: BusinessDate): Promise<ProTradeResult> {
    const y = Number(date.iso.slice(0, 4));
    const month = Number(date.iso.slice(5, 7));
    const fDate = `${date.iso.slice(0, 7)}-01`;
    const dateInt = date.toDateInt();
    const months = Array.from({ length: month }, (_, i) => ({
      from: `${y}-${pad(i + 1)}-01`,
      to: `${y}-${pad(i + 1)}-${pad(lastDay(y, i + 1))}`,
    }));
    const saved = await this.fs.listSavedXuatNhapTon(dateInt);
    const [inventory, monthListings, vouchers, inventoryTd, receivables] = await Promise.all([
      saved.length ? saved : this.bravo.runReport('TongHopNhapXuatTon', { fromDate: date.iso, toDate: date.iso }),
      Promise.all(
        months.map((m) =>
          Promise.all(
            REALIZED_ACCOUNT_PAIRS.map((p) =>
              this.bravo.runReport('TransactionListing', {
                fromDate: m.from,
                toDate: m.to,
                debitAccounts: p.debit,
                creditAccounts: p.credit,
              }),
            ),
          ),
        ),
      ),
      this.bravo.runReport('BangKeChungTuTD', { fromDate: fDate, toDate: date.iso }),
      this.bravo.runReport('TongHopNhapXuatTonTD', { fromDate: date.iso, toDate: date.iso }),
      this.bravo.runReport('SoChiTietCongNo', { fromDate: fDate, toDate: date.iso, account: '138811' }),
    ]);
    const symbols = inventory.map((d) => String(d.ItemCode ?? ''));
    const voucherSymbols = vouchers.map((v) => String(v.ItemCode ?? '')).filter((x) => x && !symbols.includes(x));
    const [prices, branches, tcgf] = await Promise.all([
      this.fs.listClosePrices(dateInt, symbols),
      this.fs.listSymbolBranches([...new Set([...symbols, ...voucherSymbols])]),
      symbols.includes('TCGF') ? this.fs.findTcgfUnitNav(dateInt) : Promise.resolve(null),
    ]);
    return computeProTrade({
      inventory,
      vouchers,
      inventoryTd,
      receivables,
      closePrices: new Map(prices.map((p) => [p.ticker, new Decimal(p.close)])),
      branches: new Map(branches.map((b) => [b.symbol, b])),
      tcgfUnitNav: tcgf ? new Decimal(tcgf) : null,
      monthRealized: monthListings.map(sumRealizedMonth),
    });
  }

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    if ((await ctx.scope()).kind !== 'all')
      return result(this.definition, {}, [], { warnings: ['Báo cáo Pro.trade chỉ dành cho admin'] });
    const r = await this.compute(date);
    const y = Number(date.iso.slice(0, 4));
    const months = r.months.map((_, i) => ({ to: `${y}-${pad(i + 1)}-${pad(lastDay(y, i + 1))}` }));
    const rows: ReportRow[] = r.rows.map((x) => ({
      symbol: x.symbol,
      index: x.index,
      branch: x.branch,
      openInventory: s(x.openInventory),
      openAmount: s(x.openAmount),
      openUnitCost: s(x.openUnitCost),
      receiptQuantity: s(x.receiptQuantity),
      receiptAmount: s(x.receiptAmount),
      deliveryQuantity: s(x.deliveryQuantity),
      deliveryAmount: s(x.deliveryAmount),
      closeInventory: s(x.closeInventory),
      closeAmount: s(x.closeAmount),
      closeUnitCost: s(x.closeUnitCost),
      marketPrice: s(x.marketPrice),
      unrealized: s(x.unrealized),
      realized: s(x.realized),
      accumulated: s(x.accumulated),
    }));
    const t = r.totals;
    rows.push({
      symbol: 'TOTAL',
      openInventory: s(t.openInventory),
      openAmount: s(t.openAmount),
      receiptQuantity: s(t.receiptQuantity),
      receiptAmount: s(t.receiptAmount),
      deliveryQuantity: s(t.deliveryQuantity),
      deliveryAmount: s(t.deliveryAmount),
      closeInventory: s(t.closeInventory),
      closeAmount: s(t.closeAmount),
      unrealized: s(t.unrealized),
      realized: s(t.realized),
      accumulated: s(t.accumulated),
    });
    const warnings = r.rows.some((x) => x.deliveryAmount === null)
      ? ['Có mã không có dòng nhập xuất tồn TD: cash in để trống, tổng coi là 0 (finsupport ra NaN)']
      : [];
    return result(
      this.definition,
      { date: date.iso },
      [
        {
          key: 'portfolio',
          title: `As at ${enDate(date.iso)}`,
          columns: [
            col('symbol', 'Mã'),
            col('index', 'Sàn'),
            col('openInventory', 'Volume (đầu)', 'decimal', 0),
            col('openAmount', 'Total cost (đầu)', 'money'),
            col('openUnitCost', 'Avg cost/share (đầu)', 'decimal', 2),
            col('receiptQuantity', 'Vol increase', 'decimal', 0),
            col('receiptAmount', 'Cash out', 'money'),
            col('deliveryQuantity', 'Vol decrease', 'decimal', 0),
            col('deliveryAmount', 'Cash in', 'money'),
            col('closeInventory', 'Volume (cuối)', 'decimal', 0),
            col('closeAmount', 'Total cost (cuối)', 'money'),
            col('closeUnitCost', 'Avg cost/share (cuối)', 'decimal', 2),
            col('marketPrice', 'MP', 'decimal', 2),
            col('unrealized', 'Unrealized P&L', 'money'),
            col('realized', 'Realized P&L', 'money'),
            col('accumulated', 'Accumulated P&L', 'money'),
          ],
          rows,
        },
        {
          key: 'realized',
          title: 'Realized P&L theo tháng',
          columns: [col('month', 'Tháng', 'date'), col('realized', 'Realized P&L', 'money')],
          rows: [
            ...r.months.map((v, i) => ({ month: months[i]?.to ?? null, realized: v.toFixed() })),
            { month: 'Accumulated P&L', realized: r.accumulatedAllMonths.toFixed() },
          ],
        },
      ],
      {
        subtitle: `DAILY REPORT THANH CONG ASSET MANAGEMENT (TCAM) – As at ${enDate(date.iso)}`,
        warnings,
        notes: [
          'D6: Excel dùng cùng công thức màn hình (giá CCQ TCGF/TCIF làm tròn 2 số, TCGF lấy UnitNAV).',
          'D7: sàn của mã đã bán hết lấy từ tcsc_symbol_branch (finsupport gọi Flex ROD0040).',
        ],
      },
    );
  }

  /** Excel theo 'template_TCAM_Pro.trade.xlsx': chèn dòng từ dòng 6, dòng TOTAL, bảng Realized P&L ở cột O/P */
  async exportXlsx(r: ReportResult): Promise<ExportedFile> {
    const wb = await loadTemplate(TEMPLATES.tcamProTrade);
    const ws = wb.getWorksheet('Sheet 1');
    if (!ws) throw new Error('Template Pro.trade thiếu Sheet 1');
    const iso = r.params.date ?? '';
    const formatted = enDate(iso);
    ws.getCell('A2').value = `As at ${formatted}`;
    ws.name = formatted;
    const n = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
    const fmt = (row: ExcelJS.Row, bold = false) => {
      row.height = 16;
      row.eachCell({ includeEmpty: true }, (cell, c) => {
        cell.border = THIN_BORDER;
        cell.font = { name: 'Aptos Narrow', size: 12, bold: bold || c === 1 };
        if (c <= 2) cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
        else {
          cell.numFmt = NUMFMT_MONEY;
          const v = Number(cell.value);
          if (v < 0) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFC7CE' } };
          cell.alignment =
            v === 0
              ? { horizontal: 'center', vertical: 'middle', wrapText: true }
              : { vertical: 'middle', wrapText: true };
        }
        if (bold) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } };
      });
    };
    const rows = r.tables.find((t) => t.key === 'portfolio')?.rows ?? [];
    let idx = 6;
    for (const d of rows) {
      const total = d.symbol === 'TOTAL';
      const values = [
        d.symbol,
        total ? '' : (d.index ?? ''),
        n(d.openInventory),
        n(d.openAmount),
        total ? '' : n(d.openUnitCost),
        n(d.receiptQuantity),
        n(d.receiptAmount),
        n(d.deliveryQuantity),
        n(d.deliveryAmount),
        n(d.closeInventory),
        n(d.closeAmount),
        total ? '' : n(d.closeUnitCost),
        '',
        total ? '' : n(d.marketPrice),
        n(d.unrealized),
        n(d.realized),
        n(d.accumulated),
        0,
      ];
      fmt(ws.insertRow(total ? idx : idx++, values), total);
    }
    let at = idx + 4;
    const months = r.tables.find((t) => t.key === 'realized')?.rows ?? [];
    for (const m of months) {
      const acc = m.month === 'Accumulated P&L';
      const o = ws.getCell(`O${at}`);
      const p = ws.getCell(`P${at}`);
      const v = Number(m.realized);
      if (acc) {
        o.value = 'Accumulated P&L';
        o.font = { bold: true };
        o.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        p.font = { bold: true };
        p.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF00B050' } };
        p.numFmt = '#,##0';
      } else {
        const iso = String(m.month);
        o.value = new Date(`${iso}T00:00:00Z`);
        o.numFmt = 'mmm/yy';
        p.numFmt = NUMFMT_MONEY;
        if (v < 0) p.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFC7CE' } };
      }
      p.value = v;
      o.border = THIN_BORDER;
      p.border = THIN_BORDER;
      at++;
    }
    return {
      filename: `TCAM.Pro.Trade - Daily Report ${formatted.replaceAll(',', '')}.xlsx`,
      contentType: XLSX_CONTENT_TYPE,
      body: Buffer.from(await wb.xlsx.writeBuffer()),
    };
  }
}
