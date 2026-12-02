import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const duplicateDecisionSchema = new Schema(
  {
    cityId: { type: Schema.Types.ObjectId, ref: 'City', required: true, index: true },
    issueId: { type: Schema.Types.ObjectId, ref: 'Issue', required: true, index: true },
    candidateIssueId: { type: Schema.Types.ObjectId, ref: 'Issue', default: null, index: true },
    decision: { type: String, enum: ['linked', 'separate', 'merged', 'pending'], required: true },
    score: { type: Number, default: null },
    decidedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    decidedByRole: { type: String, default: null },
    note: { type: String, maxlength: 1000, default: null },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);

duplicateDecisionSchema.index({ cityId: 1, createdAt: -1 });

export type DuplicateDecisionDoc = InferSchemaType<typeof duplicateDecisionSchema> & { _id: mongoose.Types.ObjectId };
export const DuplicateDecision = mongoose.model('DuplicateDecision', duplicateDecisionSchema);
