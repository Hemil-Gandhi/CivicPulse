import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Category, PublicCitySummary } from '@civicpulse/contracts';
import { ApiService } from '../../core/api.service';
import { IssueCardComponent } from '../../shared/issue-card.component';
import { IconComponent } from '../../shared/icon.component';
import { formatPercent } from '../../core/format';

@Component({
  selector: 'app-home',
  imports: [RouterLink, IssueCardComponent, IconComponent],
  templateUrl: './home.page.html',
  styleUrl: './home.page.scss',
})
export class HomePage implements OnInit {
  private readonly api = inject(ApiService);

  readonly summary = signal<PublicCitySummary | null>(null);
  readonly categories = signal<Category[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');

  readonly stats = computed(() => {
    const data = this.summary();
    return [
      {
        label: 'Reports this year',
        value: data?.totals.issues ?? 0,
        hint: 'Citizen and community reports',
        icon: 'issues',
        tone: 'teal',
      },
      {
        label: 'Open cases',
        value: data?.totals.open ?? 0,
        hint: 'Being reviewed or resolved',
        icon: 'clock',
        tone: 'amber',
      },
      {
        label: 'Resolved',
        value: data?.totals.resolved ?? 0,
        hint: 'Verified or closed reports',
        icon: 'check-circle',
        tone: 'green',
      },
      {
        label: 'Verified resolution rate',
        value: formatPercent(data?.rates.verifiedResolutionRate),
        hint: 'Community-confirmed outcomes',
        icon: 'shield',
        tone: 'blue',
      },
    ];
  });

  readonly featuredCategories = computed(() => {
    const categories = this.categories();
    const counts = new Map(
      (this.summary()?.byCategory ?? []).map((item) => [item.key, item.count]),
    );
    return categories.slice(0, 10).map((category) => ({
      ...category,
      count: counts.get(category.id) ?? 0,
    }));
  });

  readonly openShare = computed(() => {
    const totals = this.summary()?.totals;
    if (!totals || totals.issues === 0) return 0;
    return Math.round((totals.open / totals.issues) * 100);
  });

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      const [summary, categories] = await Promise.all([
        this.api.get<PublicCitySummary>('/cities/vadodara/summary'),
        this.api.get<Category[]>('/categories'),
      ]);
      this.summary.set(summary.data);
      this.categories.set(categories.data);
    } catch (error) {
      this.error.set(
        error instanceof Error ? error.message : 'The civic dashboard could not be loaded.',
      );
    } finally {
      this.loading.set(false);
    }
  }

  categoryIcon(key: string): Category | null {
    return this.categories().find((category) => category.id === key) ?? null;
  }
}
