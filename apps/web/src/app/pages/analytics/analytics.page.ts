import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { AnalyticsOverview, BreakdownItem } from '@civicpulse/contracts';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { IconComponent } from '../../shared/icon.component';
import {
  formatHours,
  formatPercent,
  priorityLabel,
  titleCase,
} from '../../core/format';

interface TrendPoint {
  date: string;
  created: number;
  resolved: number;
}

interface TrendsResponse {
  periodDays: number;
  generatedAt: string;
  series: TrendPoint[];
  note: string;
  suppressionThreshold: number;
}

interface SlaPriorityRow {
  priority: string;
  total: number;
  ackDue: number;
  ackBreached: number;
  resolutionDue: number;
  resolutionBreached: number;
  resolvedOnTime: number;
  paused: number;
  escalated: number;
  complianceRate: number | null;
}

interface SlaResponse {
  periodDays: number;
  generatedAt: string;
  demoLabel: string;
  totals: {
    total: number;
    ackDue: number;
    ackBreached: number;
    resolutionDue: number;
    resolutionBreached: number;
    resolvedOnTime: number;
    escalated: number;
    ackComplianceRate: number | null;
    resolutionComplianceRate: number | null;
  };
  byPriority: SlaPriorityRow[];
}

interface ChartPoint {
  key: string;
  label: string;
  created: number;
  resolved: number;
  createdHeight: number;
  resolvedHeight: number;
}

const PERIODS = [
  { value: 7, label: '7 days' },
  { value: 30, label: '30 days' },
  { value: 90, label: '90 days' },
  { value: 365, label: '1 year' },
];

@Component({
  selector: 'app-analytics',
  imports: [RouterLink, IconComponent],
  templateUrl: './analytics.page.html',
  styleUrl: './analytics.page.scss',
})
export class AnalyticsPage implements OnInit {
  private readonly api = inject(ApiService);
  readonly auth = inject(AuthService);

  readonly periodDays = signal(30);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly overview = signal<AnalyticsOverview | null>(null);
  readonly byCategory = signal<BreakdownItem[]>([]);
  readonly byWard = signal<BreakdownItem[]>([]);
  readonly trends = signal<TrendsResponse | null>(null);
  readonly sla = signal<SlaResponse | null>(null);
  readonly periods = PERIODS;

  readonly statCards = computed(() => {
    const data = this.overview();
    return [
      {
        label: 'Reports received',
        value: data?.totals.issues ?? 0,
        hint: `in the last ${this.periodDays()} days`,
        icon: 'issues',
        tone: 'teal',
      },
      {
        label: 'Still open',
        value: data?.totals.open ?? 0,
        hint: 'active cases in scope',
        icon: 'clock',
        tone: 'amber',
      },
      {
        label: 'Verified resolutions',
        value: data?.totals.verifiedResolutions ?? 0,
        hint: 'community-confirmed fixes',
        icon: 'shield',
        tone: 'green',
      },
      {
        label: 'Past target',
        value: data?.totals.overdue ?? 0,
        hint: 'active cases past due',
        icon: 'warning',
        tone: 'red',
      },
    ];
  });

  readonly rateCards = computed(() => {
    const data = this.overview();
    return [
      {
        label: 'Verified resolution rate',
        value: formatPercent(data?.rates.verifiedResolutionRate),
        detail: 'of resolved cases were verified',
        tone: 'green',
      },
      {
        label: 'SLA compliance',
        value: formatPercent(data?.rates.slaComplianceRate),
        detail: 'resolved within demonstration target',
        tone: 'blue',
      },
      {
        label: 'Reopen rate',
        value: formatPercent(data?.rates.reopenRate),
        detail: 'cases reopened after handling',
        tone: 'amber',
      },
      {
        label: 'Duplicate reduction',
        value: formatPercent(data?.rates.duplicateReductionRate),
        detail: 'reports merged into existing cases',
        tone: 'teal',
      },
    ];
  });

  readonly medianCards = computed(() => {
    const data = this.overview();
    return [
      {
        label: 'Median acknowledgement',
        value: formatHours(data?.medians.timeToAcknowledgementHours),
        icon: 'check-circle',
      },
      {
        label: 'Median resolution',
        value: formatHours(data?.medians.timeToResolutionHours),
        icon: 'clock',
      },
      {
        label: 'Active reporters',
        value: data?.participation.activeCitizens ?? 0,
        icon: 'users',
      },
      {
        label: 'Community observations',
        value: data?.participation.observations ?? 0,
        icon: 'eye',
      },
    ];
  });

