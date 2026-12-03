import { Schema } from 'mongoose';

export const TCAM_CUSTODIAN_MODEL = 'TcamCustodianName';
export const TCAM_CUSTODIAN_COLLECTION = 'tcam_custodian_names';

export interface TcamCustodianNameDoc {
  productType: string;
  name: string;
}

export const TcamCustodianNameSchema = new Schema<TcamCustodianNameDoc>(
  { productType: { type: String, required: true }, name: { type: String, required: true } },
  { collection: TCAM_CUSTODIAN_COLLECTION, versionKey: false, timestamps: false },
);
TcamCustodianNameSchema.index({ productType: 1 }, { unique: true, name: 'uq_product_type' });
