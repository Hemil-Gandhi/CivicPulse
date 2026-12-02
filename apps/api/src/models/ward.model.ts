import mongoose, { Schema, type InferSchemaType } from 'mongoose';
import { baseSchemaOptions, polygonSchema } from './common';

const wardSchema = new Schema(
  {
    cityId: { type: Schema.Types.ObjectId, ref: 'City', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    code: { type: String, required: true, trim: true, uppercase: true, maxlength: 20 },
    zone: { type: String, trim: true, maxlength: 80 },
    boundary: { type: polygonSchema, required: true },
    departmentIds: [{ type: Schema.Types.ObjectId, ref: 'Department' }],
    isActive: { type: Boolean, default: true },
    isDemo: { type: Boolean, default: true },
  },
  baseSchemaOptions,
);

wardSchema.index({ cityId: 1, code: 1 }, { unique: true });
wardSchema.index({ boundary: '2dsphere' });

export type WardDoc = InferSchemaType<typeof wardSchema> & { _id: mongoose.Types.ObjectId };
export const Ward = mongoose.model('Ward', wardSchema);
