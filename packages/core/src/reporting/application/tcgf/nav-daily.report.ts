import { Decimal } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import {
  BRAVO_READ_PORT,
  type BravoReadPort,
  FINSUPPORT_READ_PORT,
  type FinsupportReadPort,
} from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import { buildTcgfNavReportRows } from '../../domain/tcgf/nav-daily-rows';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseDate, result } from '../report-kit';
import { P_DATE } from '../tcam/common';
import { TcgfNavManualService } from '../tcgf-nav-manual.service';

const n = (v: unknown): Decimal => {
  if (v === null || v === undefined || v === '') return new Decimal(0);
  const s = String(v).trim();
  return /^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? new Decimal(s) : new Decimal(0);
};

/** G4 – NAV daily TCGF full row builder; manual đọc fundcore (ưu tiên) rồi finsupport; ghi chỉ qua TcgfNavManualService. */
@Injectable()
export class TcgfNavDailyReport implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcgf.nav-daily',
    code: 'G4',
    fund: 'TCGF',
    title: 'TCGF – NAV hằng ngày',
    description:
      'Port getNavReportDaily + buildTcgfNavReportRows: Bravo CanDoiTaiKhoan E01 + pro-trade MV + DLPP CCQ + manual fundcore.',
    legacyRoutes: ['GET /cfo/tcgf/nav-report-daily', 'GET /nav-report/preview'],
    params: [P_DATE],
    exports: ['xlsx'],
    sources: ['BRAVO', 'FINSUPPORT'],
  };
  constructor(
    @Inject(BRAVO_READ_PORT) private readonly bravo: BravoReadPort,
    @Inject(FINSUPPORT_READ_PORT) private readonly fs: FinsupportReadPort,
    private readonly manuals: TcgfNavManualService,
  ) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const dateInt = date.toDateInt();
    const [balance, fundcoreManual, fsManual, xnt, ccq] = await Promise.all([
      this.bravo.runReport('CanDoiTaiKhoanTCGF', { fromDate: date.iso, toDate: date.iso }),
      this.manuals.list(dateInt),
      this.fs.listTcgfNavManualInputs(dateInt),
      this.bravo.runReport('TongHopNhapXuatTonTCGF', { fromDate: date.iso, toDate: date.iso }),
      this.fs.listTcgfXuatNhapTonCcq(dateInt, dateInt),
    ]);
    const codes = xnt.map((r) => String(r.ItemCode ?? '')).filter(Boolean);
    const prices = codes.length ? await this.fs.listClosePrices(dateInt, codes) : [];
    const priceMap = new Map(prices.map((p) => [p.ticker, n(p.close)]));
    let proTradeMarketValue = new Decimal(0);
    for (const r of xnt) {
      const code = String(r.ItemCode ?? '');
      const qty = n(r.CloseInventory ?? r.ClosingQuantity);
      proTradeMarketValue = proTradeMarketValue.plus(qty.times(priceMap.get(code) ?? 0));
    }
    let dlppOutstandingQuantity = new Decimal(0);
    for (const d of ccq) dlppOutstandingQuantity = dlppOutstandingQuantity.plus(n(d.Quantity ?? d.CloseInventory));

    const manualInputs: Record<string, Decimal> = {};
    for (const m of fsManual) manualInputs[m.inputKey] = n(m.value);
    for (const m of fundcoreManual) manualInputs[m.inputKey] = n(m.value); // fundcore thắng

    const rows = buildTcgfNavReportRows(balance, {
      proTradeMarketValue,
      manualInputs,
      dlppOutstandingQuantity,
    });

    return result(
      this.definition,
      { date: date.iso },
      [
        {
          key: 'nav',
          title: `NAV TCGF ${date.iso}`,
          columns: [
            col('key', 'Mã dòng'),
            col('label', 'Chỉ tiêu'),
            col('level', 'Cấp', 'decimal', 0),
            col('value', 'Giá trị', 'decimal', 0),
            col('ratio', 'Tỷ lệ'),
            col('manualInputKey', 'Nhập tay'),
          ],
          rows: rows.map((r) => ({
            key: r.key,
            label: r.label,
            level: String(r.level),
            value: r.value,
            ratio: r.ratio,
            manualInputKey: r.manualInputKey ?? '',
          })),
        },
        {
          key: 'manual',
          title: 'Nhập tay (fundcore ưu tiên, finsupport chỉ đọc)',
          columns: [
            col('inputKey', 'Mã'),
            col('label', 'Nhãn'),
            col('value', 'Giá trị', 'decimal', 0),
            col('source', 'Nguồn'),
          ],
          rows: [
            ...fundcoreManual.map((m) => ({
              inputKey: m.inputKey,
              label: m.label ?? '',
              value: m.value,
              source: 'fundcore',
            })),
            ...fsManual
              .filter((m) => !fundcoreManual.some((f) => f.inputKey === m.inputKey))
              .map((m) => ({ inputKey: m.inputKey, label: m.label ?? '', value: m.value, source: 'finsupport-ro' })),
          ],
        },
      ],
      {
        notes: [
          'proTradeMarketValue ≈ CloseInventory × giá đóng (không full buildTcgfProTradeSnapshot)',
          'POST manual → API /api/v1/tcgf/nav-manual (fundcore); email ngoài phạm vi',
        ],
        meta: {
          proTradeMarketValue: proTradeMarketValue.toFixed(),
          dlppOutstandingQuantity: dlppOutstandingQuantity.toFixed(),
        },
      },
    );
  }
}
