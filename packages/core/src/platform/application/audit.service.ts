import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import type { AuditEvent } from '../domain/audit-event';
import { AUDIT_LOG_MODEL, type AuditLogDoc } from '../infra/schemas/audit-log.schema';

/** Audit log append-only. Cố ý KHÔNG có update/delete. */
@Injectable()
export class AuditService {
  constructor(@InjectModel(AUDIT_LOG_MODEL) private readonly model: Model<AuditLogDoc>) {}

  async record(evt: AuditEvent): Promise<void> {
    await this.model.create({ ...evt, at: new Date() });
  }

  async recent(limit = 50): Promise<AuditLogDoc[]> {
    return this.model.find({}, { _id: 0 }).sort({ at: -1 }).limit(limit).lean();
  }
}
