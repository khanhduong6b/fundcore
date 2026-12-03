import { Schema } from 'mongoose';

export const DATA_CHECK_UPLOAD_MODEL = 'DataCheckUpload';
export const DATA_CHECK_UPLOAD_COLLECTION = 'data_check_uploads';

export interface DataCheckUploadDoc {
  kind: 'protrade' | 'cash' | 'nav';
  sourceType: string;
  originalName?: string;
  storedPath?: string;
  confirmed: boolean;
  confirmedAt?: Date;
  confirmedByEmail?: string;
  runDateInt?: number;
  createdAt: Date;
  createdByEmail: string;
  meta?: Record<string, unknown>;
  /** raw file bytes (base64) – fundcore only */
  fileBytesBase64?: string;
  sha256?: string;
  byteLength?: number;
  reconcile?: {
    status: 'pending' | 'matched' | 'mismatch' | 'skipped';
    notes?: string;
    checkedAt?: Date;
  };
}

export const DataCheckUploadSchema = new Schema<DataCheckUploadDoc>(
  {
    kind: { type: String, required: true, enum: ['protrade', 'cash', 'nav'] },
    sourceType: { type: String, required: true },
    originalName: { type: String },
    storedPath: { type: String },
    confirmed: { type: Boolean, required: true, default: false },
    confirmedAt: { type: Date },
    confirmedByEmail: { type: String },
    runDateInt: { type: Number }, // allow-number: YYYYMMDD dateInt, not money
    createdAt: { type: Date, required: true },
    createdByEmail: { type: String, required: true },
    meta: { type: Schema.Types.Mixed },
    fileBytesBase64: { type: String },
    sha256: { type: String },
    byteLength: { type: Number }, // allow-number: byte length
    reconcile: {
      status: { type: String, enum: ['pending', 'matched', 'mismatch', 'skipped'] },
      notes: { type: String },
      checkedAt: { type: Date },
    },
  },
  { collection: DATA_CHECK_UPLOAD_COLLECTION, versionKey: false, timestamps: false },
);
DataCheckUploadSchema.index({ kind: 1, sourceType: 1, createdAt: -1 }, { name: 'ix_kind_source_created' });
