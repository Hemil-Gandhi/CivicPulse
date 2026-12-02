import mongoose, { Schema, type InferSchemaType } from 'mongoose';
import type { IssuePriority, IssueStatus } from '@civicpulse/contracts';
import { baseSchemaOptions, geoPointSchema, workingCalendarSchema } from './common';
import { ISSUE_STATUSES } from '../domain/issueWorkflow';

const slaSnapshotSchema = new Schema(
  {
    policyId: { type: Schema.Types.ObjectId, ref: 'SlaPolicy', default: null },
    policyName: { type: String, default: null },
    policyVersion: { type: Number, default: 1 },
    acknowledgementMinutes: { type: Number, default: 1440 },
    resolutionMinutes: { type: Number, default: 4320 },
    workingCalendar: { type: workingCalendarSchema, default: () => ({}) },
    escalationRules: {
      type: [
        {
          afterMinutes: { type: Number, required: true },
          toRole: { type: String, required: true },
        },
      ],
      default: [],
    },
    acknowledgementDueAt: { type: Date, default: null },
    resolutionDueAt: { type: Date, default: null },
    acknowledgementMetAt: { type: Date, default: null },
    resolutionMetAt: { type: Date, default: null },
    acknowledgementBreachedAt: { type: Date, default: null },
    resolutionBreachedAt: { type: Date, default: null },
    escalatedLevel: { type: Number, default: 0 },
    lastEscalatedAt: { type: Date, default: null },
    pausedAt: { type: Date, default: null },
    pauseReason: { type: String, default: null },
    demoLabel: { type: String, default: null },
  },
  { _id: false },
);

const verificationSchema = new Schema(
  {
    citizenConfirmed: { type: Number, default: 0 },
    citizenChallenged: { type: Number, default: 0 },
    reporterConfirmed: { type: Boolean, default: false },
    windowEndsAt: { type: Date, default: null },
    supervisorVerifiedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    supervisorVerifiedAt: { type: Date, default: null },
    outcome: {
      type: String,
      enum: ['pending', 'citizen_verified', 'supervisor_verified', 'challenged', 'closed_unverified'],
      default: 'pending',
    },
  },
  { _id: false },
);

const aiSuggestionSchema = new Schema(
  {
    suggestedCategoryId: { type: Schema.Types.ObjectId, ref: 'Category', default: null },
    suggestedCategorySlug: { type: String, default: null },
    confidence: { type: Number, default: null, min: 0, max: 1 },
    suggestedTitle: { type: String, default: null },
    possibleSafetyImpact: { type: String, default: null },
    needsHumanReview: { type: Boolean, default: true },
    explanation: { type: String, default: null },
    modelVersion: { type: String, default: null },
    generatedAt: { type: Date, default: null },
    humanDecision: {
      categoryId: { type: Schema.Types.ObjectId, ref: 'Category', default: null },
      decidedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      decidedAt: { type: Date, default: null },
    },
  },
  { _id: false },
);

const duplicateDecisionSchema = new Schema(
  {
    candidateIssueId: { type: Schema.Types.ObjectId, ref: 'Issue', default: null },
    decision: { type: String, enum: ['linked', 'separate', 'merged', 'pending'], default: 'pending' },
    score: { type: Number, default: null },
    decidedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    decidedAt: { type: Date, default: null },
    note: { type: String, default: null, maxlength: 500 },
  },
  { _id: false },
);

