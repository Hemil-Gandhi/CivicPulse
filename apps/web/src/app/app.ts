import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from './core/auth.service';
import { ToastService, type ToastTone } from './core/toast.service';
import { initials } from './core/format';
import { IconComponent } from './shared/icon.component';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  readonly auth = inject(AuthService);
  readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  readonly currentUrl = signal(this.router.url);
  readonly mobileOpen = signal(false);
  readonly accountOpen = signal(false);
  readonly year = new Date().getFullYear();

  readonly isAuthRoute = computed(() => {
    const url = this.currentUrl();
    return url.startsWith('/login') || url.startsWith('/register');
  });

  readonly initials = computed(() => initials(this.auth.user()?.displayName));

  constructor() {
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((event) => {
        this.currentUrl.set(event.urlAfterRedirects);
        this.mobileOpen.set(false);
        this.accountOpen.set(false);
      });
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (!target?.closest('.account-menu')) this.accountOpen.set(false);
  }

  toggleMobile(): void {
    this.mobileOpen.update((open) => !open);
  }

  toggleAccount(): void {
    this.accountOpen.update((open) => !open);
  }

  closeMenus(): void {
    this.mobileOpen.set(false);
    this.accountOpen.set(false);
  }

  toastIcon(tone: ToastTone): string {
    if (tone === 'error') return 'alert-circle';
    if (tone === 'warning') return 'warning';
    if (tone === 'info') return 'info';
    return 'check-circle';
  }

  async logout(): Promise<void> {
    await this.auth.logout();
    this.toast.show('You have been signed out.', 'info');
    await this.router.navigateByUrl('/');
  }
}
