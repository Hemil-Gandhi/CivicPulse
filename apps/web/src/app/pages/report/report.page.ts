import { DecimalPipe } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { Category, IssueDetail, IssueSummary } from '@civicpulse/contracts';
import { ApiError, ApiService } from '../../core/api.service';
import { ToastService } from '../../core/toast.service';
import { MapCanvasComponent } from '../../shared/map-canvas.component';
import { IconComponent } from '../../shared/icon.component';
import { StatusBadgeComponent } from '../../shared/status-badge.component';
import { timeAgo } from '../../core/format';

type ReportStep = 1 | 2 | 3;
type LocationSource = 'gps' | 'map_pin' | 'manual';

interface DuplicateCandidate extends IssueSummary {
  duplicateScore: number;
  duplicateReasons: string[];
  suggest: boolean;
}

interface Attachment {
  file: File;
  url: string | null;
  kind: 'image' | 'video';
}

interface LocationPreset {
  label: string;
  coordinates: [number, number];
}

const PRESETS: LocationPreset[] = [
  { label: 'Alkapuri', coordinates: [73.173, 22.311] },
  { label: 'Sayajigunj', coordinates: [73.187, 22.32] },
  { label: 'Mandvi', coordinates: [73.207, 22.303] },
  { label: 'Manjalpur', coordinates: [73.193, 22.27] },
  { label: 'Sama', coordinates: [73.194, 22.339] },
];

const MAX_ATTACHMENTS = 3;

