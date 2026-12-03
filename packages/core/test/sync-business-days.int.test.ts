import { BusinessDate } from '@fundcore/kernel';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FundcoreCoreModule, ReferenceFacade, SyncBusinessDaysJob } from '../src';
import { migrateUp } from './support/migrate';
import { startReplSet } from './support/mongo';

let stop: () => Promise<void>;
let close: () => Promise<void>;
let job: SyncBusinessDaysJob;
let reference: ReferenceFacade;

beforeAll(async () => {
  const rs = await startReplSet();
  stop = rs.stop;
  await migrateUp(rs.uri);
  process.env.MONGODB_URI = rs.uri;
  process.env.NODE_ENV = 'test';
  const mod = await Test.createTestingModule({ imports: [FundcoreCoreModule.forRoot()] }).compile();
  const app = await mod.init();
  close = () => app.close();
  job = app.get(SyncBusinessDaysJob);
  reference = app.get(ReferenceFacade);
});

afterAll(async () => {
  await close?.();
  await stop?.();
});

describe('job mẫu sync-business-days (Nest DI đầy đủ)', () => {
  it('chạy lần 1 ghi lịch; lần 2 cùng ngày bỏ qua', async () => {
    const d = BusinessDate.parse('2026-12-03');
    const first = await job.run(d, 'test');
    expect(first).toMatchObject({ outcome: 'executed', status: 'succeeded' });
    expect(await reference.isBusinessDay(d)).toBe(true);
    expect(await reference.isBusinessDay(BusinessDate.parse('2026-12-05'))).toBe(false);
    expect((await reference.previousBusinessDay(BusinessDate.parse('2026-12-07')))?.iso).toBe('2026-12-04');

    const second = await job.run(d, 'test');
    expect(second).toEqual({ outcome: 'skipped', reason: 'already-succeeded' });

    const funds = await reference.listFunds();
    expect(funds.map((f) => f.code)).toEqual(['TCAM-QLDM', 'TCGF', 'TCIF']);
  });
});
