import { Schema } from 'mongoose';

export const AUDIT_LOG_MODEL = 'AuditLog';
export const AUDIT_LOG_COLLECTION = 'audit_log';

export interface AuditLogDoc {
  at: Date;
  actor: string;
  action: string;
  entity?: string;
  target?: { type: string; id: string };
  before?: unknown;
  after?: unknown;
  meta?: Record<string, unknown>;
}

/** Append-only: service không có API update/delete. */
export const AuditLogSchema = new Schema<AuditLogDoc>(
  {
    at: { type: Date, required: true },
    actor: { type: String, required: true },
    action: { type: String, required: true },
    entity: { type: String },
    target: { type: { type: String }, id: { type: String } },
    before: { type: Schema.Types.Mixed },
    after: { type: Schema.Types.Mixed },
    meta: { type: Schema.Types.Mixed },
  },
  { collection: AUDIT_LOG_COLLECTION, versionKey: false },
);
AuditLogSchema.index({ at: -1 });
AuditLogSchema.index({ 'target.type': 1, 'target.id': 1, at: -1 });
