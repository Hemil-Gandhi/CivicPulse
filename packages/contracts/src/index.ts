/**
 * Shared API contracts used by the Angular client and Node API.
 * Keep this file dependency-free so it can be consumed by both runtimes.
 */

export type Role =
  | 'citizen'
  | 'community_contributor'
  | 'field_worker'
  | 'department_operator'
  | 'supervisor'
  | 'city_admin'
  | 'platform_admin';

export type IssueStatus =
  | 'submitted'
  | 'under_review'
  | 'acknowledged'
  | 'assigned'
  | 'in_progress'
  | 'awaiting_information'
  | 'resolved_pending_verification'
  | 'resolved_verified'
  | 'reopened'
  | 'rejected'
  | 'closed'
  | 'closed_unverified'
  | 'merged';

export type IssuePriority = 'low' | 'normal' | 'high' | 'urgent';
export type LocationSource = 'gps' | 'map_pin' | 'manual';
export type ObservationType =
  | 'confirm'
  | 'still_present'
  | 'additional_context'
  | 'resolution_confirm'
  | 'resolution_challenge';
export type MediaVisibility = 'public' | 'private' | 'staff';
export type ModerationStatus = 'pending' | 'approved' | 'rejected' | 'restricted';
export type SlaState = 'on_track' | 'due_soon' | 'breached' | 'met' | 'paused' | 'not_applicable';
export type NotificationType =
  | 'report_received'
  | 'needs_information'
  | 'acknowledged'
  | 'assigned'
  | 'status_changed'
  | 'work_started'
  | 'evidence_uploaded'
  | 'verification_requested'
  | 'issue_reopened'
  | 'issue_resolved'
  | 'neighbourhood_update'
  | 'sla_escalation'
  | 'comment'
  | 'moderation'
  | 'system';

export interface ApiMeta {
  requestId: string;
  page?: number;
  pageSize?: number;
  total?: number;
  nextCursor?: string | null;
  [key: string]: unknown;
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta: ApiMeta;
}

export interface ApiErrorBody {
  success: false;
  error: {
    code: string;
    message: string;
    details?: Array<{ field?: string; message: string; code?: string }>;
  };
  meta: ApiMeta;
}

export interface GeoPoint {
  type: 'Point';
  coordinates: [number, number];
}

export interface SessionUser {
  id: string;
  displayName: string;
  email: string;
  phone?: string | null;
  roles: Role[];
  cityId: string;
  cityName?: string;
  preferredLanguage: string;
  isVerified: boolean;
  avatarColor?: string;
  notificationPreferences: {
    inApp: boolean;
    email: boolean;
    push: boolean;
  };
  permissions: string[];
}

export interface AuthResponse {
  user: SessionUser;
  accessToken: string;
  accessTokenExpiresIn: number;
  csrfToken: string;
}

export interface Category {
  id: string;
  name: string;
  nameGu?: string;
  slug: string;
  description?: string;
  icon: string;
  color: string;
  requiredMedia: boolean;
  departmentId?: string | null;
  isActive: boolean;
  sortOrder: number;
  slaPolicyId?: string | null;
}

export interface Ward {
  id: string;
  name: string;
  code: string;
  zone?: string;
  issueCount?: number;
}

export interface Department {
  id: string;
  name: string;
  code: string;
  categoryIds: string[];
  isActive: boolean;
}

export interface Team {
  id: string;
  name: string;
  departmentId: string;
  wardIds: string[];
  isActive: boolean;
  memberCount?: number;
}

export interface MediaItem {
  id: string;
  mimeType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  visibility: MediaVisibility;
  moderationStatus: ModerationStatus;
  publicUrl: string | null;
  thumbnailUrl: string | null;
  createdAt: string;
  caption?: string | null;
}

export interface IssueSummary {
  id: string;
  referenceCode: string;
  title: string;
  description: string;
  status: IssueStatus;
  priority: IssuePriority;
  category: Pick<Category, 'id' | 'name' | 'slug' | 'icon' | 'color'> & { nameGu?: string };
  ward?: Pick<Ward, 'id' | 'name' | 'code'> | null;
  location: GeoPoint;
  locationSource: LocationSource;
  landmark?: string | null;
  media: MediaItem[];
  confirmationCount: number;
  observationCount: number;
  followCount: number;
  isFollowing?: boolean;
  isOwner?: boolean;
  reporterDisplayName?: string;
  assignedDepartment?: Pick<Department, 'id' | 'name'> | null;
  sla?: {
    state: SlaState;
    acknowledgementDueAt: string | null;
    resolutionDueAt: string | null;
    resolutionBreachedAt?: string | null;
  };
  submittedAt: string;
  acknowledgedAt?: string | null;
  resolvedAt?: string | null;
  verifiedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  distanceMeters?: number;
  isSynthetic?: boolean;
  moderationStatus?: 'visible' | 'hidden' | 'restricted';
  aiSuggestion?: {
    suggestedCategory?: string | null;
    confidence?: number | null;
    suggestedTitle?: string | null;
    needsHumanReview?: boolean;
    modelVersion?: string | null;
  } | null;
}

