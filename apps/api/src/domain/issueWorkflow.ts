import type { IssueStatus, Role } from '@civicpulse/contracts';
import { ForbiddenError, ValidationError } from '../common/errors/AppError';
import { hasPermission } from './permissions';

export const ISSUE_STATUSES: IssueStatus[] = [
  'submitted',
  'under_review',
  'acknowledged',
  'assigned',
  'in_progress',
  'awaiting_information',
  'resolved_pending_verification',
  'resolved_verified',
  'reopened',
  'rejected',
  'closed',
  'closed_unverified',
  'merged',
];

export const OPEN_STATUSES: IssueStatus[] = [
  'submitted',
  'under_review',
  'acknowledged',
  'assigned',
  'in_progress',
  'awaiting_information',
  'reopened',
];

export const RESOLVED_STATUSES: IssueStatus[] = ['resolved_pending_verification', 'resolved_verified', 'closed', 'closed_unverified'];

export const ACTIVE_OPERATIONAL_STATUSES: IssueStatus[] = [...OPEN_STATUSES, 'resolved_pending_verification'];

export const STATUS_LABELS: Record<IssueStatus, string> = {
  submitted: 'Submitted',
  under_review: 'Under review',
  acknowledged: 'Acknowledged',
  assigned: 'Assigned',
  in_progress: 'In progress',
  awaiting_information: 'Awaiting information',
  resolved_pending_verification: 'Resolved - awaiting verification',
  resolved_verified: 'Resolved - verified',
  reopened: 'Reopened',
  rejected: 'Rejected',
  closed: 'Closed',
  closed_unverified: 'Closed - unverified',
  merged: 'Merged',
};

export interface TransitionRule {
  to: IssueStatus;
  roles: Role[];
  permission?: string;
  /** Any one of these permissions is sufficient (used where two distinct roles have equivalent rights). */
  anyOfPermissions?: string[];
  requiresReason?: boolean;
  requiresEvidence?: boolean;
  label: string;
}

const STAFF: Role[] = ['department_operator', 'supervisor', 'city_admin'];
const FIELD_AND_STAFF: Role[] = ['field_worker', 'department_operator', 'supervisor', 'city_admin'];

export const TRANSITIONS: Record<IssueStatus, TransitionRule[]> = {
  submitted: [
    { to: 'under_review', roles: STAFF, permission: 'issue:classify', label: 'Begin review' },
    { to: 'acknowledged', roles: STAFF, permission: 'issue:update_status', label: 'Acknowledge' },
    { to: 'rejected', roles: STAFF, permission: 'issue:moderate', requiresReason: true, label: 'Reject report' },
    { to: 'merged', roles: ['supervisor', 'city_admin'], permission: 'issue:merge', requiresReason: true, label: 'Merge duplicate' },
  ],
  under_review: [
    { to: 'acknowledged', roles: STAFF, permission: 'issue:update_status', label: 'Acknowledge' },
    { to: 'awaiting_information', roles: STAFF, permission: 'issue:update_status', requiresReason: true, label: 'Request information' },
    { to: 'rejected', roles: STAFF, permission: 'issue:moderate', requiresReason: true, label: 'Reject report' },
    { to: 'merged', roles: ['supervisor', 'city_admin'], permission: 'issue:merge', requiresReason: true, label: 'Merge duplicate' },
  ],
  acknowledged: [
    { to: 'assigned', roles: STAFF, permission: 'issue:assign', label: 'Assign' },
    { to: 'in_progress', roles: STAFF, permission: 'issue:update_status', label: 'Start work' },
    { to: 'awaiting_information', roles: STAFF, permission: 'issue:update_status', requiresReason: true, label: 'Request information' },
    { to: 'rejected', roles: STAFF, permission: 'issue:moderate', requiresReason: true, label: 'Reject report' },
    { to: 'merged', roles: ['supervisor', 'city_admin'], permission: 'issue:merge', requiresReason: true, label: 'Merge duplicate' },
  ],
  assigned: [
    { to: 'in_progress', roles: FIELD_AND_STAFF, permission: 'issue:update_status', label: 'Start work' },
    { to: 'acknowledged', roles: STAFF, permission: 'issue:assign', requiresReason: true, label: 'Return to queue' },
    { to: 'awaiting_information', roles: STAFF, permission: 'issue:update_status', requiresReason: true, label: 'Request information' },
    { to: 'merged', roles: ['supervisor', 'city_admin'], permission: 'issue:merge', requiresReason: true, label: 'Merge duplicate' },
  ],
  in_progress: [
    {
      to: 'resolved_pending_verification',
      roles: FIELD_AND_STAFF,
      permission: 'issue:resolve',
      requiresEvidence: true,
      label: 'Submit resolution',
    },
    { to: 'awaiting_information', roles: STAFF, permission: 'issue:update_status', requiresReason: true, label: 'Request information' },
    { to: 'merged', roles: ['supervisor', 'city_admin'], permission: 'issue:merge', requiresReason: true, label: 'Merge duplicate' },
  ],
  awaiting_information: [
    { to: 'under_review', roles: STAFF, permission: 'issue:classify', label: 'Resume review' },
    { to: 'acknowledged', roles: STAFF, permission: 'issue:update_status', label: 'Acknowledge' },
    { to: 'in_progress', roles: STAFF, permission: 'issue:update_status', label: 'Resume work' },
    { to: 'rejected', roles: STAFF, permission: 'issue:moderate', requiresReason: true, label: 'Reject report' },
    { to: 'merged', roles: ['supervisor', 'city_admin'], permission: 'issue:merge', requiresReason: true, label: 'Merge duplicate' },
  ],
  resolved_pending_verification: [
    {
      to: 'resolved_verified',
      roles: ['citizen', 'community_contributor', 'supervisor', 'city_admin'],
      anyOfPermissions: ['issue:verify', 'issue:verify_resolution'],
      label: 'Verify resolution',
    },
    { to: 'reopened', roles: ['citizen', 'community_contributor', 'supervisor', 'city_admin'], permission: 'issue:reopen', requiresReason: true, label: 'Reopen issue' },
    { to: 'closed_unverified', roles: ['supervisor', 'city_admin'], permission: 'issue:verify_resolution', requiresReason: true, label: 'Close as unverified' },
    { to: 'merged', roles: ['supervisor', 'city_admin'], permission: 'issue:merge', requiresReason: true, label: 'Merge duplicate' },
  ],
  resolved_verified: [
    { to: 'closed', roles: ['supervisor', 'city_admin'], permission: 'issue:verify_resolution', label: 'Close issue' },
    { to: 'reopened', roles: ['supervisor', 'city_admin'], permission: 'issue:reopen', requiresReason: true, label: 'Reopen issue' },
  ],
  reopened: [
    { to: 'acknowledged', roles: STAFF, permission: 'issue:update_status', label: 'Re-acknowledge' },
    { to: 'assigned', roles: STAFF, permission: 'issue:assign', label: 'Reassign' },
    { to: 'in_progress', roles: FIELD_AND_STAFF, permission: 'issue:update_status', label: 'Resume work' },
    { to: 'rejected', roles: STAFF, permission: 'issue:moderate', requiresReason: true, label: 'Reject report' },
    { to: 'merged', roles: ['supervisor', 'city_admin'], permission: 'issue:merge', requiresReason: true, label: 'Merge duplicate' },
  ],
  rejected: [
    { to: 'reopened', roles: ['supervisor', 'city_admin'], permission: 'issue:reopen', requiresReason: true, label: 'Accept appeal' },
  ],
  closed: [],
  closed_unverified: [
    { to: 'reopened', roles: ['supervisor', 'city_admin'], permission: 'issue:reopen', requiresReason: true, label: 'Reopen issue' },
  ],
  merged: [],
};

