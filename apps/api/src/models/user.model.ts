import mongoose, { Schema, type InferSchemaType } from 'mongoose';
import type { Role } from '@civicpulse/contracts';
import { baseSchemaOptions } from './common';

export const ROLES: Role[] = [
  'citizen',
  'community_contributor',
  'field_worker',
  'department_operator',
  'supervisor',
  'city_admin',
  'platform_admin',
];

const notificationPreferencesSchema = new Schema(
  {
    inApp: { type: Boolean, default: true },
    email: { type: Boolean, default: false },
    push: { type: Boolean, default: false },
  },
  { _id: false },
);

const userSchema = new Schema(
  {
    displayName: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, trim: true, lowercase: true, maxlength: 254 },
    phone: { type: String, trim: true, maxlength: 20 },
    passwordHash: { type: String, required: true, select: false },
    roles: { type: [String], enum: ROLES, default: ['citizen'], index: true },
    cityId: { type: Schema.Types.ObjectId, ref: 'City', required: true, index: true },
    departmentIds: [{ type: Schema.Types.ObjectId, ref: 'Department' }],
    wardIds: [{ type: Schema.Types.ObjectId, ref: 'Ward' }],
    preferredLanguage: { type: String, enum: ['en', 'gu', 'hi'], default: 'en' },
    notificationPreferences: { type: notificationPreferencesSchema, default: () => ({}) },
    isVerified: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true, index: true },
    lastLoginAt: { type: Date, default: null },
    failedLoginAttempts: { type: Number, default: 0 },
    lockedUntil: { type: Date, default: null },
    consentVersion: { type: String, default: null },
    consentedAt: { type: Date, default: null },
    avatarColor: { type: String, default: '#0F766E' },
    contributionPoints: { type: Number, default: 0, min: 0 },
    badges: { type: [String], default: [] },
    passwordResetTokenHash: { type: String, select: false },
    passwordResetExpiresAt: { type: Date, select: false },
    otpHash: { type: String, select: false },
    otpExpiresAt: { type: Date, select: false },
    anonymizedAt: { type: Date, default: null },
    lastActiveAt: { type: Date, default: null },
  },
  baseSchemaOptions,
);

userSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } } });
userSchema.index({ phone: 1 }, { unique: true, partialFilterExpression: { phone: { $type: 'string' } } });
userSchema.index({ cityId: 1, roles: 1, isActive: 1 });
userSchema.index({ displayName: 'text', email: 'text' });

export type UserDoc = InferSchemaType<typeof userSchema> & { _id: mongoose.Types.ObjectId };
export const User = mongoose.model('User', userSchema);
