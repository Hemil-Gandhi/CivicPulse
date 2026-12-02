import type { IssuePriority, SlaState } from '@civicpulse/contracts';

export interface WorkingCalendar {
  /** 0 = Sunday ... 6 = Saturday */
  days: number[];
  startMinute: number;
  endMinute: number;
  timezone: string;
}

export interface SlaPolicyLike {
  acknowledgementMinutes: number;
  resolutionMinutes: number;
  workingCalendar: WorkingCalendar;
}

export interface SlaDeadlines {
  acknowledgementDueAt: Date;
  resolutionDueAt: Date;
}

export const DEFAULT_WORKING_CALENDAR: WorkingCalendar = {
  days: [1, 2, 3, 4, 5, 6],
  startMinute: 9 * 60,
  endMinute: 18 * 60,
  timezone: 'Asia/Kolkata',
};

const WEEKDAY_INDEX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: number;
}

export function getZonedParts(date: Date, timeZone: string): ZonedParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const lookup: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') lookup[part.type] = part.value;
  }
  const hour = Number(lookup['hour'] ?? '0');
  return {
    year: Number(lookup['year']),
    month: Number(lookup['month']),
    day: Number(lookup['day']),
    hour: hour === 24 ? 0 : hour,
    minute: Number(lookup['minute']),
    weekday: WEEKDAY_INDEX[lookup['weekday'] ?? 'Sun'] ?? 0,
  };
}

function timezoneOffsetMs(date: Date, timeZone: string): number {
  const parts = getZonedParts(date, timeZone);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, date.getUTCSeconds());
  return asUtc - date.getTime();
}

/** Converts a wall-clock time in a timezone to a UTC Date. */
export function zonedTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute, 0);
  const offset1 = timezoneOffsetMs(new Date(guess), timeZone);
  let timestamp = guess - offset1;
  const offset2 = timezoneOffsetMs(new Date(timestamp), timeZone);
  if (offset2 !== offset1) timestamp = guess - offset2;
  return new Date(timestamp);
}

function nextLocalMidnight(parts: ZonedParts, timeZone: string): Date {
  const nextDay = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + 1));
  return zonedTimeToUtc(nextDay.getUTCFullYear(), nextDay.getUTCMonth() + 1, nextDay.getUTCDate(), 0, 0, timeZone);
}

/**
 * Adds working minutes to a start time, skipping non-working days and hours.
 * This is intentionally calendar-aware rather than a simple 24/7 timer.
 */
export function addWorkingMinutes(start: Date, minutes: number, calendar: WorkingCalendar): Date {
  if (!Number.isFinite(minutes) || minutes <= 0) return new Date(start);
  const days = calendar.days.length > 0 ? calendar.days : DEFAULT_WORKING_CALENDAR.days;
  const startMinute = Math.max(0, Math.min(1439, calendar.startMinute));
  const endMinute = Math.max(startMinute + 1, Math.min(1440, calendar.endMinute));
  let remaining = minutes;
  let cursor = new Date(start);

  for (let guard = 0; guard < 370; guard += 1) {
    const parts = getZonedParts(cursor, calendar.timezone);
    if (days.includes(parts.weekday)) {
      const windowStart = zonedTimeToUtc(
        parts.year,
        parts.month,
        parts.day,
        Math.floor(startMinute / 60),
        startMinute % 60,
        calendar.timezone,
      );
      const windowEnd = zonedTimeToUtc(
        parts.year,
        parts.month,
        parts.day,
        Math.floor(endMinute / 60),
        endMinute % 60,
        calendar.timezone,
      );
      const effectiveStart = new Date(Math.max(cursor.getTime(), windowStart.getTime()));
      if (effectiveStart.getTime() < windowEnd.getTime()) {
        const available = (windowEnd.getTime() - effectiveStart.getTime()) / 60_000;
        if (remaining <= available) {
          return new Date(effectiveStart.getTime() + remaining * 60_000);
        }
        remaining -= available;
      }
    }
    cursor = nextLocalMidnight(parts, calendar.timezone);
  }

  // Safety fallback: never loop forever on invalid calendars.
  return new Date(start.getTime() + minutes * 60_000);
}

export function computeSlaDeadlines(start: Date, policy: SlaPolicyLike): SlaDeadlines {
  return {
    acknowledgementDueAt: addWorkingMinutes(start, policy.acknowledgementMinutes, policy.workingCalendar),
    resolutionDueAt: addWorkingMinutes(start, policy.resolutionMinutes, policy.workingCalendar),
  };
}

export function getSlaState(input: {
  now?: Date;
  dueAt: Date | null | undefined;
  completedAt?: Date | null;
  paused?: boolean;
}): SlaState {
  if (input.paused) return 'paused';
  if (!input.dueAt) return 'not_applicable';
  if (input.completedAt) {
    return input.completedAt.getTime() <= input.dueAt.getTime() ? 'met' : 'breached';
  }
  const now = input.now ?? new Date();
  if (now.getTime() > input.dueAt.getTime()) return 'breached';
  const remainingMs = input.dueAt.getTime() - now.getTime();
  if (remainingMs <= 24 * 60 * 60 * 1000) return 'due_soon';
  return 'on_track';
}

export function isSlaBreached(dueAt: Date | null | undefined, completedAt?: Date | null, now = new Date()): boolean {
  if (!dueAt) return false;
  const comparison = completedAt ?? now;
  return comparison.getTime() > dueAt.getTime();
}

export function escalationDue(
  breachAt: Date,
  rules: Array<{ afterMinutes: number }>,
  now = new Date(),
): number | null {
  if (rules.length === 0) return null;
  const elapsedMinutes = (now.getTime() - breachAt.getTime()) / 60_000;
  let level: number | null = null;
  rules.forEach((rule, index) => {
    if (elapsedMinutes >= rule.afterMinutes) level = index + 1;
  });
  return level;
}

export const SLA_PRIORITY_MULTIPLIER: Record<IssuePriority, number> = {
  low: 1.5,
  normal: 1,
  high: 0.6,
  urgent: 0.35,
};
