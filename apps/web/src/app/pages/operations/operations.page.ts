import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { IssuePriority, IssueSummary } from '@civicpulse/contracts';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { IconComponent } from '../../shared/icon.component';
import { PriorityBadgeComponent, StatusBadgeComponent } from '../../shared/status-badge.component';
import {
  OPEN_STATUSES,
  formatDate,
  initials,
  priorityLabel,
  statusLabel,
  timeAgo,
} from '../../core/format';

interface QueueCounts {
  open: number;
  overdue: number;
  unassigned: number;
  awaitingVerification: number;
  dueSoon: number;
}

interface QueueItem extends IssueSummary {
  assignee?: { id: string; displayName: string } | null;
  assignedTeam?: { id: string; name: string } | null;
  version?: number;
}

type QueueView = 'all' | 'overdue' | 'unassigned' | 'awaiting';

interface StatusFilter {
  value: string;
  label: string;
}

const ACTIVE_STATUSES = [...OPEN_STATUSES, 'resolved_pending_verification'].join(',');

const STATUS_FILTERS: StatusFilter[] = [
  { value: 'active', label: 'Active queue' },
  { value: 'new', label: 'New & triage' },
  { value: 'delivery', label: 'In delivery' },
  { value: 'awaiting_information', label: 'Needs information' },
  { value: 'resolved_pending_verification', label: 'Awaiting verification' },
  { value: 'resolved_verified', label: 'Resolved' },
  { value: '', label: 'Every status' },
];

const STATUS_GROUPS: Record<string, string | undefined> = {
  active: ACTIVE_STATUSES,
  new: 'submitted,under_review',
  delivery: 'acknowledged,assigned,in_progress',
  awaiting_information: 'awaiting_information',
  resolved_pending_verification: 'resolved_pending_verification',
  resolved_verified: 'resolved_verified',
};

const SLA_LABELS: Record<string, string> = {
  on_track: 'On track',
  due_soon: 'Due soon',
  breached: 'Breached',
  met: 'Met',
  paused: 'Paused',
  not_applicable: 'No target',
};

