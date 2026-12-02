import mongoose, { Schema, type InferSchemaType } from 'mongoose';
import { baseSchemaOptions } from './common';

const mediaSchema = new Schema(
  {
    cityId: { type: Schema.Types.ObjectId, ref: 'City', required: true, index: true },
    issueId: { type: Schema.Types.ObjectId, ref: 'Issue', default: null, index: true },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    storageKey: { type: String, required: true, select: false },
    derivativeKeys: {
      public: { type: String, default: null, select: false },
      thumbnail: { type: String, default: null, select: false },
    },
    originalMimeType: { type: String, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    width: { type: Number, default: null },
    height: { type: Number, default: null },
    checksum: { type: String, required: true },
    visibility: { type: String, enum: ['public', 'private', 'staff'], default: 'public' },
    moderationStatus: { type: String, enum: ['pending', 'approved', 'rejected', 'restricted'], default: 'pending', index: true },
    stage: { type: String, enum: ['report', 'observation', 'completion'], default: 'report' },
    caption: { type: String, maxlength: 300, default: null },
    /** Optional absolute or root-relative URL for synthetic demo imagery. */
    externalUrl: { type: String, maxlength: 500, default: null },
    isSynthetic: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
  },
  baseSchemaOptions,
);

mediaSchema.index({ issueId: 1, createdAt: -1 });
mediaSchema.index({ uploadedBy: 1, createdAt: -1 });
mediaSchema.index({ issueId: 1, stage: 1 });

export type MediaDoc = InferSchemaType<typeof mediaSchema> & { _id: mongoose.Types.ObjectId };
export const Media = mongoose.model('Media', mediaSchema);
