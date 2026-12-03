import { assertBalanced, BusinessDate, Money } from '@fundcore/kernel';
import mongoose, { type Connection, Schema, Types } from 'mongoose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FlexStubAdapter, JOB_RUN_MODEL, JobRunSchema, JobRunService, runInTransaction } from '../src';
import { migrateUp } from './support/migrate';
import { startReplSet } from './support/mongo';

let stop: () => Promise<void>;
let conn: Connection;

beforeAll(async () => {
  const rs = await startReplSet();
  stop = rs.stop;
  const applied = await migrateUp(rs.uri);
  expect(applied.length).toBeGreaterThanOrEqual(4);
  conn = await mongoose.createConnection(rs.uri).asPromise();
});

afterAll(async () => {
  await conn?.close();
  await stop?.();
});

describe('migrations', () => {
  it('tạo đủ collection + seed 3 sổ', async () => {
    const names = (await conn.db!.listCollections().toArray()).map((c) => c.name);
    for (const c of ['job_runs', 'audit_log', 'funds', 'securities', 'business_days', 'accounts', 'prices']) {
      expect(names).toContain(c);
    }
    const codes = (await conn.db!.collection('funds').find().toArray()).map((f) => f.code).sort();
    expect(codes).toEqual(['TCAM-QLDM', 'TCGF', 'TCIF']);
  });

  it('validator chặn giá lưu bằng double (bắt buộc Decimal128)', async () => {
    const prices = conn.db!.collection('prices');
    await expect(
      prices.insertOne({ symbol: 'FPT', date: '2026-12-03', source: 'FLEX', close: 125.5 }),
    ).rejects.toThrow();
    await prices.insertOne({
      symbol: 'FPT',
      date: '2026-12-03',
      source: 'FLEX',
      close: Types.Decimal128.fromString('125500'),
    });
    const doc = await prices.findOne({ symbol: 'FPT' });
    expect(Money.of(doc!.close).toString()).toBe('125500');
  });
});

describe('JobRunService idempotency', () => {
  it('chạy 1 lần / (job, entity, businessDate); lỗi thì chạy lại được', async () => {
    const svc = new JobRunService(conn.model(JOB_RUN_MODEL, JobRunSchema));
    const key = { job: 'test.job', entity: 'TCGF', businessDate: BusinessDate.parse('2026-12-03') };
    let calls = 0;

    const failed = await svc.runOnce(key, async () => {
      calls++;
      throw new Error('boom');
    });
    expect(failed).toMatchObject({ outcome: 'executed', status: 'failed', attempt: 1 });

    const ok = await svc.runOnce(key, async () => {
      calls++;
      return { n: 1 };
    });
    expect(ok).toMatchObject({ outcome: 'executed', status: 'succeeded', attempt: 2 });

    const again = await svc.runOnce(key, async () => {
      calls++;
      return { n: 2 };
    });
    expect(again).toEqual({ outcome: 'skipped', reason: 'already-succeeded' });
    expect(calls).toBe(2);

    // ngày khác là job khác
    const other = await svc.runOnce({ ...key, businessDate: BusinessDate.parse('2026-12-04') }, async () => ({}));
    expect(other).toMatchObject({ status: 'succeeded', attempt: 1 });
  });

  it('chạy song song cùng khóa: chỉ 1 lần thực thi', async () => {
    const svc = new JobRunService(conn.model(JOB_RUN_MODEL, JobRunSchema));
    const key = { job: 'test.parallel', entity: 'COMPANY', businessDate: BusinessDate.parse('2026-12-03') };
    let calls = 0;
    const work = () =>
      svc.runOnce(key, async () => {
        calls++;
        await new Promise((r) => setTimeout(r, 50));
        return {};
      });
    const outcomes = await Promise.all([work(), work(), work()]);
    expect(calls).toBe(1);
    expect(outcomes.filter((o) => o.outcome === 'skipped')).toHaveLength(2);
  });
});

describe('transaction + bất biến sổ cái (mẫu cho phase ledger)', () => {
  it('bút toán lệch bị chặn trước commit; bút toán cân được ghi nguyên tử', async () => {
    const Line = conn.model(
      'TestJournalLine',
      new Schema({ entryNo: String, account: String, debit: Schema.Types.Decimal128, credit: Schema.Types.Decimal128 }),
      'test_journal_lines',
    );
    await Line.createCollection();

    const post = (lines: { account: string; debit: string; credit: string }[]) =>
      runInTransaction(conn, async (session) => {
        assertBalanced(
          lines.map((l) => ({ accountCode: l.account, debit: Money.of(l.debit), credit: Money.of(l.credit) })),
        );
        await Line.insertMany(
          lines.map((l) => ({ entryNo: 'JE1', ...l })),
          { session },
        );
      });

    await expect(
      post([
        { account: '1121', debit: '100', credit: '0' },
        { account: '3388', debit: '0', credit: '90' },
      ]),
    ).rejects.toThrow(/không cân/);
    expect(await Line.countDocuments()).toBe(0);

    await post([
      { account: '1121', debit: '100', credit: '0' },
      { account: '3388', debit: '0', credit: '100' },
    ]);
    expect(await Line.countDocuments()).toBe(2);
  });
});

describe('FlexStubAdapter (read-only)', () => {
  it('trả lịch T2-T6 trừ ngày nghỉ mẫu', async () => {
    const days = await new FlexStubAdapter().getBusinessDays('2026-04-29', '2026-05-04');
    expect(days.map((d) => [d.date, d.isBusinessDay])).toEqual([
      ['2026-04-29', true],
      ['2026-04-30', false],
      ['2026-05-01', false],
      ['2026-05-02', false],
      ['2026-05-03', false],
      ['2026-05-04', true],
    ]);
  });
});