export interface TimelineEvent {
  id: string;
  eventType: string;
  fromStatus: IssueStatus | null;
  toStatus: IssueStatus | null;
  actorRole?: string | null;
  actorDisplayName?: string | null;
  publicNote?: string | null;
  internalNote?: string | null;
  reasonCode?: string | null;
  source: 'citizen' | 'operator' | 'field_worker' | 'system' | 'integration';
  evidence: MediaItem[];
  createdAt: string;
}

export interface Observation {
  id: string;
  type: ObservationType;
  description?: string | null;
  userDisplayName: string;
  isVerifiedContributor: boolean;
  media: MediaItem[];
  createdAt: string;
  isMine?: boolean;
}

export interface IssueDetail extends IssueSummary {
  timeline: TimelineEvent[];
  observations: Observation[];
  internalNotes?: TimelineEvent[];
  reporter?: {
    displayName: string;
    isVerified: boolean;
  } | null;
  assignment?: {
    id: string;
    teamName?: string | null;
    assigneeName?: string | null;
    status: string;
    acceptedAt?: string | null;
    startedAt?: string | null;
    completedAt?: string | null;
  } | null;
  duplicateCandidates?: Array<{
    id: string;
    referenceCode: string;
    title: string;
    distanceMeters: number;
    score: number;
  }>;
  resolutionEvidence?: MediaItem[];
  verification?: {
    required: boolean;
    citizenConfirmed: number;
    citizenChallenged: number;
    windowEndsAt?: string | null;
  };
  canEdit?: boolean;
  canChallenge?: boolean;
  canVerify?: boolean;
  canOperate?: boolean;
  descriptionRaw?: string;
  linked?: boolean;
  linkedFromReference?: string | null;
}

export interface Notification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  readAt?: string | null;
  createdAt: string;
}

export interface SlaPolicy {
  id: string;
  name: string;
  categoryId: string | null;
  priority: IssuePriority;
  acknowledgementMinutes: number;
  resolutionMinutes: number;
  workingCalendar: {
    days: number[];
    startMinute: number;
    endMinute: number;
    timezone: string;
  };
  escalationRules: Array<{ afterMinutes: number; toRole: Role }>;
  version: number;
  effectiveFrom: string;
  effectiveTo?: string | null;
  isActive: boolean;
}

export interface AnalyticsOverview {
  periodDays: number;
  generatedAt: string;
  totals: {
    issues: number;
    open: number;
    resolved: number;
    verifiedResolutions: number;
    overdue: number;
    unassigned: number;
  };
  rates: {
    verifiedResolutionRate: number | null;
    reopenRate: number | null;
    slaComplianceRate: number | null;
    duplicateReductionRate: number | null;
  };
  medians: {
    timeToAcknowledgementHours: number | null;
    timeToResolutionHours: number | null;
  };
  participation: {
    activeCitizens: number;
    observations: number;
    confirmations: number;
  };
}

export interface BreakdownItem {
  key: string;
  label: string;
  count: number;
  open: number;
  resolved: number;
  overdue: number;
  medianResolutionHours?: number | null;
  suppressed?: boolean;
}

export interface PublicCitySummary {
  city: { name: string; slug: string; state: string; country: string };
  generatedAt: string;
  coverageNote: string;
  totals: {
    issues: number;
    open: number;
    resolved: number;
    overdue: number;
  };
  rates: {
    verifiedResolutionRate: number | null;
    medianResolutionHours: number | null;
  };
  byCategory: Array<{ key: string; label: string; count: number; open: number; resolved: number; suppressed?: boolean }>;
  byWard: Array<{ key: string; label: string; count: number; open: number; resolved: number; suppressed?: boolean }>;
  recentIssues: IssueSummary[];
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  nextCursor?: string | null;
}
