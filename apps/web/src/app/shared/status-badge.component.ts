import { Component, computed, input } from '@angular/core';
import type { IssuePriority, IssueStatus } from '@civicpulse/contracts';
import { priorityLabel, priorityTone, statusLabel, statusTone } from '../core/format';

@Component({
  selector: 'app-status',
  template: `<span class="badge" [class]="'badge badge-' + tone()">{{ label() }}</span>`,
})
export class StatusBadgeComponent {
  readonly status = input.required<IssueStatus>();
  readonly label = computed(() => statusLabel(this.status()));
  readonly tone = computed(() => statusTone(this.status()));
}

@Component({
  selector: 'app-priority',
  template: `<span class="badge badge-soft" [class]="'badge badge-' + tone()">{{ label() }}</span>`,
})
export class PriorityBadgeComponent {
  readonly priority = input.required<IssuePriority>();
  readonly label = computed(() => priorityLabel(this.priority()));
  readonly tone = computed(() => priorityTone(this.priority()));
}
