import { DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { IssueDetail, IssueStatus, MediaItem } from '@civicpulse/contracts';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { ToastService } from '../../core/toast.service';
import { MapCanvasComponent } from '../../shared/map-canvas.component';
import { IconComponent } from '../../shared/icon.component';
import { PriorityBadgeComponent, StatusBadgeComponent } from '../../shared/status-badge.component';
import {
  formatDate,
  formatDateTime,
  observationLabel,
  statusLabel,
  timeAgo,
  timelineLabel,
} from '../../core/format';

interface StaffAction {
  to: IssueStatus;
  label: string;
  permission?: string;
  anyPermissions?: string[];
  requiresReason?: boolean;
  requiresEvidence?: boolean;
  tone?: 'primary' | 'danger' | 'neutral';
}

const STAFF_ACTIONS: Partial<Record<IssueStatus, StaffAction[]>> = {
  submitted: [
    { to: 'under_review', label: 'Begin review', permission: 'issue:classify' },
    { to: 'acknowledged', label: 'Acknowledge report', permission: 'issue:update_status' },
    { to: 'rejected', label: 'Reject report', permission: 'issue:moderate', requiresReason: true, tone: 'danger' },
  ],
  under_review: [
    { to: 'acknowledged', label: 'Acknowledge report', permission: 'issue:update_status' },
    { to: 'awaiting_information', label: 'Request information', permission: 'issue:update_status', requiresReason: true },
    { to: 'rejected', label: 'Reject report', permission: 'issue:moderate', requiresReason: true, tone: 'danger' },
  ],
  acknowledged: [
    { to: 'in_progress', label: 'Start work', permission: 'issue:update_status' },
    { to: 'awaiting_information', label: 'Request information', permission: 'issue:update_status', requiresReason: true },
    { to: 'rejected', label: 'Reject report', permission: 'issue:moderate', requiresReason: true, tone: 'danger' },
  ],
  assigned: [
    { to: 'in_progress', label: 'Start work', permission: 'issue:update_status' },
    { to: 'awaiting_information', label: 'Request information', permission: 'issue:update_status', requiresReason: true },
  ],
  in_progress: [
    {
      to: 'resolved_pending_verification',
      label: 'Submit resolution + evidence',
      permission: 'issue:resolve',
      requiresEvidence: true,
    },
    { to: 'awaiting_information', label: 'Request information', permission: 'issue:update_status', requiresReason: true },
  ],
  awaiting_information: [
    { to: 'under_review', label: 'Resume review', permission: 'issue:classify' },
    { to: 'acknowledged', label: 'Acknowledge report', permission: 'issue:update_status' },
    { to: 'in_progress', label: 'Resume work', permission: 'issue:update_status' },
    { to: 'rejected', label: 'Reject report', permission: 'issue:moderate', requiresReason: true, tone: 'danger' },
  ],
  resolved_pending_verification: [
    {
      to: 'resolved_verified',
      label: 'Verify resolution',
      anyPermissions: ['issue:verify', 'issue:verify_resolution'],
    },
    {
      to: 'reopened',
      label: 'Reopen case',
      permission: 'issue:reopen',
      requiresReason: true,
      tone: 'danger',
    },
  ],
  resolved_verified: [
    { to: 'closed', label: 'Close case', permission: 'issue:verify_resolution' },
    { to: 'reopened', label: 'Reopen case', permission: 'issue:reopen', requiresReason: true, tone: 'danger' },
  ],
  reopened: [
    { to: 'acknowledged', label: 'Re-acknowledge', permission: 'issue:update_status' },
    { to: 'in_progress', label: 'Resume work', permission: 'issue:update_status' },
    { to: 'rejected', label: 'Reject report', permission: 'issue:moderate', requiresReason: true, tone: 'danger' },
  ],
  rejected: [
    { to: 'reopened', label: 'Accept appeal + reopen', permission: 'issue:reopen', requiresReason: true },
  ],
  closed_unverified: [
    { to: 'reopened', label: 'Reopen case', permission: 'issue:reopen', requiresReason: true },
  ],
};

const SLA_LABELS: Record<string, string> = {
  on_track: 'On track',
  due_soon: 'Due soon',
  breached: 'Target breached',
  met: 'Target met',
  paused: 'Paused',
  not_applicable: 'Not applicable',
};

@Component({
  selector: 'app-issue-detail',
  imports: [
    DecimalPipe,
    RouterLink,
    IconComponent,
    StatusBadgeComponent,
    PriorityBadgeComponent,
    MapCanvasComponent,
  ],
  templateUrl: './issue-detail.page.html',
  styleUrl: './issue-detail.page.scss',
})
export class IssueDetailPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  readonly issue = signal<IssueDetail | null>(null);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly actionBusy = signal(false);
  readonly observationBusy = signal(false);
  readonly selectedAction = signal<StaffAction | null>(null);
  readonly actionNote = signal('');
  readonly evidenceFile = signal<File | null>(null);
  readonly challengeOpen = signal(false);
  readonly challengeNote = signal('');

  readonly mapIssues = computed(() => {
    const item = this.issue();
    return item ? [item] : [];
  });

  readonly mapCenter = computed<[number, number]>(() => {
    const item = this.issue();
    return item ? item.location.coordinates : [73.1812, 22.3072];
  });

  readonly photos = computed(() =>
    (this.issue()?.media ?? []).filter((media) => Boolean(media.publicUrl ?? media.thumbnailUrl)),
  );

  readonly resolutionPhotos = computed(() =>
    (this.issue()?.resolutionEvidence ?? []).filter((media) =>
      Boolean(media.publicUrl ?? media.thumbnailUrl),
    ),
  );

  readonly staffActions = computed(() => {
    const item = this.issue();
    const user = this.auth.user();
    if (!item?.canOperate || !user) return [];
    const permissions = user.permissions ?? [];
    return (STAFF_ACTIONS[item.status] ?? []).filter((action) => {
      if (action.permission && !permissions.includes(action.permission)) return false;
      if (
        action.anyPermissions &&
        !action.anyPermissions.some((permission) => permissions.includes(permission))
      ) {
        return false;
      }
      return true;
    });
  });

  readonly progress = computed(() => {
    const status = this.issue()?.status ?? 'submitted';
    const reached = (statuses: IssueStatus[]) => statuses.includes(status);
    return [
      { label: 'Report submitted', done: true, current: status === 'submitted' },
      {
        label: 'Acknowledged',
        done: reached([
          'acknowledged',
          'assigned',
          'in_progress',
          'resolved_pending_verification',
          'resolved_verified',
          'closed',
        ]),
        current: status === 'acknowledged' || status === 'assigned',
      },
      {
        label: 'Work in progress',
        done: reached([
          'in_progress',
          'resolved_pending_verification',
          'resolved_verified',
          'closed',
        ]),
        current: status === 'in_progress',
      },
      {
        label: 'Awaiting verification',
        done: reached(['resolved_pending_verification', 'resolved_verified', 'closed']),
        current: status === 'resolved_pending_verification',
      },
      {
        label: 'Resolved',
        done: reached(['resolved_verified', 'closed']),
        current: status === 'resolved_verified' || status === 'closed',
      },
    ];
  });

  ngOnInit(): void {
    void this.load();
  }

  async load(showSpinner = true): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.error.set('This report could not be found.');
      this.loading.set(false);
      return;
    }
    if (showSpinner) this.loading.set(true);
    this.error.set('');
    try {
      const response = await this.api.get<IssueDetail>(`/issues/${id}`);
      this.issue.set(response.data);
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'The report could not be loaded.');
    } finally {
      this.loading.set(false);
    }
  }

  slaLabel(state: string | undefined): string {
    return state ? (SLA_LABELS[state] ?? state) : 'Not set';
  }

  statusName(status: IssueStatus): string {
    return statusLabel(status);
  }

  timelineName(eventType: string): string {
    return timelineLabel(eventType);
  }

  observationName(type: string): string {
    return observationLabel(type);
  }

  mediaSource(media: MediaItem): string {
    return media.thumbnailUrl ?? media.publicUrl ?? '';
  }

  trackMedia(_index: number, media: MediaItem): string {
    return media.id;
  }

  async toggleFollow(): Promise<void> {
    const item = this.issue();
    if (!item) return;
    if (!this.requireLogin()) return;
    try {
      if (item.isFollowing) {
        const response = await this.api.delete<{ following: boolean; followCount: number }>(
          `/issues/${item.id}/follow`,
        );
        this.issue.set({
          ...item,
          isFollowing: response.data.following,
          followCount: response.data.followCount,
        });
        this.toast.show('You will no longer receive updates for this report.', 'info');
      } else {
        const response = await this.api.post<{ following: boolean; followCount: number }>(
          `/issues/${item.id}/follow`,
        );
        this.issue.set({
          ...item,
          isFollowing: response.data.following,
          followCount: response.data.followCount,
        });
        this.toast.show('Following this report. You will see new updates here.', 'success');
      }
    } catch (error) {
      this.toast.error(error instanceof Error ? error.message : 'Could not update your follow.');
    }
  }

  async addObservation(type: 'confirm' | 'still_present' | 'resolution_confirm'): Promise<void> {
    const item = this.issue();
    if (!item || !this.requireLogin()) return;
    this.observationBusy.set(true);
    try {
      const response = await this.api.post<IssueDetail>(`/issues/${item.id}/observations`, {
        type,
        mediaIds: [],
      });
      this.issue.set(response.data);
      const messages: Record<string, string> = {
        confirm: 'Confirmation added. Thank you for strengthening this report.',
        still_present: 'Marked as still present. The city team can see the latest community signal.',
        resolution_confirm: 'Resolution confirmed. Thank you for helping verify the fix.',
      };
      this.toast.success(messages[type] ?? 'Update added.');
    } catch (error) {
      this.toast.error(error instanceof Error ? error.message : 'Your update could not be added.');
    } finally {
      this.observationBusy.set(false);
    }
  }

  async challengeResolution(): Promise<void> {
    const item = this.issue();
    if (!item || !this.requireLogin()) return;
    const reason = this.challengeNote().trim();
    if (reason.length < 10) {
      this.toast.error('Add at least 10 characters explaining what still needs fixing.');
      return;
    }
    this.observationBusy.set(true);
    try {
      const response = await this.api.post<IssueDetail>(`/issues/${item.id}/challenge-resolution`, {
        reason,
        mediaIds: [],
      });
      this.issue.set(response.data);
      this.challengeOpen.set(false);
      this.challengeNote.set('');
      this.toast.show('Resolution challenged. The case has been sent back for review.', 'warning');
    } catch (error) {
      this.toast.error(error instanceof Error ? error.message : 'The challenge could not be submitted.');
    } finally {
      this.observationBusy.set(false);
    }
  }

  selectAction(action: StaffAction): void {
    this.selectedAction.set(action);
    this.actionNote.set('');
    this.evidenceFile.set(null);
  }

  cancelAction(): void {
    this.selectedAction.set(null);
    this.actionNote.set('');
    this.evidenceFile.set(null);
  }

  onEvidenceSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.evidenceFile.set(input.files?.[0] ?? null);
  }

  async submitAction(): Promise<void> {
    const item = this.issue();
    const action = this.selectedAction();
    if (!item || !action) return;
    const note = this.actionNote().trim();
    if (action.requiresReason && note.length < 10) {
      this.toast.error('Add a public note of at least 10 characters explaining this decision.');
      return;
    }
    const existingEvidence = item.resolutionEvidence?.length ?? 0;
    if (action.requiresEvidence && !this.evidenceFile() && existingEvidence === 0) {
      this.toast.error('Attach a completion photo before submitting a resolution.');
      return;
    }

    this.actionBusy.set(true);
    try {
      let evidenceIds: string[] = [];
      const file = this.evidenceFile();
      if (file) {
        const media = await this.api.upload(file, 'completion');
        evidenceIds = [media.id];
      }
      await this.api.patch(`/operations/issues/${item.id}/status`, {
        to: action.to,
        reason: note || undefined,
        publicNote: note || undefined,
        evidenceIds,
      });
      this.toast.success(`Case updated to “${statusLabel(action.to)}”.`);
      this.cancelAction();
      await this.load(false);
    } catch (error) {
      this.toast.error(error instanceof Error ? error.message : 'The case could not be updated.');
    } finally {
      this.actionBusy.set(false);
    }
  }

  async copyLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(window.location.href);
      this.toast.show('Report link copied to your clipboard.', 'info');
    } catch {
      this.toast.error('The link could not be copied. You can copy it from the address bar.');
    }
  }

  requireLogin(): boolean {
    if (this.auth.isLoggedIn()) return true;
    void this.router.navigate(['/login'], {
      queryParams: { redirect: this.router.url },
    });
    return false;
  }

  date(value: string | null | undefined): string {
    return formatDate(value);
  }

  dateTime(value: string | null | undefined): string {
    return formatDateTime(value);
  }

  age(value: string | null | undefined): string {
    return timeAgo(value);
  }
}
