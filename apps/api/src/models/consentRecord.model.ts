import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const consentRecordSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    cityId: { type: Schema.Types.ObjectId, ref: 'City', default: null },
    type: { type: String, enum: ['privacy_notice', 'terms_of_use', 'marketing'], required: true },
    version: { type: String, required: true },
    accepted: { type: Boolean, default: true },
    acceptedAt: { type: Date, default: Date.now },
    ipHash: { type: String, default: null },
  },
  { versionKey: false },
);

consentRecordSchema.index({ userId: 1, type: 1, acceptedAt: -1 });

export type ConsentRecordDoc = InferSchemaType<typeof consentRecordSchema> & { _id: mongoose.Types.ObjectId };
export const ConsentRecord = mongoose.model('ConsentRecord', consentRecordSchema);
