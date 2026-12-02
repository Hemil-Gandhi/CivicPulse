import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const followSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    issueId: { type: Schema.Types.ObjectId, ref: 'Issue', required: true, index: true },
    cityId: { type: Schema.Types.ObjectId, ref: 'City', required: true, index: true },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);

followSchema.index({ userId: 1, issueId: 1 }, { unique: true });
followSchema.index({ issueId: 1 });

export type FollowDoc = InferSchemaType<typeof followSchema> & { _id: mongoose.Types.ObjectId };
export const Follow = mongoose.model('Follow', followSchema);
