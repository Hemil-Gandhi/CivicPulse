import mongoose, { Schema, type InferSchemaType } from 'mongoose';
import { baseSchemaOptions } from './common';

const assignmentSchema = new Schema(
  {
    issueId: { type: Schema.Types.ObjectId, ref: 'Issue', required: true, index: true },
    cityId: { type: Schema.Types.ObjectId, ref: 'City', required: true, index: true },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true, index: true },
    teamId: { type: Schema.Types.ObjectId, ref: 'Team', default: null, index: true },
    assigneeId: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    assignedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'declined', 'in_progress', 'completed', 'cancelled'],
      default: 'pending',
      index: true,
    },
    note: { type: String, maxlength: 1000, default: null },
    declineReason: { type: String, maxlength: 1000, default: null },
    acceptedAt: { type: Date, default: null },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    isSynthetic: { type: Boolean, default: false },
  },
  baseSchemaOptions,
);

assignmentSchema.index({ assigneeId: 1, status: 1 });
assignmentSchema.index({ issueId: 1, status: 1 });

export type AssignmentDoc = InferSchemaType<typeof assignmentSchema> & { _id: mongoose.Types.ObjectId };
export const Assignment = mongoose.model('Assignment', assignmentSchema);
