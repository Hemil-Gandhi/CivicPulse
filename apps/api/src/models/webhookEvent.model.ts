import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const webhookEventSchema = new Schema(
  {
    provider: { type: String, required: true, index: true },
    eventId: { type: String, required: true },
    signatureValid: { type: Boolean, default: false },
    payload: { type: Schema.Types.Mixed, default: {} },
    status: { type: String, enum: ['received', 'processed', 'failed', 'ignored'], default: 'received' },
    error: { type: String, default: null },
    processedAt: { type: Date, default: null },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);

webhookEventSchema.index({ provider: 1, eventId: 1 }, { unique: true });

export type WebhookEventDoc = InferSchemaType<typeof webhookEventSchema> & { _id: mongoose.Types.ObjectId };
export const WebhookEvent = mongoose.model('WebhookEvent', webhookEventSchema);