@Component({
  selector: 'app-report',
  imports: [DecimalPipe, RouterLink, MapCanvasComponent, IconComponent, StatusBadgeComponent],
  templateUrl: './report.page.html',
  styleUrl: './report.page.scss',
})
export class ReportPage implements OnInit, OnDestroy {
  private readonly api = inject(ApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  readonly categories = signal<Category[]>([]);
  readonly categoriesLoading = signal(true);
  readonly step = signal<ReportStep>(1);
  readonly categoryId = signal('');
  readonly title = signal('');
  readonly description = signal('');
  readonly location = signal<[number, number] | null>(null);
  readonly locationSource = signal<LocationSource>('map_pin');
  readonly landmark = signal('');
  readonly crossStreet = signal('');
  readonly accessibilityImpact = signal(false);
  readonly isRecurring = signal(false);
  readonly anonymousDisplay = signal(false);
  readonly attachments = signal<Attachment[]>([]);
  readonly consent = signal(false);
  readonly submitting = signal(false);
  readonly formError = signal('');
  readonly duplicates = signal<DuplicateCandidate[]>([]);
  readonly checkingDuplicates = signal(false);
  readonly duplicatesChecked = signal(false);
  readonly linkToIssueId = signal<string | null>(null);
  readonly geolocating = signal(false);

  readonly presets = PRESETS;
  readonly maxAttachments = MAX_ATTACHMENTS;
  readonly steps = [
    { number: 1, label: 'The issue' },
    { number: 2, label: 'Location' },
    { number: 3, label: 'Photos & submit' },
  ] as const;

  readonly selectedCategory = computed(
    () => this.categories().find((category) => category.id === this.categoryId()) ?? null,
  );

  readonly linkedIssue = computed(
    () => this.duplicates().find((candidate) => candidate.id === this.linkToIssueId()) ?? null,
  );

  readonly locationLabel = computed(() => {
    const coordinates = this.location();
    if (!coordinates) return 'No pin placed yet';
    return `${coordinates[1].toFixed(4)}, ${coordinates[0].toFixed(4)}`;
  });

  readonly canContinue = computed(() => {
    if (this.step() === 1) {
      return (
        Boolean(this.categoryId()) &&
        this.description().trim().length >= 10 &&
        (this.title().trim().length === 0 || this.title().trim().length >= 5)
      );
    }
    return true;
  });

  readonly canSubmit = computed(
    () =>
      Boolean(this.categoryId()) &&
      this.description().trim().length >= 10 &&
      Boolean(this.location()) &&
      this.consent() &&
      (!this.selectedCategory()?.requiredMedia || this.attachments().length > 0) &&
      !this.submitting(),
  );

  readonly progress = computed(() => Math.round((this.step() / 3) * 100));

  ngOnInit(): void {
    void this.loadCategories();
    const requestedCategory = this.route.snapshot.queryParamMap.get('categoryId');
    if (requestedCategory) this.categoryId.set(requestedCategory);
  }

  ngOnDestroy(): void {
    for (const attachment of this.attachments()) {
      if (attachment.url) URL.revokeObjectURL(attachment.url);
    }
  }

  async loadCategories(): Promise<void> {
    this.categoriesLoading.set(true);
    try {
      const response = await this.api.get<Category[]>('/categories');
      this.categories.set(response.data);
    } catch (error) {
      this.formError.set(
        error instanceof Error ? error.message : 'Categories could not be loaded. Refresh and try again.',
      );
    } finally {
      this.categoriesLoading.set(false);
    }
  }

  chooseCategory(categoryId: string): void {
    this.categoryId.set(categoryId);
    if (this.linkToIssueId()) this.linkToIssueId.set(null);
  }

  goToStep(next: ReportStep): void {
    if (next === this.step() + 1) {
      if (!this.validateStep(this.step())) return;
      if (next === 3) void this.checkDuplicates();
    }
    this.step.set(next);
    this.formError.set('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  back(): void {
    if (this.step() === 1) return;
    this.step.update((value) => (value - 1) as ReportStep);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  private validateStep(step: ReportStep): boolean {
    if (step === 1) {
      if (!this.categoryId()) {
        this.formError.set('Choose the category that best describes the issue.');
        return false;
      }
      const title = this.title().trim();
      if (title.length > 0 && title.length < 5) {
        this.formError.set('The headline must be at least 5 characters, or leave it blank.');
        return false;
      }
      if (this.description().trim().length < 10) {
        this.formError.set('Describe the issue in at least 10 characters.');
        return false;
      }
    }
    if (step === 2 && !this.location()) {
      this.formError.set('Place a pin on the map so the city team can find the issue.');
      return false;
    }
    this.formError.set('');
    return true;
  }

  setLocation(coordinates: [number, number]): void {
    this.location.set(coordinates);
    this.locationSource.set('map_pin');
    if (this.linkToIssueId()) this.linkToIssueId.set(null);
    this.duplicatesChecked.set(false);
  }

  setPreset(preset: LocationPreset): void {
    this.setLocation(preset.coordinates);
  }

  useMyLocation(): void {
    if (!navigator.geolocation) {
      this.toast.error('Location access is not available in this browser.');
      return;
    }
    this.geolocating.set(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        this.location.set([position.coords.longitude, position.coords.latitude]);
        this.locationSource.set('gps');
        this.duplicatesChecked.set(false);
        this.geolocating.set(false);
        this.toast.success('Using your current location.');
      },
      () => {
        this.geolocating.set(false);
        this.toast.error('We could not read your location. Drop a pin on the map instead.');
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
    );
  }

  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const incoming = Array.from(input.files ?? []);
    if (incoming.length === 0) return;

    const existing = this.attachments();
    const remainingSlots = MAX_ATTACHMENTS - existing.length;
    if (remainingSlots <= 0) {
      this.toast.error(`You can attach up to ${MAX_ATTACHMENTS} files.`);
      input.value = '';
      return;
    }

    const accepted: Attachment[] = [];
    for (const file of incoming.slice(0, remainingSlots)) {
      const isImage = file.type.startsWith('image/');
      const isVideo = file.type.startsWith('video/');
      if (!isImage && !isVideo) {
        this.toast.error(`${file.name} is not a photo or video.`);
        continue;
      }
      if (file.size > 20 * 1024 * 1024) {
        this.toast.error(`${file.name} is larger than 20 MB.`);
        continue;
      }
      accepted.push({
        file,
        url: isImage ? URL.createObjectURL(file) : null,
        kind: isImage ? 'image' : 'video',
      });
    }

    this.attachments.set([...existing, ...accepted]);
    if (incoming.length > remainingSlots) {
      this.toast.show(`Only ${MAX_ATTACHMENTS} attachments fit on one report.`, 'warning');
    }
    input.value = '';
  }

  removeAttachment(index: number): void {
    const attachments = this.attachments();
    const target = attachments[index];
    if (target?.url) URL.revokeObjectURL(target.url);
    this.attachments.set(attachments.filter((_attachment, position) => position !== index));
  }

  async checkDuplicates(): Promise<void> {
    const coordinates = this.location();
    const categoryId = this.categoryId();
    if (!coordinates || !categoryId || this.duplicatesChecked()) return;

    this.checkingDuplicates.set(true);
    try {
      const response = await this.api.get<DuplicateCandidate[]>('/issues/duplicates', {
        params: {
          lat: coordinates[1],
          lng: coordinates[0],
          categoryId,
          description: this.description().trim() || undefined,
          radius: 250,
        },
      });
      this.duplicates.set(response.data);
      this.duplicatesChecked.set(true);
    } catch {
      // Duplicate checking is a helpful extra; it must not block report submission.
      this.duplicatesChecked.set(true);
    } finally {
      this.checkingDuplicates.set(false);
    }
  }

  linkTo(candidate: DuplicateCandidate): void {
    this.linkToIssueId.set(candidate.id);
    this.toast.show('Your report will be added to the existing case.', 'info');
  }

  unlink(): void {
    this.linkToIssueId.set(null);
  }

  async submit(): Promise<void> {
    this.formError.set('');
    if (!this.validateStep(1)) {
      this.step.set(1);
      return;
    }
    if (!this.location()) {
      this.step.set(2);
      this.formError.set('Place a pin on the map before submitting.');
      return;
    }
    if (!this.consent()) {
      this.formError.set('Please confirm the public data notice before submitting.');
      return;
    }
    if (this.selectedCategory()?.requiredMedia && this.attachments().length === 0) {
      this.formError.set('This category requires at least one photo or short video.');
      return;
    }

    this.submitting.set(true);
    try {
      const mediaIds: string[] = [];
      for (const attachment of this.attachments()) {
        const media = await this.api.upload(attachment.file, 'report');
        mediaIds.push(media.id);
      }

      const coordinates = this.location()!;
      const payload = {
        categoryId: this.categoryId(),
        title: this.title().trim() || undefined,
        description: this.description().trim(),
        location: {
          coordinates,
          source: this.locationSource(),
        },
        landmark: this.landmark().trim() || undefined,
        crossStreet: this.crossStreet().trim() || undefined,
        accessibilityImpact: this.accessibilityImpact(),
        isRecurring: this.isRecurring(),
        anonymousDisplay: this.anonymousDisplay(),
        mediaIds,
        consentVersion: '2026-01',
        clientSubmittedAt: new Date().toISOString(),
        linkToIssueId: this.linkToIssueId() ?? undefined,
        duplicateDecision: this.linkToIssueId() ? ('linked' as const) : ('separate' as const),
      };

      const response = await this.api.post<IssueDetail>('/issues', payload, {
        headers: { 'Idempotency-Key': this.idempotencyKey() },
      });

      if (response.data.linked) {
        this.toast.success('Your evidence was added to the existing report.');
      } else {
        this.toast.success(`Report submitted as ${response.data.referenceCode}.`);
      }
      await this.router.navigate(['/issues', response.data.id]);
    } catch (error) {
      this.formError.set(this.explain(error));
      this.toast.error(this.formError());
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      this.submitting.set(false);
    }
  }

  private explain(error: unknown): string {
    if (error instanceof ApiError) {
      if (error.details.length > 0) {
        const first = error.details[0]!;
        if (first.field) {
          const labels: Record<string, string> = {
            categoryId: 'category',
            description: 'description',
            title: 'headline',
            location: 'location',
            mediaIds: 'photo',
            consentVersion: 'consent',
          };
          return `${labels[first.field] ?? first.field}: ${first.message}`;
        }
        return first.message;
      }
      return error.message;
    }
    return error instanceof Error ? error.message : 'The report could not be submitted.';
  }

  private idempotencyKey(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `report-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }

  age(value: string): string {
    return timeAgo(value);
  }

  attachmentCountLabel(): string {
    const count = this.attachments().length;
    return `${count}/${MAX_ATTACHMENTS}`;
  }

  trackCandidate(_index: number, candidate: DuplicateCandidate): string {
    return candidate.id;
  }
}