@Component({
  selector: 'app-operations',
  imports: [RouterLink, IconComponent, StatusBadgeComponent, PriorityBadgeComponent],
  templateUrl: './operations.page.html',
  styleUrl: './operations.page.scss',
})
export class OperationsPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  readonly auth = inject(AuthService);
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private requestId = 0;

  readonly items = signal<QueueItem[]>([]);
  readonly counts = signal<QueueCounts>({
    open: 0,
    overdue: 0,
    unassigned: 0,
    awaitingVerification: 0,
    dueSoon: 0,
  });
  readonly total = signal(0);
  readonly page = signal(1);
  readonly pageSize = 20;
  readonly loading = signal(true);
  readonly error = signal('');

  readonly view = signal<QueueView>('all');
  readonly query = signal('');
  readonly statusFilter = signal('active');
  readonly priority = signal<'' | IssuePriority>('');
  readonly sort = signal('sla');

  readonly statusFilters = STATUS_FILTERS;
  readonly priorities: Array<{ value: '' | IssuePriority; label: string }> = [
    { value: '', label: 'Any priority' },
    { value: 'urgent', label: 'Urgent' },
    { value: 'high', label: 'High' },
    { value: 'normal', label: 'Normal' },
    { value: 'low', label: 'Low' },
  ];

  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize)));
  readonly pageNumbers = computed(() => {
    const total = this.totalPages();
    const current = this.page();
    const start = Math.max(1, Math.min(current - 2, total - 4));
    const end = Math.min(total, start + 4);
    const pages: number[] = [];
    for (let page = start; page <= end; page += 1) pages.push(page);
    return pages;
  });
  readonly showingFrom = computed(() => (this.total() === 0 ? 0 : (this.page() - 1) * this.pageSize + 1));
  readonly showingTo = computed(() => Math.min(this.page() * this.pageSize, this.total()));
  readonly hasFilters = computed(
    () =>
      Boolean(this.query().trim()) ||
      this.statusFilter() !== 'active' ||
      Boolean(this.priority()) ||
      this.sort() !== 'sla' ||
      this.view() !== 'all',
  );

  readonly cards = computed(() => {
    const counts = this.counts();
    return [
      { key: 'all' as QueueView, label: 'Active cases', value: counts.open, icon: 'inbox', tone: 'teal' },
      { key: 'overdue' as QueueView, label: 'Over target', value: counts.overdue, icon: 'alert-circle', tone: 'red' },
      { key: 'unassigned' as QueueView, label: 'Unassigned', value: counts.unassigned, icon: 'users', tone: 'amber' },
      {
        key: 'awaiting' as QueueView,
        label: 'Awaiting verification',
        value: counts.awaitingVerification,
        icon: 'shield',
        tone: 'blue',
      },
    ];
  });

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const id = ++this.requestId;
    this.loading.set(true);
    this.error.set('');
    try {
      const view = this.view();
      const response = await this.api.get<QueueItem[]>('/operations/issues', {
        params: {
          page: this.page(),
          pageSize: this.pageSize,
          q: this.query().trim() || undefined,
          status: this.statusParam(),
          priority: this.priority() || undefined,
          sort: this.sort(),
          overdue: view === 'overdue' ? 'true' : undefined,
          unassigned: view === 'unassigned' ? 'true' : undefined,
          awaitingVerification: view === 'awaiting' ? 'true' : undefined,
        },
      });
      if (id !== this.requestId) return;
      this.items.set(response.data);
      this.total.set(Number(response.meta['total'] ?? response.data.length));
      const counts = response.meta['counts'] as QueueCounts | undefined;
      if (counts) this.counts.set(counts);
    } catch (error) {
      if (id !== this.requestId) return;
      this.items.set([]);
      this.total.set(0);
      this.error.set(error instanceof Error ? error.message : 'The operations queue could not be loaded.');
    } finally {
      if (id === this.requestId) this.loading.set(false);
    }
  }

  private statusParam(): string | undefined {
    if (this.view() === 'overdue' || this.view() === 'awaiting') return undefined;
    return STATUS_GROUPS[this.statusFilter()];
  }

  setView(view: QueueView): void {
    this.view.set(this.view() === view && view !== 'all' ? 'all' : view);
    this.page.set(1);
    void this.load();
  }

  onSearch(value: string): void {
    this.query.set(value);
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.page.set(1);
      void this.load();
    }, 320);
  }

  setStatus(value: string): void {
    this.statusFilter.set(value);
    this.page.set(1);
    void this.load();
  }

  setPriority(value: string): void {
    this.priority.set(value as '' | IssuePriority);
    this.page.set(1);
    void this.load();
  }

  setSort(value: string): void {
    this.sort.set(value);
    this.page.set(1);
    void this.load();
  }

  clearFilters(): void {
    this.view.set('all');
    this.query.set('');
    this.statusFilter.set('active');
    this.priority.set('');
    this.sort.set('sla');
    this.page.set(1);
    void this.load();
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages() || page === this.page()) return;
    this.page.set(page);
    void this.load();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  open(item: QueueItem): void {
    void this.router.navigate(['/issues', item.id]);
  }

  age(value: string): string {
    return timeAgo(value);
  }

  dueDate(value: string | null | undefined): string {
    return value ? `Due ${formatDate(value)}` : 'No target';
  }

  slaLabel(state: string | undefined): string {
    return state ? (SLA_LABELS[state] ?? state) : 'No target';
  }

  assigneeName(item: QueueItem): string {
    if (item.assignee?.displayName) return item.assignee.displayName;
    if (item.assignedTeam?.name) return item.assignedTeam.name;
    return 'Unassigned';
  }

  assigneeInitials(item: QueueItem): string {
    return initials(item.assignee?.displayName ?? item.assignedTeam?.name ?? '?');
  }

  statusName(value: string): string {
    return statusLabel(value as never);
  }

  priorityName(value: IssuePriority): string {
    return priorityLabel(value);
  }

  toggleSort(): void {
    this.setSort(this.sort() === 'sla' ? 'priority' : 'sla');
  }
}
