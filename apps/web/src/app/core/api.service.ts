import { Injectable } from '@angular/core';
import type { ApiSuccess, AuthResponse, MediaItem } from '@civicpulse/contracts';
import { SessionStore } from './session.store';
import { readCookie } from './format';

export type QueryParams = Record<string, string | number | boolean | null | undefined>;

export interface RequestOptions {
  params?: QueryParams;
  headers?: Record<string, string>;
  skipRefresh?: boolean;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: Array<{ field?: string; message: string; code?: string }> = [],
    readonly requestId: string | null = null,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly base = '/api/v1';
  private refreshInFlight: Promise<boolean> | null = null;

  constructor(private readonly store: SessionStore) {}

  get<T>(path: string, options: RequestOptions = {}): Promise<ApiSuccess<T>> {
    return this.request<ApiSuccess<T>>('GET', path, undefined, options);
  }

  post<T>(path: string, body?: unknown, options: RequestOptions = {}): Promise<ApiSuccess<T>> {
    return this.request<ApiSuccess<T>>('POST', path, body, options);
  }

  patch<T>(path: string, body?: unknown, options: RequestOptions = {}): Promise<ApiSuccess<T>> {
    return this.request<ApiSuccess<T>>('PATCH', path, body, options);
  }

  delete<T>(path: string, options: RequestOptions = {}): Promise<ApiSuccess<T>> {
    return this.request<ApiSuccess<T>>('DELETE', path, undefined, options);
  }

  async upload(file: File, stage: 'report' | 'observation' | 'completion' = 'report'): Promise<MediaItem> {
    const form = new FormData();
    form.append('file', file);
    form.append('stage', stage);
    const response = await this.request<ApiSuccess<MediaItem>>('POST', '/media/upload', form, {});
    return response.data;
  }

  async refreshSession(): Promise<boolean> {
    if (this.refreshInFlight) return this.refreshInFlight;
    this.refreshInFlight = (async () => {
      const csrfToken = readCookie('cp_csrf');
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
      try {
        const response = await fetch(`${this.base}/auth/refresh`, {
          method: 'POST',
          headers,
          credentials: 'include',
          cache: 'no-store',
        });
        if (!response.ok) {
          this.store.clear();
          return false;
        }
        const payload = (await response.json()) as ApiSuccess<AuthResponse>;
        if (!payload.success || !payload.data?.accessToken) {
          this.store.clear();
          return false;
        }
        this.store.setSession(payload.data);
        return true;
      } catch {
        this.store.clear();
        return false;
      }
    })().finally(() => {
      this.refreshInFlight = null;
    });
    return this.refreshInFlight;
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
    options: RequestOptions = {},
    retried = false,
  ): Promise<T> {
    const url = this.buildUrl(path, options.params);
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(options.headers ?? {}),
    };

    if (body !== undefined && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
    }

    const token = this.store.token();
    if (token) headers['Authorization'] = `Bearer ${token}`;

    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers,
        credentials: 'include',
        cache: 'no-store',
        body:
          body === undefined
            ? undefined
            : body instanceof FormData
              ? body
              : JSON.stringify(body),
      });
    } catch {
      throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach CivicPulse. Check your connection and try again.');
    }

    if (response.status === 401 && !retried && !options.skipRefresh && !path.startsWith('/auth/')) {
      const refreshed = await this.refreshSession();
      if (refreshed) {
        return this.request<T>(method, path, body, options, true);
      }
    }

    if (response.status === 204) {
      return { success: true, data: null, meta: { requestId: '' } } as T;
    }

    let payload: unknown = null;
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      payload = await response.json().catch(() => null);
    } else {
      await response.text().catch(() => '');
    }

    if (!response.ok) {
      const errorBody = payload as
        | {
            error?: {
              code?: string;
              message?: string;
              details?: Array<{ field?: string; message: string; code?: string }>;
            };
            meta?: { requestId?: string };
          }
        | null;
      throw new ApiError(
        response.status,
        errorBody?.error?.code ?? `HTTP_${response.status}`,
        errorBody?.error?.message ?? `Request failed with status ${response.status}.`,
        errorBody?.error?.details ?? [],
        errorBody?.meta?.requestId ?? null,
      );
    }

    return payload as T;
  }

  private buildUrl(path: string, params?: QueryParams): string {
    const url = `${this.base}${path}`;
    if (!params) return url;
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== '') {
        search.set(key, String(value));
      }
    }
    const query = search.toString();
    return query ? `${url}?${query}` : url;
  }
}
