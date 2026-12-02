import { Injectable, computed, inject, signal } from '@angular/core';
import type { AuthResponse, Role, SessionUser } from '@civicpulse/contracts';
import { ApiService } from './api.service';
import { SessionStore } from './session.store';
import { readCookie, roleLabel } from './format';

export interface RegisterInput {
  displayName: string;
  email: string;
  password: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(ApiService);
  private readonly store = inject(SessionStore);
  private readonly restoring = signal(true);
  readonly ready = this.restoring.asReadonly();
  readonly user = this.store.user;
  readonly isLoggedIn = computed(() => Boolean(this.store.user() && this.store.token()));
  readonly displayRole = computed(() => {
    const roles = this.store.user()?.roles ?? [];
    return roles.length > 0 ? roleLabel(roles[0]!) : '';
  });
  readonly isStaff = computed(() => {
    const user = this.store.user();
    if (!user) return false;
    const permissions = user.permissions ?? [];
    return (
      permissions.includes('issue:read:city') ||
      permissions.includes('issue:read:department') ||
      permissions.includes('issue:read:assigned') ||
      permissions.includes('issue:assign') ||
      permissions.includes('issue:update_status') ||
      user.roles.some((role: Role) =>
        ['department_operator', 'field_worker', 'supervisor', 'city_admin', 'platform_admin'].includes(role),
      )
    );
  });
  readonly canViewAnalytics = computed(() => {
    const permissions = this.store.user()?.permissions ?? [];
    return permissions.some((permission) => permission.startsWith('analytics:read:'));
  });
  readonly canViewOperations = computed(() => {
    const permissions = this.store.user()?.permissions ?? [];
    return (
      permissions.includes('issue:read:city') ||
      permissions.includes('issue:read:department') ||
      permissions.includes('issue:read:assigned')
    );
  });

  async restore(): Promise<void> {
    this.restoring.set(true);
    try {
      if (this.store.token()) {
        try {
          const response = await this.api.get<SessionUser>('/auth/me', { skipRefresh: true });
          this.store.setUser(response.data);
          return;
        } catch {
          // Fall through to the refresh-cookie flow below.
        }
      }
      const hasCsrfCookie = Boolean(readCookie('cp_csrf'));
      if (hasCsrfCookie || this.store.token()) {
        await this.api.refreshSession();
      }
    } finally {
      this.restoring.set(false);
    }
  }

  async login(email: string, password: string): Promise<AuthResponse> {
    const response = await this.api.post<AuthResponse>(
      '/auth/login',
      { email, password },
      { skipRefresh: true },
    );
    this.store.setSession(response.data);
    return response.data;
  }

  async register(input: RegisterInput): Promise<AuthResponse> {
    const response = await this.api.post<AuthResponse>(
      '/auth/register',
      {
        displayName: input.displayName,
        email: input.email,
        password: input.password,
        preferredLanguage: 'en',
        citySlug: 'vadodara',
        consentVersion: '2026-01',
        acceptPrivacy: true,
      },
      { skipRefresh: true },
    );
    this.store.setSession(response.data);
    return response.data;
  }

  async logout(): Promise<void> {
    const csrfToken = readCookie('cp_csrf');
    try {
      await this.api.post(
        '/auth/logout',
        undefined,
        {
          skipRefresh: true,
          headers: csrfToken ? { 'X-CSRF-Token': csrfToken } : {},
        },
      );
    } catch {
      // Clearing local state is still the right outcome if the session already expired.
    } finally {
      this.store.clear();
    }
  }
}
