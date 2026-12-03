import { existsSync } from 'node:fs';
import { BusinessDate } from '@fundcore/kernel';
import { Test } from '@nestjs/testing';
import ExcelJS from 'exceljs';
import mongoose from 'mongoose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type AuthUser, FundcoreCoreModule, ReportingFacade, type ReportResult } from '../src';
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
  });
  const mod = await Test.createTestingModule({ imports: [FundcoreCoreModule.forRoot()] }).compile();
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

  const browser = [
    '/usr/bin/google-chrome',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    process.env.PDF_BROWSER_PATH ?? '',
  ].some((p) => p && existsSync(p));
  it.runIf(browser)('xuất PDF qua puppeteer-core + browser hệ thống', async () => {
    const f = await reports.export('tcam.fee-qldm', 'pdf', { date: '2026-09-30' }, admin, { today });
    expect(f.body.subarray(0, 5).toString()).toBe('%PDF-');
  });
});