export interface TransitionInput {
  from: IssueStatus;
  to: IssueStatus;
  role: Role;
  permissions: string[];
  reason?: string | null;
  hasCompletionEvidence?: boolean;
  isAssignedWorker?: boolean;
}

export function getTransitionRule(from: IssueStatus, to: IssueStatus): TransitionRule | null {
  return TRANSITIONS[from]?.find((rule) => rule.to === to) ?? null;
}

export function canTransition(input: TransitionInput): { allowed: boolean; reason?: string } {
  const rule = getTransitionRule(input.from, input.to);
  if (!rule) return { allowed: false, reason: `The issue cannot move from ${STATUS_LABELS[input.from]} to ${STATUS_LABELS[input.to]}.` };
  if (!rule.roles.includes(input.role)) {
    return { allowed: false, reason: 'Your role cannot perform this status change.' };
  }
  if (rule.permission && !hasPermission(input.permissions, rule.permission)) {
    return { allowed: false, reason: 'You do not have the required permission for this action.' };
  }
  if (
    rule.anyOfPermissions &&
    !rule.anyOfPermissions.some((permission) => hasPermission(input.permissions, permission))
  ) {
    return { allowed: false, reason: 'You do not have the required permission for this action.' };
  }
  if (rule.requiresReason && !input.reason?.trim()) {
    return { allowed: false, reason: 'A public reason is required for this action.' };
  }
  if (rule.requiresEvidence && !input.hasCompletionEvidence) {
    return { allowed: false, reason: 'Resolution requires at least one completion evidence image.' };
  }
  if (input.role === 'field_worker' && !input.isAssignedWorker) {
    return { allowed: false, reason: 'Field workers can only update cases assigned to them.' };
  }
  return { allowed: true };
}

export function assertTransition(input: TransitionInput): TransitionRule {
  const result = canTransition(input);
  if (!result.allowed) {
    if (result.reason?.includes('permission') || result.reason?.includes('role') || result.reason?.includes('assigned')) {
      throw new ForbiddenError(result.reason);
    }
    throw new ValidationError(result.reason ?? 'Invalid status transition.');
  }
  const rule = getTransitionRule(input.from, input.to);
  if (!rule) throw new ValidationError('Invalid status transition.');
  return rule;
}

export function isOpenStatus(status: IssueStatus): boolean {
  return OPEN_STATUSES.includes(status);
}

export function isResolvedStatus(status: IssueStatus): boolean {
  return RESOLVED_STATUSES.includes(status);
}

export function isTerminalStatus(status: IssueStatus): boolean {
  return ['closed', 'merged'].includes(status);
}

export function priorityRank(priority: string): number {
  const ranks: Record<string, number> = { low: 1, normal: 2, high: 3, urgent: 4 };
  return ranks[priority] ?? 2;
}

export function statusTone(status: IssueStatus): 'neutral' | 'info' | 'warning' | 'success' | 'danger' {
  if (status === 'resolved_verified' || status === 'closed') return 'success';
  if (status === 'rejected') return 'danger';
  if (status === 'awaiting_information' || status === 'reopened' || status === 'resolved_pending_verification') return 'warning';
  if (status === 'under_review' || status === 'acknowledged' || status === 'assigned' || status === 'in_progress') return 'info';
  return 'neutral';
}
