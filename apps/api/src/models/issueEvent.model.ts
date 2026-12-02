import mongoose, { Schema, type InferSchemaType } from 'mongoose';
import { baseSchemaOptions } from './common';

const issueEventSchema = new Schema(
  {
    issueId: { type: Schema.Types.ObjectId, ref: 'Issue', required: true, index: true },
    cityId: { type: Schema.Types.ObjectId, ref: 'City', required: true, index: true },
    eventType: {
      type: String,
      required: true,
      enum: [
        'created',
        'edited',
        'status_changed',
        'acknowledged',
        'assigned',
        'unassigned',
        'work_started',
        'note_added',
        'evidence_added',
        'observation_added',
        'resolution_submitted',
        'resolution_confirmed',
        'resolution_challenged',
        'reopened',
        'escalated',
        'merged',
        'moderated',
        'appeal_submitted',
        'verification_window_closed',
        'sla_breached',
        'priority_changed',
        'transferred',
      ],
    },
    fromStatus: { type: String, default: null },
    toStatus: { type: String, default: null },
    actorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    actorRole: { type: String, default: null },
    actorDisplayName: { type: String, default: null },
    publicNote: { type: String, default: null, maxlength: 2000 },
    internalNote: { type: String, default: null, maxlength: 4000 },
    reasonCode: { type: String, default: null, maxlength: 80 },
    evidenceIds: [{ type: Schema.Types.ObjectId, ref: 'Media' }],
    source: { type: String, enum: ['citizen', 'operator', 'field_worker', 'system', 'integration'], default: 'system' },
    metadata: { type: Schema.Types.Mixed, default: null },
    createdAt: { type: Date, default: Date.now, index: true },
  },
  { versionKey: false, minimize: false },
);

issueEventSchema.index({ issueId: 1, createdAt: 1 });
issueEventSchema.index({ cityId: 1, createdAt: -1 });

// Timeline events are append-only. Corrections must be new events.
issueEventSchema.pre('save', function enforceAppendOnly(next) {
  if (!this.isNew) {
    next(new Error('Issue timeline events are append-only and cannot be modified.'));
    return;
  }
  next();
});

issueEventSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany'], function blockMutation(next) {
  next(new Error('Issue timeline events are append-only.'));
});

export type IssueEventDoc = InferSchemaType<typeof issueEventSchema> & { _id: mongoose.Types.ObjectId };
export const IssueEvent = mongoose.model('IssueEvent', issueEventSchema);
