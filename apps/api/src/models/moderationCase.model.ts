import mongoose, { Schema, type InferSchemaType } from 'mongoose';
import { baseSchemaOptions } from './common';

const moderationCaseSchema = new Schema(
  {
    cityId: { type: Schema.Types.ObjectId, ref: 'City', required: true, index: true },
    issueId: { type: Schema.Types.ObjectId, ref: 'Issue', default: null, index: true },
    targetType: { type: String, enum: ['issue', 'observation', 'media', 'comment'], default: 'issue' },
    targetId: { type: String, required: true },
    reportedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    reason: {
      type: String,
      enum: ['spam', 'duplicate', 'personal_information', 'abusive_content', 'irrelevant', 'misinformation', 'other', 'automated_flag'],
      required: true,
    },
    details: { type: String, maxlength: 2000, default: null },
    status: { type: String, enum: ['open', 'in_review', 'resolved', 'dismissed'], default: 'open', index: true },
    actionTaken: { type: String, default: null },
    moderatorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    moderatorNote: { type: String, maxlength: 2000, default: null },
    resolvedAt: { type: Date, default: null },
    isSynthetic: { type: Boolean, default: false },
  },
  baseSchemaOptions,
);

moderationCaseSchema.index({ cityId: 1, status: 1, createdAt: -1 });
moderationCaseSchema.index({ issueId: 1, status: 1 });

export type ModerationCaseDoc = InferSchemaType<typeof moderationCaseSchema> & { _id: mongoose.Types.ObjectId };
export const ModerationCase = mongoose.model('ModerationCase', moderationCaseSchema);
