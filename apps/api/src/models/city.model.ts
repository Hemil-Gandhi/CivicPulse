import mongoose, { Schema, type InferSchemaType } from 'mongoose';
import { baseSchemaOptions, geoPointSchema, polygonSchema } from './common';

const citySettingsSchema = new Schema(
  {
    privacyRadiusMeters: { type: Number, default: 100 },
    publicSuppressionThreshold: { type: Number, default: 5 },
    verificationWindowDays: { type: Number, default: 7 },
    allowClosedUnverified: { type: Boolean, default: true },
    mapDefaultZoom: { type: Number, default: 12 },
    mapCenter: { type: [Number], default: [73.1812, 22.3072] },
    slaDemoLabel: { type: String, default: 'CivicPulse demonstration target - not an official municipal SLA.' },
    supportEmail: { type: String, default: 'support@civicpulse.local' },
    grievanceContact: { type: String, default: 'grievance@civicpulse.local' },
    allowAnonymousReports: { type: Boolean, default: true },
  },
  { _id: false },
);

const citySchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    state: { type: String, required: true, trim: true },
    country: { type: String, default: 'India' },
    timezone: { type: String, default: 'Asia/Kolkata' },
    defaultLanguage: { type: String, enum: ['en', 'gu', 'hi'], default: 'en' },
    supportedLanguages: { type: [String], default: ['en', 'gu', 'hi'] },
    boundary: { type: polygonSchema, required: true },
    center: { type: geoPointSchema, required: true },
    settings: { type: citySettingsSchema, default: () => ({}) },
    isActive: { type: Boolean, default: true },
    isDemo: { type: Boolean, default: true },
  },
  baseSchemaOptions,
);

citySchema.index({ boundary: '2dsphere' });

export type CityDoc = InferSchemaType<typeof citySchema> & { _id: mongoose.Types.ObjectId };
export const City = mongoose.model('City', citySchema);
