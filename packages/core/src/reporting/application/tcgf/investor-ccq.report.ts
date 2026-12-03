import { Decimal } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import { BRAVO_READ_PORT, type BravoReadPort } from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult } from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseDate, result } from '../report-kit';
import { P_FROM, P_TO } from '../tcam/common';

const _n = (v: unknown): Decimal => {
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
