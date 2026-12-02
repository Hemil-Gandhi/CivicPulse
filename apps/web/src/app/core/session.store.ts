import { Injectable, computed, signal } from '@angular/core';
import type { AuthResponse, SessionUser } from '@civicpulse/contracts';

const TOKEN_KEY = 'civicpulse.accessToken';
const USER_KEY = 'civicpulse.sessionUser';

function readStoredUser(): SessionUser | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as SessionUser) : null;
  } catch {
    return null;
  }
}

function readStoredToken(): string | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

@Injectable({ providedIn: 'root' })
export class SessionStore {
  private readonly userState = signal<SessionUser | null>(readStoredUser());
  private readonly tokenState = signal<string | null>(readStoredToken());

  readonly user = this.userState.asReadonly();
  readonly token = this.tokenState.asReadonly();
  readonly isAuthenticated = computed(() => Boolean(this.userState() && this.tokenState()));

  setSession(response: AuthResponse): void {
    this.userState.set(response.user);
    this.tokenState.set(response.accessToken);
    this.persist(response.user, response.accessToken);
  }

  setUser(user: SessionUser): void {
    this.userState.set(user);
    this.persist(user, this.tokenState());
  }

  clear(): void {
    this.userState.set(null);
    this.tokenState.set(null);
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
      } catch {
        // Storage can be unavailable in private browsing; the in-memory state is still cleared.
      }
    }
  }

  private persist(user: SessionUser | null, token: string | null): void {
    if (typeof localStorage === 'undefined') return;
    try {
      if (user) {
        localStorage.setItem(USER_KEY, JSON.stringify(user));
      } else {
        localStorage.removeItem(USER_KEY);
      }
      if (token) {
        localStorage.setItem(TOKEN_KEY, token);
      } else {
        localStorage.removeItem(TOKEN_KEY);
      }
    } catch {
      // Ignore storage quota/privacy errors; the session still works in memory.
    }
  }
}
