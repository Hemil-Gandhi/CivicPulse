import mongoose, { Schema, type InferSchemaType } from 'mongoose';
import { baseSchemaOptions } from './common';

const teamSchema = new Schema(
  {
    cityId: { type: Schema.Types.ObjectId, ref: 'City', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true, index: true },
    wardIds: [{ type: Schema.Types.ObjectId, ref: 'Ward' }],
    memberIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    isActive: { type: Boolean, default: true },
    isDemo: { type: Boolean, default: true },
  },
  baseSchemaOptions,
);

teamSchema.index({ cityId: 1, departmentId: 1, name: 1 }, { unique: true });

export type TeamDoc = InferSchemaType<typeof teamSchema> & { _id: mongoose.Types.ObjectId };
export const Team = mongoose.model('Team', teamSchema);
