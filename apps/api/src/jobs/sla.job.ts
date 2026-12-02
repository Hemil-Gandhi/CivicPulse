import { env } from '../config/env';
import { logger } from '../config/logger';
import { ACTIVE_OPERATIONAL_STATUSES } from '../domain/issueWorkflow';
import { escalationDue } from '../domain/sla';
import { Issue, Follow } from '../models';
import { addIssueEvent } from '../services/issueEvent.service';
import { notifyStaffRoles, notifyUsers } from '../services/notification.service';
import { recordSystemAudit } from '../services/audit.service';

export async function runSlaCheck(now = new Date()): Promise<{ checked: number; breached: number; escalated: number }> {
  const issues = await Issue.find({
    status: { $in: ACTIVE_OPERATIONAL_STATUSES },
    'sla.resolutionDueAt': { $ne: null },
  })
    .select('_id cityId referenceCode title status assignedDepartmentId sla')
    .limit(500)
    .lean();

  let breached = 0;
  let escalated = 0;

  for (const issue of issues) {
    const sla = issue.sla as Record<string, any> | undefined;
    if (!sla) continue;

    if (sla['acknowledgementDueAt'] && !sla['acknowledgementMetAt'] && !sla['acknowledgementBreachedAt']) {
      const due = new Date(String(sla['acknowledgementDueAt']));
      if (now.getTime() > due.getTime()) {
        const updated = await Issue.findOneAndUpdate(
          { _id: issue._id, 'sla.acknowledgementBreachedAt': null },
          { $set: { 'sla.acknowledgementBreachedAt': now } },
          { new: true },
        );
        if (updated) {
          breached += 1;
          await addIssueEvent({
            issueId: String(issue._id),
            cityId: String(issue.cityId),
            eventType: 'sla_breached',
            publicNote: 'The acknowledgement target for this report has passed.',
            internalNote: 'SLA acknowledgement target breached.',
            reasonCode: 'SLA_ACK_BREACH',
            source: 'system',
            createdAt: now,
          });
          await notifyStaffRoles({
            cityId: String(issue.cityId),
            roles: ['department_operator', 'supervisor', 'city_admin'],
            departmentId: issue.assignedDepartmentId ? String(issue.assignedDepartmentId) : null,
            payload: {
              type: 'sla_escalation',
              title: `Acknowledgement overdue: ${issue.referenceCode}`,
              body: `The acknowledgement target for "${issue.title}" has passed. Review the queue.`,
              cityId: String(issue.cityId),
              issueId: String(issue._id),
              data: { issueId: String(issue._id), referenceCode: issue.referenceCode, breach: 'acknowledgement' },
            },
          });
        }
      }
    }

    if (sla['resolutionDueAt'] && !sla['resolutionMetAt'] && !sla['resolutionBreachedAt']) {
      const due = new Date(String(sla['resolutionDueAt']));
      if (now.getTime() > due.getTime()) {
        const updated = await Issue.findOneAndUpdate(
          { _id: issue._id, 'sla.resolutionBreachedAt': null },
          { $set: { 'sla.resolutionBreachedAt': now } },
          { new: true },
        );
        if (updated) {
          breached += 1;
          await addIssueEvent({
            issueId: String(issue._id),
            cityId: String(issue.cityId),
            eventType: 'sla_breached',
            publicNote: 'The resolution target for this report has passed.',
            internalNote: 'SLA resolution target breached.',
            reasonCode: 'SLA_RESOLUTION_BREACH',
            source: 'system',
            createdAt: now,
          });
          await notifyStaffRoles({
            cityId: String(issue.cityId),
            roles: ['department_operator', 'supervisor', 'city_admin'],
            departmentId: issue.assignedDepartmentId ? String(issue.assignedDepartmentId) : null,
            payload: {
              type: 'sla_escalation',
              title: `Resolution overdue: ${issue.referenceCode}`,
              body: `The resolution target for "${issue.title}" has passed. Review or escalate the case.`,
              cityId: String(issue.cityId),
              issueId: String(issue._id),
              data: { issueId: String(issue._id), referenceCode: issue.referenceCode, breach: 'resolution' },
            },
          });
        }
      }
    }

    const breachAtRaw = sla['resolutionBreachedAt'];
    if (breachAtRaw) {
      const rules = Array.isArray(sla['escalationRules']) ? (sla['escalationRules'] as Array<{ afterMinutes: number }>) : [];
      const level = escalationDue(new Date(String(breachAtRaw)), rules, now);
      if (level && level > Number(sla['escalatedLevel'] ?? 0)) {
        const updated = await Issue.findOneAndUpdate(
          { _id: issue._id, 'sla.escalatedLevel': { $lt: level } },
          { $set: { 'sla.escalatedLevel': level, 'sla.lastEscalatedAt': now } },
          { new: true },
        );
        if (updated) {
          escalated += 1;
          await addIssueEvent({
            issueId: String(issue._id),
            cityId: String(issue.cityId),
            eventType: 'escalated',
            publicNote: 'This case has been escalated for review.',
            internalNote: `SLA escalation level ${level} triggered.`,
            reasonCode: 'SLA_ESCALATION',
            source: 'system',
            createdAt: now,
            metadata: { level },
          });
          await notifyStaffRoles({
            cityId: String(issue.cityId),
            roles: ['supervisor', 'city_admin'],
            departmentId: issue.assignedDepartmentId ? String(issue.assignedDepartmentId) : null,
            payload: {
              type: 'sla_escalation',
              title: `Escalated: ${issue.referenceCode}`,
              body: `SLA escalation level ${level} for "${issue.title}".`,
              cityId: String(issue.cityId),
              issueId: String(issue._id),
              data: { issueId: String(issue._id), referenceCode: issue.referenceCode, level },
            },
          });
          await recordSystemAudit({
            cityId: String(issue.cityId),
            action: 'sla.escalated',
            resourceType: 'Issue',
            resourceId: String(issue._id),
            afterSummary: { level },
          });
        }
      }
    }
  }

  if (breached > 0 || escalated > 0) {
    logger.info({ checked: issues.length, breached, escalated }, 'SLA check completed');
  }
  return { checked: issues.length, breached, escalated };
}

