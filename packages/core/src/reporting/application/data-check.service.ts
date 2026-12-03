import { createHash } from 'node:crypto';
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
  readonly sha256: string | null;
  readonly byteLength: number | null;
  readonly hasFileBytes: boolean;
  readonly reconcileStatus: string | null;
  readonly reconcileNotes: string | null;
}

/** Q23 – metadata + file bytes + reconcile trên fundcore (không ghi finsupport). */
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
    /** base64 of uploaded file bytes (optional) */
    fileBytesBase64?: string;
  }): Promise<DataCheckUploadRecord> {
    const createdAt = new Date();
    let sha256: string | undefined;
    let byteLength: number | undefined;
    let fileBytesBase64 = input.fileBytesBase64;
    if (fileBytesBase64) {
      const buf = Buffer.from(fileBytesBase64, 'base64');
      byteLength = buf.length; // allow-number
      sha256 = createHash('sha256').update(buf).digest('hex');
      // cap store ~5MB base64 to avoid runaway docs
      if (buf.length > 5 * 1024 * 1024) {
        fileBytesBase64 = undefined;
      }
    }
    const d = await this.model.create({
      kind: input.kind,
      sourceType: input.sourceType,
      originalName: input.originalName ?? '',
      storedPath: input.storedPath ?? '',
      confirmed: false,
      runDateInt: input.runDateInt,
      createdAt,
      createdByEmail: input.email,
      fileBytesBase64,
      sha256,
      byteLength,
      reconcile: { status: fileBytesBase64 ? 'pending' : 'skipped' },
    });
    return this.toRecord(d.toObject());
  }

  async confirm(id: string, email: string): Promise<DataCheckUploadRecord | null> {
    const d = await this.model
      .findByIdAndUpdate(id, { confirmed: true, confirmedAt: new Date(), confirmedByEmail: email }, { new: true })
      .lean();
    return d ? this.toRecord(d) : null;
  }

  async getFileBytes(id: string): Promise<{ sha256: string; byteLength: number; base64: string } | null> {
    const d = await this.model.findById(id).lean();
    if (!d?.fileBytesBase64 || !d.sha256 || d.byteLength == null) return null;
    return { sha256: d.sha256, byteLength: d.byteLength, base64: d.fileBytesBase64 };
  }

  /**
   * Đối chiếu đơn giản: so sha256 với bản ghi cùng kind/runDateInt đã confirm,
   * hoặc đánh dấu matched nếu có fileBytes và confirmed.
   */
  async reconcile(
    id: string,
    opts?: { expectedSha256?: string; notes?: string },
  ): Promise<DataCheckUploadRecord | null> {
    const d = await this.model.findById(id);
    if (!d) return null;
    let status: 'matched' | 'mismatch' | 'skipped' | 'pending' = 'pending';
    let notes = opts?.notes ?? '';
    if (!d.fileBytesBase64 || !d.sha256) {
      status = 'skipped';
      notes = notes || 'Không có file bytes để đối chiếu';
    } else if (opts?.expectedSha256) {
      status = d.sha256 === opts.expectedSha256 ? 'matched' : 'mismatch';
      notes = notes || (status === 'matched' ? 'Khớp sha256 kỳ vọng' : 'Lệch sha256 kỳ vọng');
    } else {
      const peer = await this.model
        .findOne({
          _id: { $ne: d._id },
          kind: d.kind,
          runDateInt: d.runDateInt,
          confirmed: true,
          sha256: { $exists: true, $ne: null },
        })
        .lean();
      if (peer?.sha256) {
        status = peer.sha256 === d.sha256 ? 'matched' : 'mismatch';
        notes =
          notes || (status === 'matched' ? 'Khớp sha256 bản confirmed cùng kind/ngày' : 'Lệch so với bản confirmed');
      } else if (d.confirmed) {
        status = 'matched';
        notes = notes || 'Đã confirm + có file bytes (không có peer để so)';
      } else {
        status = 'pending';
        notes = notes || 'Chờ confirm hoặc expectedSha256';
      }
    }
    d.reconcile = { status, notes, checkedAt: new Date() };
    await d.save();
    return this.toRecord(d.toObject());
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
      sha256: d.sha256 ?? null,
      byteLength: d.byteLength ?? null,
      hasFileBytes: !!d.fileBytesBase64,
      reconcileStatus: d.reconcile?.status ?? null,
      reconcileNotes: d.reconcile?.notes ?? null,
    };
  }
}
