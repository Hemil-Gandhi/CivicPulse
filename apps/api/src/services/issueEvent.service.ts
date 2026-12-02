import type { AuthUser } from '../types/express';
import type { IssueStatus } from '@civicpulse/contracts';
import { IssueEvent } from '../models';

export interface IssueEventInput {
  issueId: string;
  cityId: string;
  eventType: string;
  fromStatus?: IssueStatus | null;
  toStatus?: IssueStatus | null;
  actor?: AuthUser | null;
  publicNote?: string | null;
  internalNote?: string | null;
  reasonCode?: string | null;
  evidenceIds?: string[];
  source?: 'citizen' | 'operator' | 'field_worker' | 'system' | 'integration';
  metadata?: Record<string, unknown> | null;
  createdAt?: Date;
}

export async function addIssueEvent(input: IssueEventInput): Promise<void> {
  await IssueEvent.create({
    issueId: input.issueId,
    cityId: input.cityId,
    eventType: input.eventType,
    fromStatus: input.fromStatus ?? null,
    toStatus: input.toStatus ?? null,
    actorId: input.actor?.id ?? null,
    actorRole: input.actor?.roles?.[0] ?? null,
    actorDisplayName: input.actor?.displayName ?? null,
    publicNote: input.publicNote ?? null,
    internalNote: input.internalNote ?? null,
    reasonCode: input.reasonCode ?? null,
    evidenceIds: input.evidenceIds ?? [],
    source: input.source ?? 'system',
    metadata: input.metadata ?? null,
    createdAt: input.createdAt ?? new Date(),
  });
}
