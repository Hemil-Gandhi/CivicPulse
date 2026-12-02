import type { IssuePriority, IssueStatus } from '@civicpulse/contracts';

export const STATUS_LABELS: Record<IssueStatus, string> = {
  submitted: 'Submitted',
  under_review: 'Under review',
  acknowledged: 'Acknowledged',
  assigned: 'Assigned',
  in_progress: 'In progress',
  awaiting_information: 'Information needed',
  resolved_pending_verification: 'Awaiting verification',
  resolved_verified: 'Resolved',
  reopened: 'Reopened',
  rejected: 'Rejected',
  closed: 'Closed',
  closed_unverified: 'Closed unverified',
  merged: 'Merged',
};

export const OPEN_STATUSES: IssueStatus[] = [
  'submitted',
  'under_review',
  'acknowledged',
  'assigned',
  'in_progress',
  'awaiting_information',
  'reopened',
];

export const PRIORITY_LABELS: Record<IssuePriority, string> = {
  low: 'Low',
  normal: 'Normal',
  high: 'High',
  urgent: 'Urgent',
};

export function statusLabel(status: IssueStatus): string {
  return STATUS_LABELS[status] ?? status;
}

export function statusTone(status: IssueStatus): 'neutral' | 'info' | 'warning' | 'success' | 'danger' {
  if (status === 'resolved_verified' || status === 'closed') return 'success';
  if (status === 'rejected') return 'danger';
  if (
    status === 'awaiting_information' ||
    status === 'reopened' ||
    status === 'resolved_pending_verification'
  ) {
    return 'warning';
  }
  if (
    status === 'under_review' ||
    status === 'acknowledged' ||
    status === 'assigned' ||
    status === 'in_progress'
  ) {
    return 'info';
  }
  return 'neutral';
}

export function isOpenStatus(status: IssueStatus): boolean {
  return OPEN_STATUSES.includes(status);
}

export function priorityTone(priority: IssuePriority): 'neutral' | 'info' | 'warning' | 'danger' {
  if (priority === 'urgent') return 'danger';
  if (priority === 'high') return 'warning';
  if (priority === 'normal') return 'info';
  return 'neutral';
}

export function priorityLabel(priority: IssuePriority | string): string {
  return PRIORITY_LABELS[priority as IssuePriority] ?? titleCase(String(priority));
}

export function timeAgo(value: string | null | undefined): string {
  if (!value) return '';
  const then = new Date(value).getTime();
  if (!Number.isFinite(then)) return '';
  const diff = Math.max(0, Date.now() - then);
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 31) return `${days}d ago`;
  const months = Math.floor(days / 30.44);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(days / 365.25)}y ago`;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function formatHours(hours: number | null | undefined): string {
  if (hours === null || hours === undefined || !Number.isFinite(hours)) return '—';
  if (hours < 1) return `${Math.round(hours * 60)} min`;
  if (hours < 24) return `${hours.toFixed(1)} h`;
  return `${(hours / 24).toFixed(1)} days`;
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const percent = value > 1 ? value : value * 100;
  return `${Math.round(percent)}%`;
}

export function initials(name: string | null | undefined): string {
  if (!name) return 'CP';
  const parts = name
    .split(/\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return 'CP';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

export function titleCase(value: string): string {
  return value
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

export function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const prefix = `${name}=`;
  for (const part of document.cookie.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return null;
}

export function timelineLabel(eventType: string): string {
  const labels: Record<string, string> = {
    created: 'Report created',
    edited: 'Report updated',
    status_changed: 'Status updated',
    acknowledged: 'Acknowledged',
    assigned: 'Assigned to a department',
    work_started: 'Work started',
    evidence_added: 'Evidence added',
    observation_added: 'Community update',
    resolution_submitted: 'Resolution submitted',
    resolution_confirmed: 'Resolution confirmed',
    resolution_challenged: 'Resolution challenged',
    reopened: 'Issue reopened',
    merged: 'Linked to another report',
    moderated: 'Moderation update',
    appeal_submitted: 'Appeal submitted',
    verification_window_closed: 'Verification window closed',
    sla_breached: 'Service target breached',
    note_added: 'Update added',
  };
  return labels[eventType] ?? titleCase(eventType);
}

export function observationLabel(type: string): string {
  const labels: Record<string, string> = {
    confirm: 'Confirmed this issue',
    still_present: 'Saw this still present',
    additional_context: 'Added context',
    resolution_confirm: 'Confirmed the resolution',
    resolution_challenge: 'Challenged the resolution',
  };
  return labels[type] ?? titleCase(type);
}

export function roleLabel(role: string): string {
  const labels: Record<string, string> = {
    citizen: 'Citizen',
    community_contributor: 'Community contributor',
    field_worker: 'Field worker',
    department_operator: 'Department operator',
    supervisor: 'Supervisor',
    city_admin: 'City administrator',
    platform_admin: 'Platform administrator',
  };
  return labels[role] ?? titleCase(role);
}
