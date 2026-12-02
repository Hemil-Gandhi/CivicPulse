import mongoose, { Schema, type InferSchemaType } from 'mongoose';
import { baseSchemaOptions } from './common';

const featureFlagSchema = new Schema(
  {
    cityId: { type: Schema.Types.ObjectId, ref: 'City', default: null, index: true },
    key: { type: String, required: true, trim: true, maxlength: 80 },
    name: { type: String, required: true, maxlength: 160 },
    description: { type: String, default: null, maxlength: 500 },
    enabled: { type: Boolean, default: false },
    isPublic: { type: Boolean, default: false },
  },
  baseSchemaOptions,
);

featureFlagSchema.index({ cityId: 1, key: 1 }, { unique: true });

export type FeatureFlagDoc = InferSchemaType<typeof featureFlagSchema> & { _id: mongoose.Types.ObjectId };
export const FeatureFlag = mongoose.model('FeatureFlag', featureFlagSchema);
