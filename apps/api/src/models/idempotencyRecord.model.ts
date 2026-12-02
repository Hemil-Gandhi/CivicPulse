import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const idempotencyRecordSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    endpoint: { type: String, required: true },
    requestHash: { type: String, required: true },
    status: { type: String, enum: ['processing', 'completed', 'failed'], default: 'processing' },
    responseStatus: { type: Number, default: null },
    responseBody: { type: Schema.Types.Mixed, default: null },
    expiresAt: { type: Date, required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);

idempotencyRecordSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type IdempotencyRecordDoc = InferSchemaType<typeof idempotencyRecordSchema> & { _id: mongoose.Types.ObjectId };
export const IdempotencyRecord = mongoose.model('IdempotencyRecord', idempotencyRecordSchema);
