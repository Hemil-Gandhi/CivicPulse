import mongoose, { Schema, type InferSchemaType } from 'mongoose';
import { baseSchemaOptions } from './common';

const integrationSchema = new Schema(
  {
    cityId: { type: Schema.Types.ObjectId, ref: 'City', required: true, index: true },
    name: { type: String, required: true, maxlength: 160 },
    type: {
      type: String,
      enum: ['municipal_grievance', 'ward_boundary', 'weather', 'geocoding', 'email', 'sms', 'push', 'identity', 'object_storage'],
      required: true,
    },
    status: {
      type: String,
      enum: ['not_connected', 'pending', 'connected', 'synced', 'failed', 'needs_review'],
      default: 'not_connected',
    },
    // Secrets are never stored here. Store a secret-manager reference only.
    secretRef: { type: String, default: null, select: false },
    config: { type: Schema.Types.Mixed, default: {} },
    caseIdMapping: {
      civicPulseField: { type: String, default: 'referenceCode' },
      externalField: { type: String, default: null },
    },
    lastSyncAt: { type: Date, default: null },
    lastError: { type: String, default: null },
    health: {
      lastCheckedAt: { type: Date, default: null },
      healthy: { type: Boolean, default: null },
      message: { type: String, default: null },
    },
    approvedByAuthority: { type: Boolean, default: false },
    isActive: { type: Boolean, default: false },
    isDemo: { type: Boolean, default: true },
  },
  baseSchemaOptions,
);

integrationSchema.index({ cityId: 1, type: 1, name: 1 }, { unique: true });

export type IntegrationDoc = InferSchemaType<typeof integrationSchema> & { _id: mongoose.Types.ObjectId };
export const Integration = mongoose.model('Integration', integrationSchema);
