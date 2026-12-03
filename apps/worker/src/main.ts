import 'reflect-metadata';
import { loadConfig, SYNC_BUSINESS_DAYS_JOB } from '@fundcore/core';
import { BusinessDate } from '@fundcore/kernel';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Agenda, type Job } from 'agenda';
import { JobRegistry } from './job-registry';
import { WorkerModule } from './worker.module';

const log = new Logger('Worker');

/**
 * Cách dùng:
 *   node dist/main.js                       -> chạy scheduler (Agenda, lưu lịch trong collection agenda_jobs)
 *   node dist/main.js run <job> [YYYY-MM-DD] -> chạy tay 1 job cho 1 ngày nghiệp vụ (backfill), rồi thoát
 *   node dist/main.js list                  -> liệt kê job
 */
async function main(): Promise<void> {
  const [cmd, jobName, dateArg] = process.argv.slice(2);
  const cfg = loadConfig();
  const app = await NestFactory.createApplicationContext(WorkerModule, { logger: ['log', 'warn', 'error'] });
  app.enableShutdownHooks();
  const registry = app.get(JobRegistry);

  if (cmd === 'list') {
    for (const n of registry.names()) log.log(n);
    await app.close();
    return;
  }

  if (cmd === 'run') {
    if (!jobName) throw new Error('Thiếu tên job');
    const date = dateArg ? BusinessDate.parse(dateArg) : BusinessDate.today(cfg.BUSINESS_TZ);
    const outcome = await registry.get(jobName)(date);
    log.log(`${jobName} ${date.iso}: ${JSON.stringify(outcome)}`);
    await app.close();
    process.exitCode = outcome.outcome === 'executed' && outcome.status === 'failed' ? 1 : 0;
    return;
  }

  const agenda = new Agenda({
    db: { address: cfg.MONGODB_URI, collection: 'agenda_jobs' },
    processEvery: '30 seconds',
    maxConcurrency: 5,
    defaultConcurrency: 1,
  });

  for (const name of registry.names()) {
    agenda.define(name, async (job: Job) => {
      const data = (job.attrs.data ?? {}) as { businessDate?: string };
      const date = data.businessDate ? BusinessDate.parse(data.businessDate) : BusinessDate.today(cfg.BUSINESS_TZ);
      const outcome = await registry.get(name)(date);
      log.log(`${name} ${date.iso}: ${JSON.stringify(outcome)}`);
      if (outcome.outcome === 'executed' && outcome.status === 'failed') throw new Error(outcome.error);
    });
  }

  await agenda.start();
  await agenda.every(cfg.JOB_SYNC_BUSINESS_DAYS_CRON, SYNC_BUSINESS_DAYS_JOB, {}, { timezone: cfg.BUSINESS_TZ });
  log.log(`Agenda started; ${SYNC_BUSINESS_DAYS_JOB} @ '${cfg.JOB_SYNC_BUSINESS_DAYS_CRON}' (${cfg.BUSINESS_TZ})`);

  const shutdown = async () => {
    log.log('Shutting down...');
    await agenda.stop();
    await app.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((e) => {
  log.error(e instanceof Error ? e.stack : String(e));
  process.exit(1);
});
