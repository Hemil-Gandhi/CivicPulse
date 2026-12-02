import mongoose, { Schema, type InferSchemaType } from 'mongoose';
import { baseSchemaOptions } from './common';

const departmentSchema = new Schema(
  {
    cityId: { type: Schema.Types.ObjectId, ref: 'City', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    code: { type: String, required: true, trim: true, uppercase: true, maxlength: 20 },
    categoryIds: [{ type: Schema.Types.ObjectId, ref: 'Category' }],
    wardIds: [{ type: Schema.Types.ObjectId, ref: 'Ward' }],
    contactConfig: {
      email: { type: String, default: null },
      phone: { type: String, default: null, select: false },
      notes: { type: String, default: null, select: false },
    },
    isActive: { type: Boolean, default: true },
    isDemo: { type: Boolean, default: true },
  },
  baseSchemaOptions,
);

departmentSchema.index({ cityId: 1, code: 1 }, { unique: true });

export type DepartmentDoc = InferSchemaType<typeof departmentSchema> & { _id: mongoose.Types.ObjectId };
export const Department = mongoose.model('Department', departmentSchema);
