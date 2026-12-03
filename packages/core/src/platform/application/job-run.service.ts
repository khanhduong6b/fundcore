import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import type { JobKey, JobOutcome } from '../domain/job-run';
import { JOB_RUN_MODEL, type JobRunDoc } from '../infra/schemas/job-run.schema';

const DEFAULT_LEASE_MS = 30 * 60_000;

function isDuplicateKey(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: number }).code === 11000;
}

/**
 * Nguồn sự thật cho idempotency của job EOD: collection job_runs, unique (job, entity, businessDate).
 * - đã succeeded  -> bỏ qua
 * - đang running và còn lease -> bỏ qua
 * - failed hoặc lease hết hạn -> chiếm lại (compare-and-set theo attempt) rồi chạy lại
 */
@Injectable()
export class JobRunService {
  constructor(@InjectModel(JOB_RUN_MODEL) private readonly model: Model<JobRunDoc>) {}

  async runOnce<T extends Record<string, unknown>>(
    key: JobKey,
    fn: () => Promise<T>,
    opts: { leaseMs?: number; now?: () => Date } = {},
  ): Promise<JobOutcome<T>> {
    const now = opts.now ?? (() => new Date());
    const leaseMs = opts.leaseMs ?? DEFAULT_LEASE_MS;
    const filter = { job: key.job, entity: key.entity, businessDate: key.businessDate.iso };

    let attempt = 1;
    try {
      const t = now();
      await this.model.create({
        ...filter,
        status: 'running',
        attempt,
        startedAt: t,
        leaseUntil: new Date(t.getTime() + leaseMs),
      });
    } catch (e) {
      if (!isDuplicateKey(e)) throw e;
      const existing = await this.model.findOne(filter).lean();
      if (!existing) throw e;
      if (existing.status === 'succeeded') return { outcome: 'skipped', reason: 'already-succeeded' };
      if (existing.status === 'running' && existing.leaseUntil > now()) {
        return { outcome: 'skipped', reason: 'in-progress' };
      }
      const t = now();
      const claimed = await this.model.findOneAndUpdate(
        { ...filter, status: existing.status, attempt: existing.attempt },
        {
          $set: { status: 'running', startedAt: t, leaseUntil: new Date(t.getTime() + leaseMs) },
          $unset: { error: '', finishedAt: '' },
          $inc: { attempt: 1 },
        },
        { new: true },
      );
      if (!claimed) return { outcome: 'skipped', reason: 'in-progress' };
      attempt = claimed.attempt;
    }

    try {
      const result = await fn();
      await this.model.updateOne(filter, { $set: { status: 'succeeded', finishedAt: now(), result } });
      return { outcome: 'executed', status: 'succeeded', attempt, result };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await this.model.updateOne(filter, { $set: { status: 'failed', finishedAt: now(), error: message } });
      return { outcome: 'executed', status: 'failed', attempt, error: message };
    }
  }

  async recent(limit = 20): Promise<JobRunDoc[]> {
    return this.model.find({}, { _id: 0 }).sort({ startedAt: -1 }).limit(limit).lean();
  }
}
