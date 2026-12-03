import { Schema } from 'mongoose';

export const JOB_RUN_MODEL = 'JobRun';
export const JOB_RUN_COLLECTION = 'job_runs';

export interface JobRunDoc {
  job: string;
  entity: string;
  businessDate: string;
  status: 'running' | 'succeeded' | 'failed';
  attempt: number;
  startedAt: Date;
  leaseUntil: Date;
  finishedAt?: Date;
  error?: string;
  result?: Record<string, unknown>;
}

export const JobRunSchema = new Schema<JobRunDoc>(
  {
    job: { type: String, required: true },
    entity: { type: String, required: true },
    businessDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    status: { type: String, required: true, enum: ['running', 'succeeded', 'failed'] },
    attempt: { type: Number, required: true, min: 1 }, // allow-number: bộ đếm, không phải tiền
    startedAt: { type: Date, required: true },
    leaseUntil: { type: Date, required: true },
    finishedAt: { type: Date },
    error: { type: String },
    result: { type: Schema.Types.Mixed },
  },
  { collection: JOB_RUN_COLLECTION, versionKey: false, timestamps: true },
);
JobRunSchema.index({ job: 1, entity: 1, businessDate: 1 }, { unique: true, name: 'uq_job_entity_date' });
