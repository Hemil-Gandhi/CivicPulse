import mongoose, { Schema, type InferSchemaType } from 'mongoose';
import { baseSchemaOptions } from './common';

const categorySchema = new Schema(
  {
    cityId: { type: Schema.Types.ObjectId, ref: 'City', default: null, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    nameGu: { type: String, trim: true, maxlength: 160, default: null },
    nameHi: { type: String, trim: true, maxlength: 160, default: null },
    slug: { type: String, required: true, trim: true, lowercase: true, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 500, default: null },
    icon: { type: String, default: 'pin', maxlength: 40 },
    color: { type: String, default: '#0F766E', maxlength: 20 },
    parentId: { type: Schema.Types.ObjectId, ref: 'Category', default: null },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', default: null },
    requiredMedia: { type: Boolean, default: true },
    defaultSlaPolicyId: { type: Schema.Types.ObjectId, ref: 'SlaPolicy', default: null },
    isActive: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
    isDemo: { type: Boolean, default: true },
  },
  baseSchemaOptions,
);

categorySchema.index({ cityId: 1, slug: 1 }, { unique: true });

export type CategoryDoc = InferSchemaType<typeof categorySchema> & { _id: mongoose.Types.ObjectId };
export const Category = mongoose.model('Category', categorySchema);
