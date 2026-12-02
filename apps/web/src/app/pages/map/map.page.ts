import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Category, IssueSummary, Paginated } from '@civicpulse/contracts';
import { ApiService } from '../../core/api.service';
import { MapCanvasComponent } from '../../shared/map-canvas.component';
import { IconComponent } from '../../shared/icon.component';
import { StatusBadgeComponent } from '../../shared/status-badge.component';
import { OPEN_STATUSES, statusLabel, timeAgo } from '../../core/format';

interface StatusOption {
  value: string;
  label: string;
}

const OPEN_FILTER = OPEN_STATUSES.join(',');

@Component({
  selector: 'app-map-page',
  imports: [RouterLink, MapCanvasComponent, IconComponent, StatusBadgeComponent],
  templateUrl: './map.page.html',
  styleUrl: './map.page.scss',
})
export class MapPage implements OnInit {
  private readonly api = inject(ApiService);

  readonly issues = signal<IssueSummary[]>([]);
  readonly categories = signal<Category[]>([]);
  readonly selected = signal<IssueSummary | null>(null);
  readonly total = signal(0);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly categoryId = signal('');
  readonly status = signal('open');

  readonly statusOptions: StatusOption[] = [
    { value: 'open', label: 'Open reports' },
    { value: 'submitted', label: statusLabel('submitted') },
    { value: 'under_review', label: statusLabel('under_review') },
    { value: 'acknowledged', label: statusLabel('acknowledged') },
    { value: 'in_progress', label: statusLabel('in_progress') },
    { value: 'resolved_pending_verification', label: statusLabel('resolved_pending_verification') },
    { value: 'resolved_verified', label: statusLabel('resolved_verified') },
    { value: 'all', label: 'Any status' },
  ];

  readonly activeFilterCount = computed(
    () => (this.categoryId() ? 1 : 0) + (this.status() !== 'open' ? 1 : 0),
  );

  readonly categoryCounts = computed(() => {
    const counts = new Map<string, number>();
    for (const issue of this.issues()) {
      counts.set(issue.category.id, (counts.get(issue.category.id) ?? 0) + 1);
    }
    return counts;
  });

  readonly statusParam = computed(() => {
    const value = this.status();
    if (value === 'open') return OPEN_FILTER;
    if (value === 'all') return undefined;
    return value;
  });

  ngOnInit(): void {
    void this.loadCategories();
    void this.load();
  }

  async loadCategories(): Promise<void> {
    try {
      const response = await this.api.get<Category[]>('/categories');
      this.categories.set(response.data);
    } catch {
      // The category filter remains empty if categories cannot be loaded.
    }
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      const response = await this.api.get<Paginated<IssueSummary>>('/issues', {
        params: {
          page: 1,
          pageSize: 50,
          categoryId: this.categoryId() || undefined,
          status: this.statusParam(),
          sort: 'recent',
        },
      });
      const items = response.data.items ?? [];
      this.issues.set(items);
      this.total.set(Number(response.meta.total ?? response.data.total ?? items.length));
      const current = this.selected();
      if (current && !items.some((issue) => issue.id === current.id)) {
        this.selected.set(null);
      }
    } catch (error) {
      this.issues.set([]);
      this.selected.set(null);
      this.error.set(error instanceof Error ? error.message : 'The city map could not be loaded.');
    } finally {
      this.loading.set(false);
    }
  }

  setCategory(value: string): void {
    this.categoryId.set(value);
    void this.load();
  }

  setStatus(value: string): void {
    this.status.set(value);
    void this.load();
  }

  clearFilters(): void {
    this.categoryId.set('');
    this.status.set('open');
    void this.load();
  }

  select(issue: IssueSummary): void {
    this.selected.set(issue);
  }

  age(value: string): string {
    return timeAgo(value);
  }

  countFor(categoryId: string): number {
    return this.categoryCounts().get(categoryId) ?? 0;
  }
}