const mergeHistorySchema = new Schema(
  {
    mergedIssueId: { type: Schema.Types.ObjectId, ref: 'Issue', required: true },
    mergedReferenceCode: { type: String, default: null },
    mergedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    reason: { type: String, required: true, maxlength: 500 },
    mergedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const issueSchema = new Schema(
  {
    referenceCode: { type: String, required: true, unique: true, index: true, trim: true },
    cityId: { type: Schema.Types.ObjectId, ref: 'City', required: true, index: true },
    wardId: { type: Schema.Types.ObjectId, ref: 'Ward', default: null, index: true },
    categoryId: { type: Schema.Types.ObjectId, ref: 'Category', required: true, index: true },
    reporterId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    reporterAnonymous: { type: Boolean, default: false },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, required: true, maxlength: 5000 },
    descriptionPublic: { type: String, required: true, maxlength: 5000 },
    containsPersonalInfo: { type: Boolean, default: false },
    personalInfoTypes: { type: [String], default: [] },
    status: { type: String, enum: ISSUE_STATUSES, default: 'submitted', index: true },
    priority: { type: String, enum: ['low', 'normal', 'high', 'urgent'], default: 'normal', index: true },
    priorityReason: { type: String, default: null, maxlength: 500 },
    location: { type: geoPointSchema, required: true },
    publicLocation: { type: geoPointSchema, required: true },
    locationSource: { type: String, enum: ['gps', 'map_pin', 'manual'], required: true },
    landmark: { type: String, trim: true, maxlength: 200, default: null },
    crossStreet: { type: String, trim: true, maxlength: 200, default: null },
    accessibilityImpact: { type: Boolean, default: false },
    isRecurring: { type: Boolean, default: false },
    mediaIds: [{ type: Schema.Types.ObjectId, ref: 'Media' }],
    completionMediaIds: [{ type: Schema.Types.ObjectId, ref: 'Media' }],
    relatedIssueIds: [{ type: Schema.Types.ObjectId, ref: 'Issue' }],
    duplicateOf: { type: Schema.Types.ObjectId, ref: 'Issue', default: null, index: true },
    duplicateDecision: { type: duplicateDecisionSchema, default: () => ({}) },
    mergeHistory: { type: [mergeHistorySchema], default: [] },
    assignedDepartmentId: { type: Schema.Types.ObjectId, ref: 'Department', default: null, index: true },
    assignedTeamId: { type: Schema.Types.ObjectId, ref: 'Team', default: null },
    assignedTo: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    assignmentId: { type: Schema.Types.ObjectId, ref: 'Assignment', default: null },
    sla: { type: slaSnapshotSchema, default: () => ({}) },
    verification: { type: verificationSchema, default: () => ({}) },
    aiSuggestion: { type: aiSuggestionSchema, default: null },
    moderationStatus: { type: String, enum: ['visible', 'hidden', 'restricted'], default: 'visible', index: true },
    moderationFlags: { type: [String], default: [] },
    observationCount: { type: Number, default: 0 },
    confirmationCount: { type: Number, default: 0 },
    followCount: { type: Number, default: 0 },
    reopenCount: { type: Number, default: 0 },
    version: { type: Number, default: 0 },
    submittedAt: { type: Date, default: Date.now, index: true },
    clientSubmittedAt: { type: Date, default: null },
    consentVersion: { type: String, default: null },
    consentAcceptedAt: { type: Date, default: null },
    acknowledgedAt: { type: Date, default: null },
    firstActionAt: { type: Date, default: null },
    resolvedAt: { type: Date, default: null },
    verifiedAt: { type: Date, default: null },
    closedAt: { type: Date, default: null },
    reopenedAt: { type: Date, default: null },
    lastActivityAt: { type: Date, default: Date.now, index: true },
    source: { type: String, enum: ['web', 'pwa', 'api', 'seed', 'integration'], default: 'web' },
    isSynthetic: { type: Boolean, default: false },
  },
  baseSchemaOptions,
);

issueSchema.index({ location: '2dsphere' });
issueSchema.index({ publicLocation: '2dsphere' });
issueSchema.index({ cityId: 1, status: 1, createdAt: -1 });
issueSchema.index({ cityId: 1, categoryId: 1, status: 1 });
issueSchema.index({ cityId: 1, wardId: 1, status: 1 });
issueSchema.index({ cityId: 1, assignedDepartmentId: 1, status: 1 });
issueSchema.index({ assignedTo: 1, status: 1 });
issueSchema.index({ reporterId: 1, createdAt: -1 });
issueSchema.index({ cityId: 1, sla: 1, status: 1 });
issueSchema.index({ title: 'text', description: 'text', referenceCode: 'text' });

export type IssueDoc = InferSchemaType<typeof issueSchema> & { _id: mongoose.Types.ObjectId };
export const Issue = mongoose.model('Issue', issueSchema);
