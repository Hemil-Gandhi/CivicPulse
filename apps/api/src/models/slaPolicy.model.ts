import mongoose, { Schema, type InferSchemaType } from 'mongoose';
import { baseSchemaOptions, workingCalendarSchema } from './common';

const slaPolicySchema = new Schema(
  {
    cityId: { type: Schema.Types.ObjectId, ref: 'City', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    categoryId: { type: Schema.Types.ObjectId, ref: 'Category', default: null, index: true },
    priority: { type: String, enum: ['low', 'normal', 'high', 'urgent'], default: 'normal' },
    acknowledgementMinutes: { type: Number, required: true, min: 1, max: 525600 },
    resolutionMinutes: { type: Number, required: true, min: 1, max: 525600 },
    workingCalendar: { type: workingCalendarSchema, default: () => ({}) },
    pauseRules: { type: [String], default: [] },
    escalationRules: {
      type: [
        {
          afterMinutes: { type: Number, required: true, min: 1 },
          toRole: { type: String, default: 'supervisor' },
          notifyRoles: { type: [String], default: ['supervisor'] },
        },
      ],
      default: [],
    },
    version: { type: Number, default: 1 },
    effectiveFrom: { type: Date, default: Date.now },
    effectiveTo: { type: Date, default: null },
    isActive: { type: Boolean, default: true },
    isDemo: { type: Boolean, default: true },
    demoLabel: { type: String, default: 'CivicPulse demonstration target - not an official municipal SLA.' },
  },
  baseSchemaOptions,
);

slaPolicySchema.index({ cityId: 1, categoryId: 1, priority: 1, isActive: 1 });

export type SlaPolicyDoc = InferSchemaType<typeof slaPolicySchema> & { _id: mongoose.Types.ObjectId };
export const SlaPolicy = mongoose.model('SlaPolicy', slaPolicySchema);
