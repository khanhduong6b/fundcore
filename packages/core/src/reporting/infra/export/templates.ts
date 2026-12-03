import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ExcelJS from 'exceljs';

/**
 * Template Excel chép từ finsupport (route/tcam/template), đổi tên ASCII, chỉ chứa tiêu đề (không có dữ liệu KH).
 * Vị trí: packages/core/assets/report-templates (cùng độ sâu từ src/ và dist/).
 */
export const TEMPLATE_DIR = join(__dirname, '..', '..', '..', '..', 'assets', 'report-templates');

export const TEMPLATES = {
  tcamThongKeGiaoDich: 'tcam-qldm-thong-ke-giao-dich.xlsx',
  tcamPcrt: 'tcam-qldm-pcrt.xlsx',
  tcamProTrade: 'tcam-pro-trade.xlsx',
  tcifNavCuoiNgay: 'tcif-nav-cuoi-ngay.xlsx',
  tcamCustomerReportVi: 'tcam-customer-report-vi.html',
  tcamCustomerReportEn: 'tcam-customer-report-en.html',
  /** C6 – làm sạch: bỏ tên người ký (→ {nguoiLap}/{kiemSoatNoiBo}/{nguoiKy}), metadata tác giả */
  tcamBaoCaoThangHoatDong: 'tcam-bao-cao-thang-hoat-dong.docx',
  /** F7 – làm sạch: 12 hình số liệu thật → hình giữ chỗ cùng kích thước, Q1/26 → {textQuarter}, metadata */
  tcifBckqkd: 'tcif-bckqkd.docx',
} as const;

export function loadTextTemplate(name: string): string {
  const p = join(TEMPLATE_DIR, name);
  if (!existsSync(p)) throw new Error(`Thiếu template ${name} trong ${TEMPLATE_DIR}`);
  return readFileSync(p, 'utf8');
}

export async function loadTemplate(name: string): Promise<ExcelJS.Workbook> {
  const p = join(TEMPLATE_DIR, name);
  if (!existsSync(p)) throw new Error(`Thiếu template ${name} trong ${TEMPLATE_DIR}`);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(p);
  return wb;
}

export const XLSX_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin' },
  left: { style: 'thin' },
  bottom: { style: 'thin' },
  right: { style: 'thin' },
};
