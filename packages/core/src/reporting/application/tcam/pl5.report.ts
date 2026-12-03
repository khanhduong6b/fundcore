import { BusinessDate } from '@fundcore/kernel';
import { Inject, Injectable } from '@nestjs/common';
import {
  BRAVO_READ_PORT,
  type BravoReadPort,
  FINSUPPORT_READ_PORT,
  type FinsupportReadPort,
} from '../../../integration';
import type { ReportDefinition, ReportParams, ReportResult, ReportRow } from '../../domain/report-model';
import { ReportParamError } from '../../domain/report-model';
import { PL5_TABLE_II_KEYS, pl5CashDeposit, pl5TableII, pl5TableIV } from '../../domain/tcam/pl5';
import type { ReportContext, ReportHandler } from '../report-handler';
import { col, parseDate, result } from '../report-kit';
import { WorkingDays } from '../working-days';
import { P_DATE } from './common';

const iso = (y: number, m0: number, d: number) => new Date(Date.UTC(y, m0, d)).toISOString().slice(0, 10);
const s = (v: unknown) =>
  v === null || v === undefined ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v);

/**
 * Q17 PL5 – getDataReportNDTUyThac (báo cáo NĐT ủy thác gửi UBCK).
 * Phần 1 (đã port): II biến động giá trị danh mục, IV bảng kê giao dịch, tiền gửi không kỳ hạn.
 * Phần I/III còn lại cần danh mục CP theo khách (Bravo/Flex stock portfolio) + getCBfactors.
 */
@Injectable()
export class TcamPl5Report implements ReportHandler {
  readonly definition: ReportDefinition = {
    id: 'tcam.pl5',
    code: 'Q17',
    fund: 'TCAM-QLDM',
    title: 'TCAM – PL5 NĐT ủy thác (UBCK)',
    description:
      'Port getDataReportNDTUyThac (phần II, IV, tiền gửi): Bravo ngoại bảng / XNT CK / đánh giá DM / bảng kê chứng từ + số dư tiền Mongo.',
    legacyRoutes: ['GET /tcam/report/pl5'],
    params: [
      P_DATE,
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
  ) {}

  async run(params: ReportParams, ctx: ReportContext): Promise<ReportResult> {
    const date = parseDate(params.date, 'Ngày', ctx.clock.today);
    const customerId = String(params.customerId ?? '').trim();
    const clientId = String(params.clientId ?? '').trim();
    const docNo = String(params.docNo ?? '').trim();
    if (!customerId || !clientId || !docNo) throw new ReportParamError('Thiếu customerId / clientId / docNo');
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
    return result(
      this.definition,
      { date: date.iso, customerId, clientId, docNo, month: String(m).padStart(2, '0'), year: String(y) },
      [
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
          key: 'cash',
          title: 'Tiền gửi không kỳ hạn (phần I/III)',
          columns: [
            col('key', 'Chỉ tiêu'),
            col('trong_ky', 'Kỳ này', 'decimal', 0),
            col('ky_truoc', 'Kỳ trước', 'decimal', 0),
          ],
          rows: [
            { key: 'tienGuiKhongKyHan', trong_ky: cashDep.trong_ky.toFixed(), ky_truoc: cashDep.ky_truoc.toFixed() },
          ],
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
          'Phần I (tài sản) / III (danh mục chi tiết) chưa port: cần danh mục CP theo khách + getCBfactors',
          'Thông tin khách/HĐ (tên, ngân hàng lưu ký) chưa đưa vào để tránh PII; ghép ở mẫu xuất sau',
        ],
        warnings: ['PL5 port một phần (II, IV, tiền gửi)'],
      },
    );
  }
}