  readonly chart = computed(() => {
    const series = this.trends()?.series ?? [];
    let points: TrendPoint[] = series;
    if (series.length > 31) {
      const bucketSize = Math.ceil(series.length / 30);
      const buckets: TrendPoint[] = [];
      for (let index = 0; index < series.length; index += bucketSize) {
        const chunk = series.slice(index, index + bucketSize);
        buckets.push({
          date: chunk[0]?.date ?? '',
          created: chunk.reduce((sum, point) => sum + point.created, 0),
          resolved: chunk.reduce((sum, point) => sum + point.resolved, 0),
        });
      }
      points = buckets;
    }
    const max = Math.max(1, ...points.flatMap((point) => [point.created, point.resolved]));
    const chartPoints: ChartPoint[] = points.map((point) => ({
      key: point.date,
      label: this.shortDate(point.date),
      created: point.created,
      resolved: point.resolved,
      createdHeight: point.created > 0 ? Math.max(3, Math.round((point.created / max) * 100)) : 0,
      resolvedHeight: point.resolved > 0 ? Math.max(3, Math.round((point.resolved / max) * 100)) : 0,
    }));
    return {
      points: chartPoints,
      createdTotal: points.reduce((sum, point) => sum + point.created, 0),
      resolvedTotal: points.reduce((sum, point) => sum + point.resolved, 0),
      max,
      firstLabel: chartPoints[0]?.label ?? '',
      lastLabel: chartPoints[chartPoints.length - 1]?.label ?? '',
    };
  });

  readonly categoryRows = computed(() => {
    const rows = [...this.byCategory()].sort((a, b) => b.count - a.count).slice(0, 9);
    const max = Math.max(1, ...rows.map((row) => row.count));
    return rows.map((row) => ({
      ...row,
      width: Math.max(3, Math.round((row.count / max) * 100)),
      share: this.overview()?.totals.issues
        ? Math.round((row.count / this.overview()!.totals.issues) * 100)
        : 0,
      median: formatHours(row.medianResolutionHours),
    }));
  });

  readonly wardRows = computed(() => {
    const rows = [...this.byWard()].sort((a, b) => b.count - a.count).slice(0, 8);
    const max = Math.max(1, ...rows.map((row) => row.count));
    return rows.map((row) => ({
      ...row,
      width: Math.max(3, Math.round((row.count / max) * 100)),
      resolvedShare: row.count > 0 ? Math.round((row.resolved / row.count) * 100) : 0,
    }));
  });

  readonly slaRows = computed(() => {
    const rows = this.sla()?.byPriority ?? [];
    return [...rows]
      .sort((a, b) => this.priorityOrder(a.priority) - this.priorityOrder(b.priority))
      .map((row) => ({
        ...row,
        label: priorityLabel(row.priority),
        compliance: formatPercent(row.complianceRate),
        complianceWidth:
          row.complianceRate === null ? 0 : Math.max(2, Math.round(row.complianceRate * 100)),
      }));
  });

  readonly slaTotals = computed(() => {
    const totals = this.sla()?.totals;
    return [
      {
        label: 'Acknowledgement compliance',
        value: formatPercent(totals?.ackComplianceRate),
        detail: `${totals?.ackBreached ?? 0} breached of ${totals?.ackDue ?? 0} due`,
        tone: 'info',
      },
      {
        label: 'Resolution compliance',
        value: formatPercent(totals?.resolutionComplianceRate),
        detail: `${totals?.resolutionBreached ?? 0} breached of ${totals?.resolutionDue ?? 0} due`,
        tone: 'success',
      },
      {
        label: 'Escalated cases',
        value: totals?.escalated ?? 0,
        detail: 'raised for supervisory attention',
        tone: 'warning',
      },
    ];
  });

  readonly coverageNote = computed(() => {
    const threshold = this.trends()?.suppressionThreshold;
    return threshold
      ? `Small counts are suppressed below ${threshold} to protect residents' privacy.`
      : 'Small counts may be suppressed to protect privacy.';
  });

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    const params = { periodDays: this.periodDays() };
    try {
      const [overview, categories, wards, trends, sla] = await Promise.all([
        this.api.get<AnalyticsOverview>('/analytics/overview', { params }),
        this.api.get<BreakdownItem[]>('/analytics/by-category', { params }),
        this.api.get<BreakdownItem[]>('/analytics/by-ward', { params }),
        this.api.get<TrendsResponse>('/analytics/trends', { params }),
        this.api.get<SlaResponse>('/analytics/sla', { params }),
      ]);
      this.overview.set(overview.data);
      this.byCategory.set(categories.data);
      this.byWard.set(wards.data);
      this.trends.set(trends.data);
      this.sla.set(sla.data);
    } catch (error) {
      this.error.set(
        error instanceof Error ? error.message : 'The analytics dashboard could not be loaded.',
      );
    } finally {
      this.loading.set(false);
    }
  }

  setPeriod(days: number): void {
    if (this.periodDays() === days) return;
    this.periodDays.set(days);
    void this.load();
  }

  private shortDate(value: string): string {
    if (!value) return '';
    const date = new Date(`${value}T00:00:00`);
    if (!Number.isFinite(date.getTime())) return value;
    return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(date);
  }

  private priorityOrder(priority: string): number {
    const order: Record<string, number> = { urgent: 0, high: 1, normal: 2, low: 3 };
    return order[priority] ?? 4;
  }

  label(value: string): string {
    return titleCase(value);
  }
}
