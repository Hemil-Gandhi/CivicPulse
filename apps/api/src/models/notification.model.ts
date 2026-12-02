import mongoose, { Schema, type InferSchemaType } from 'mongoose';
import { baseSchemaOptions } from './common';

const notificationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    cityId: { type: Schema.Types.ObjectId, ref: 'City', required: true, index: true },
    issueId: { type: Schema.Types.ObjectId, ref: 'Issue', default: null, index: true },
    type: {
      type: String,
      required: true,
      enum: [
        'report_received',
        'needs_information',
        'acknowledged',
        'assigned',
        'status_changed',
        'work_started',
        'evidence_uploaded',
        'verification_requested',
        'issue_reopened',
        'issue_resolved',
        'neighbourhood_update',
        'sla_escalation',
        'comment',
        'moderation',
        'system',
      ],
    },
    title: { type: String, required: true, maxlength: 200 },
    body: { type: String, required: true, maxlength: 1000 },
    data: { type: Schema.Types.Mixed, default: {} },
    readAt: { type: Date, default: null },
    deliveryChannels: { type: [String], default: ['in_app'] },
    deliveryStatus: { type: String, enum: ['pending', 'sent', 'failed', 'skipped'], default: 'sent' },
    isSynthetic: { type: Boolean, default: false },
  },
  baseSchemaOptions,
);

notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, readAt: 1 });

export type NotificationDoc = InferSchemaType<typeof notificationSchema> & { _id: mongoose.Types.ObjectId };
export const Notification = mongoose.model('Notification', notificationSchema);
