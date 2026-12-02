import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { Category, IssueSummary, Paginated } from '@civicpulse/contracts';
import { ApiService } from '../../core/api.service';
import { IssueCardComponent } from '../../shared/issue-card.component';
import { IconComponent } from '../../shared/icon.component';
import { STATUS_LABELS } from '../../core/format';

@Component({
  selector: 'app-issues',
  imports: [RouterLink, IssueCardComponent, IconComponent],
  templateUrl: './issues.page.html',
  styleUrl: './issues.page.scss',
})
export class IssuesPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly route = inject(ActivatedRoute);
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private requestId = 0;

  readonly issues = signal<IssueSummary[]>([]);
  readonly categories = signal<Category[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly pageSize = 12;
  readonly loading = signal(true);
  readonly error = signal('');

  readonly query = signal('');
  readonly status = signal('all');
  readonly categoryId = signal('');
  readonly sort = signal('recent');

  readonly statusOptions = Object.entries(STATUS_LABELS).filter(([key]) => key !== 'merged');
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
  readonly hasFilters = computed(
    () =>
      Boolean(this.query().trim()) ||
      this.status() !== 'all' ||
      Boolean(this.categoryId()) ||
      this.sort() !== 'recent',
  );
  readonly showingFrom = computed(() => (this.total() === 0 ? 0 : (this.page() - 1) * this.pageSize + 1));
  readonly showingTo = computed(() => Math.min(this.page() * this.pageSize, this.total()));

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    this.categoryId.set(params.get('categoryId') ?? '');
    this.status.set(params.get('status') ?? 'all');
    this.query.set(params.get('q') ?? '');
    void this.loadCategories();
    void this.load();
  }

  async loadCategories(): Promise<void> {
    try {
      const response = await this.api.get<Category[]>('/categories');
      this.categories.set(response.data);
    } catch {
      // The category filter stays empty; the feed can still load.
    }
  }

  async load(): Promise<void> {
    const id = ++this.requestId;
    this.loading.set(true);
    this.error.set('');
    try {
      const response = await this.api.get<Paginated<IssueSummary>>('/issues', {
        params: {
          page: this.page(),
          pageSize: this.pageSize,
          q: this.query().trim() || undefined,
          status: this.status() === 'all' ? undefined : this.status(),
          categoryId: this.categoryId() || undefined,
          sort: this.sort(),
        },
      });
      if (id !== this.requestId) return;
      const items = response.data.items ?? [];
      this.issues.set(items);
      this.total.set(Number(response.meta.total ?? response.data.total ?? items.length));
    } catch (error) {
      if (id !== this.requestId) return;
      this.issues.set([]);
      this.total.set(0);
      this.error.set(error instanceof Error ? error.message : 'Reports could not be loaded.');
    } finally {
      if (id === this.requestId) this.loading.set(false);
    }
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
    this.status.set(value);
    this.page.set(1);
    void this.load();
  }

  setCategory(value: string): void {
    this.categoryId.set(value);
    this.page.set(1);
    void this.load();
  }

  setSort(value: string): void {
    this.sort.set(value);
    this.page.set(1);
    void this.load();
  }

  clearFilters(): void {
    this.query.set('');
    this.status.set('all');
    this.categoryId.set('');
    this.sort.set('recent');
    this.page.set(1);
    void this.load();
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages() || page === this.page()) return;
    this.page.set(page);
    void this.load();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  retry(): void {
    void this.load();
  }
}