export async function runVerificationWindowCheck(now = new Date()): Promise<{ checked: number; closed: number }> {
  const issues = await Issue.find({
    status: 'resolved_pending_verification',
    'verification.windowEndsAt': { $ne: null, $lte: now },
  })
    .select('_id cityId referenceCode title reporterId status verification')
    .limit(200)
    .lean();

  let closed = 0;
  for (const issue of issues) {
    const updated = await Issue.findOneAndUpdate(
      { _id: issue._id, status: 'resolved_pending_verification' },
      {
        $set: {
          status: 'closed_unverified',
          closedAt: now,
          lastActivityAt: now,
          'verification.outcome': 'closed_unverified',
        },
        $inc: { version: 1 },
      },
      { new: true },
    );
    if (!updated) continue;
    closed += 1;
    await addIssueEvent({
      issueId: String(issue._id),
      cityId: String(issue.cityId),
      eventType: 'verification_window_closed',
      fromStatus: 'resolved_pending_verification',
      toStatus: 'closed_unverified',
      publicNote: 'The citizen verification window ended without a response. This closure is recorded as unverified.',
      internalNote: 'Verification window expired; closed as unverified per city policy.',
      reasonCode: 'VERIFICATION_WINDOW_EXPIRED',
      source: 'system',
      createdAt: now,
    });

    const followers = await Follow.find({ issueId: issue._id }).select('userId').lean();
    await notifyUsers(
      [String(issue.reporterId), ...followers.map((follow) => String(follow.userId))],
      {
        type: 'issue_resolved',
        title: `Closed unverified: ${issue.referenceCode}`,
        body: `The verification window for "${issue.title}" ended without a citizen response. It was not labelled citizen-verified.`,
        cityId: String(issue.cityId),
        issueId: String(issue._id),
        data: { issueId: String(issue._id), referenceCode: issue.referenceCode, outcome: 'closed_unverified' },
      },
    );
  }
  return { checked: issues.length, closed };
}

export async function runRetentionCleanup(): Promise<{ orphanMedia: number }> {
  const { cleanupOrphanMedia } = await import('../modules/media/media.service');
  const orphanMedia = await cleanupOrphanMedia(24);
  if (orphanMedia > 0) logger.info({ orphanMedia }, 'Orphan media cleaned up');
  return { orphanMedia };
}

export function schedulerEnabled(): boolean {
  return env.START_SCHEDULER;
}
