import type { Request } from 'express';
import { logger } from '../config/logger';
import { hashIp } from '../common/utils/crypto';
import { AuditLog } from '../models';

export interface AuditInput {
  action: string;
  resourceType: string;
  resourceId?: string | null;
  cityId?: string | null;
  beforeSummary?: unknown;
  afterSummary?: unknown;
}

export async function recordAudit(req: Request, input: AuditInput): Promise<void> {
  try {
    await AuditLog.create({
      actorId: req.user?.id ?? null,
      actorRole: req.user?.roles?.[0] ?? null,
      cityId: input.cityId ?? req.user?.cityId ?? null,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId ?? null,
      beforeSummary: input.beforeSummary ?? null,
      afterSummary: input.afterSummary ?? null,
      ipHash: hashIp(req.ip),
      requestId: req.id ?? null,
    });
  } catch (error) {
    // Never allow an audit write failure to erase the original operation, but
    // make the failure highly visible for operations.
    logger.error(
      { err: error, action: input.action, resourceType: input.resourceType, resourceId: input.resourceId, requestId: req.id },
      'AUDIT WRITE FAILED',
    );
  }
}

export async function recordUserAudit(
  user: { id: string; roles: string[]; cityId: string } | null | undefined,
  input: AuditInput,
): Promise<void> {
  try {
    await AuditLog.create({
      actorId: user?.id ?? null,
      actorRole: user?.roles?.[0] ?? 'system',
      cityId: input.cityId ?? user?.cityId ?? null,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId ?? null,
      beforeSummary: input.beforeSummary ?? null,
      afterSummary: input.afterSummary ?? null,
      ipHash: null,
      requestId: null,
    });
  } catch (error) {
    logger.error(
      { err: error, action: input.action, resourceType: input.resourceType, resourceId: input.resourceId },
      'User audit write failed',
    );
  }
}

export async function recordSystemAudit(input: AuditInput & { requestId?: string }): Promise<void> {
  try {
    await AuditLog.create({
      actorId: null,
      actorRole: 'system',
      cityId: input.cityId ?? null,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId ?? null,
      beforeSummary: input.beforeSummary ?? null,
      afterSummary: input.afterSummary ?? null,
      ipHash: null,
      requestId: input.requestId ?? null,
    });
  } catch (error) {
    logger.error({ err: error, action: input.action }, 'System audit write failed');
  }
}
