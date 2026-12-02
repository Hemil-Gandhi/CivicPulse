import { Component, computed, input } from '@angular/core';
import type { IssueSummary } from '@civicpulse/contracts';
import { RouterLink } from '@angular/router';
import { IconComponent } from './icon.component';
import { StatusBadgeComponent } from './status-badge.component';
import { timeAgo } from '../core/format';

@Component({
  selector: 'app-issue-card',
  imports: [RouterLink, IconComponent, StatusBadgeComponent],
  template: `
    <article class="issue-card" [routerLink]="['/issues', issue().id]">
      <div class="issue-card-media" [style.--cat]="issue().category.color">
        @if (photo(); as source) {
          <img [src]="source" [alt]="issue().title" loading="lazy" />
        } @else {
          <div class="issue-card-placeholder" aria-hidden="true">
            <span class="issue-card-orbit orbit-one"></span>
            <span class="issue-card-orbit orbit-two"></span>
            <app-icon [name]="issue().category.icon" [size]="42" />
          </div>
        }
        <app-status [status]="issue().status" />
        <span class="issue-card-ref">{{ issue().referenceCode }}</span>
      </div>

      <div class="issue-card-body">
        <div class="issue-card-cat">{{ issue().category.name }}</div>
        <h3>{{ issue().title }}</h3>
        <p>{{ issue().description }}</p>

        <div class="issue-card-meta">
          <span><app-icon name="pin" [size]="15" /> {{ issue().ward?.name ?? 'Vadodara' }}</span>
          <span><app-icon name="clock" [size]="15" /> {{ age() }}</span>
        </div>

        <div class="issue-card-foot">
          <span class="issue-card-confirm">
            <app-icon name="check-circle" [size]="16" />
            {{ issue().confirmationCount }} {{ issue().confirmationCount === 1 ? 'confirmation' : 'confirmations' }}
          </span>
          <span class="issue-card-link">View report <app-icon name="arrow-right" [size]="15" /></span>
        </div>
      </div>
    </article>
  `,
})
export class IssueCardComponent {
  readonly issue = input.required<IssueSummary>();
  readonly photo = computed(
    () => this.issue().media?.[0]?.thumbnailUrl ?? this.issue().media?.[0]?.publicUrl ?? null,
  );
  readonly age = computed(() => timeAgo(this.issue().submittedAt));
}
