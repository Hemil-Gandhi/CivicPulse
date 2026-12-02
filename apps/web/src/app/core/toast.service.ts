import { Injectable, signal } from '@angular/core';

export type ToastTone = 'success' | 'error' | 'info' | 'warning';

export interface Toast {
  id: number;
  message: string;
  tone: ToastTone;
  title: string;
}

let nextId = 1;

@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly state = signal<Toast[]>([]);
  readonly toasts = this.state.asReadonly();

  show(message: string, tone: ToastTone = 'success', title?: string): void {
    const toast: Toast = {
      id: nextId++,
      message,
      tone,
      title: title ?? this.defaultTitle(tone),
    };
    this.state.update((items) => [...items.slice(-2), toast]);
    setTimeout(() => this.dismiss(toast.id), 5200);
  }

  error(message: string): void {
    this.show(message, 'error');
  }

  success(message: string): void {
    this.show(message, 'success');
  }

  dismiss(id: number): void {
    this.state.update((items) => items.filter((item) => item.id !== id));
  }

  private defaultTitle(tone: ToastTone): string {
    if (tone === 'error') return 'Something went wrong';
    if (tone === 'warning') return 'Heads up';
    if (tone === 'info') return 'CivicPulse';
    return 'Done';
  }
}
