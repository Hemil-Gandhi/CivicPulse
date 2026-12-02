import mongoose, { Schema, type InferSchemaType } from 'mongoose';
import { baseSchemaOptions } from './common';

const observationSchema = new Schema(
  {
    issueId: { type: Schema.Types.ObjectId, ref: 'Issue', required: true, index: true },
    cityId: { type: Schema.Types.ObjectId, ref: 'City', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: {
      type: String,
      enum: ['confirm', 'still_present', 'additional_context', 'resolution_confirm', 'resolution_challenge'],
      required: true,
    },
    description: { type: String, default: null, maxlength: 2000 },
    mediaIds: [{ type: Schema.Types.ObjectId, ref: 'Media' }],
    isVerifiedContributor: { type: Boolean, default: false },
    moderationStatus: { type: String, enum: ['visible', 'hidden'], default: 'visible' },
    isSynthetic: { type: Boolean, default: false },
  },
  baseSchemaOptions,
);

observationSchema.index({ issueId: 1, createdAt: -1 });
observationSchema.index({ userId: 1, issueId: 1, type: 1, createdAt: -1 });
observationSchema.index({ cityId: 1, createdAt: -1 });

export type ObservationDoc = InferSchemaType<typeof observationSchema> & { _id: mongoose.Types.ObjectId };
export const Observation = mongoose.model('Observation', observationSchema);
