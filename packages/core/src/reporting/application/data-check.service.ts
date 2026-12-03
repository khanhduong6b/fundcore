import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { DATA_CHECK_UPLOAD_MODEL, type DataCheckUploadDoc } from '../infra/schemas/data-check-upload.schema';

export interface DataCheckUploadRecord {
  readonly id: string;
  readonly kind: string;
  readonly sourceType: string;
  readonly originalName: string;
  readonly confirmed: boolean;
  readonly runDateInt: number | null;
  readonly createdAt: string;
  readonly createdByEmail: string;
}

/** Q23 – metadata upload/confirm trên fundcore (không ghi finsupport). */
@Injectable()
export class DataCheckService {
  constructor(@InjectModel(DATA_CHECK_UPLOAD_MODEL) private readonly model: Model<DataCheckUploadDoc>) {}

  async list(kind?: string): Promise<DataCheckUploadRecord[]> {
    const filter = kind ? { kind } : {};
    const docs = await this.model.find(filter).sort({ createdAt: -1 }).limit(200).lean();
    return docs.map((d) => this.toRecord(d));
  }

  async register(input: {
    kind: 'protrade' | 'cash' | 'nav';
    sourceType: string;
    originalName?: string;
    storedPath?: string;
    runDateInt?: number;
    email: string;
  }): Promise<DataCheckUploadRecord> {
    const createdAt = new Date();
    const d = await this.model.create({
      kind: input.kind,
      sourceType: input.sourceType,
      originalName: input.originalName ?? '',
      storedPath: input.storedPath ?? '',
      confirmed: false,
      runDateInt: input.runDateInt,
      createdAt,
      createdByEmail: input.email,
    });
    return this.toRecord(d.toObject());
  }

  async confirm(id: string, email: string): Promise<DataCheckUploadRecord | null> {
    const d = await this.model
      .findByIdAndUpdate(id, { confirmed: true, confirmedAt: new Date(), confirmedByEmail: email }, { new: true })
      .lean();
    return d ? this.toRecord(d) : null;
  }

  private toRecord(d: DataCheckUploadDoc & { _id?: { toString(): string } }): DataCheckUploadRecord {
    return {
      id: String(d._id ?? ''),
      kind: d.kind,
      sourceType: d.sourceType,
      originalName: d.originalName ?? '',
      confirmed: d.confirmed,
      runDateInt: d.runDateInt ?? null,
      createdAt: d.createdAt.toISOString(),
      createdByEmail: d.createdByEmail,
    };
  }
}
