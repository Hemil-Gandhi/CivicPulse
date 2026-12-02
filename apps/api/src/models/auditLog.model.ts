import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const auditLogSchema = new Schema(
  {
    actorId: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    actorRole: { type: String, default: null },
    cityId: { type: Schema.Types.ObjectId, ref: 'City', default: null, index: true },
    action: { type: String, required: true, index: true },
    resourceType: { type: String, required: true, index: true },
    resourceId: { type: String, default: null, index: true },
    beforeSummary: { type: Schema.Types.Mixed, default: null },
    afterSummary: { type: Schema.Types.Mixed, default: null },
    ipHash: { type: String, default: null },
    requestId: { type: String, default: null },
    createdAt: { type: Date, default: Date.now, index: true },
  },
  { versionKey: false, minimize: false },
);

auditLogSchema.index({ cityId: 1, createdAt: -1 });
auditLogSchema.index({ resourceType: 1, resourceId: 1, createdAt: -1 });
auditLogSchema.index({ actorId: 1, createdAt: -1 });

auditLogSchema.pre('save', function enforceAppendOnly(next) {
  if (!this.isNew) {
    next(new Error('Audit logs are append-only and cannot be modified.'));
    return;
  }
  next();
});

export type AuditLogDoc = InferSchemaType<typeof auditLogSchema> & { _id: mongoose.Types.ObjectId };
export const AuditLog = mongoose.model('AuditLog', auditLogSchema);
