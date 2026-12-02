import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { ToastService } from '../../core/toast.service';
import { ApiError } from '../../core/api.service';
import { IconComponent } from '../../shared/icon.component';

type AuthMode = 'login' | 'register';

interface DemoAccount {
  label: string;
  email: string;
  password: string;
  role: string;
}

const DEMO_ACCOUNTS: DemoAccount[] = [
  { label: 'Citizen', email: 'citizen@civicpulse.demo', password: 'CivicPulse@123', role: 'Report and verify' },
  { label: 'Operator', email: 'operator@civicpulse.demo', password: 'CivicPulse@123', role: 'City operations' },
  { label: 'Admin', email: 'admin@civicpulse.demo', password: 'Admin@12345', role: 'Full city view' },
];

@Component({
  selector: 'app-auth',
  imports: [RouterLink, IconComponent],
  templateUrl: './auth.page.html',
  styleUrl: './auth.page.scss',
})
export class AuthPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  readonly mode = signal<AuthMode>('login');
  readonly displayName = signal('');
  readonly email = signal('');
  readonly password = signal('');
  readonly confirmPassword = signal('');
  readonly showPassword = signal(false);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly demoAccounts = DEMO_ACCOUNTS;
  readonly showDemoPassword = signal(false);

  readonly isRegister = computed(() => this.mode() === 'register');
  readonly redirectTo = computed(() => {
    const target = this.route.snapshot.queryParamMap.get('redirect');
    return target && target.startsWith('/') ? target : null;
  });

  readonly passwordIssue = computed(() => {
    if (!this.isRegister() || this.password().length === 0) return '';
    const password = this.password();
    if (password.length < 10) return 'Use at least 10 characters.';
    if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      return 'Include at least one letter and one number.';
    }
    return '';
  });

  readonly canSubmit = computed(() => {
    if (this.loading()) return false;
    if (this.isRegister()) {
      return (
        this.displayName().trim().length >= 2 &&
        this.email().trim().length > 3 &&
        this.password().length >= 10 &&
        this.confirmPassword() === this.password() &&
        !this.passwordIssue()
      );
    }
    return this.email().trim().length > 3 && this.password().length > 0;
  });

  ngOnInit(): void {
    this.mode.set(this.route.snapshot.data['mode'] === 'register' ? 'register' : 'login');
  }

  fillDemo(account: DemoAccount): void {
    this.email.set(account.email);
    this.password.set(account.password);
    this.error.set('');
  }

  async submit(): Promise<void> {
    if (!this.canSubmit()) {
      this.error.set(
        this.isRegister()
          ? 'Check the highlighted fields and try again.'
          : 'Enter your email and password to sign in.',
      );
      return;
    }
    if (this.isRegister() && this.confirmPassword() !== this.password()) {
      this.error.set('The two passwords do not match.');
      return;
    }

    this.loading.set(true);
    this.error.set('');
    try {
      if (this.isRegister()) {
        await this.auth.register({
          displayName: this.displayName().trim(),
          email: this.email().trim(),
          password: this.password(),
        });
        this.toast.success('Welcome to CivicPulse. Your account is ready.');
        await this.router.navigateByUrl(this.redirectTo() ?? '/report');
      } else {
        await this.auth.login(this.email().trim(), this.password());
        this.toast.success('Signed in. Welcome back.');
        await this.router.navigateByUrl(this.redirectTo() ?? '/');
      }
    } catch (error) {
      this.error.set(this.explain(error));
    } finally {
      this.loading.set(false);
    }
  }

  private explain(error: unknown): string {
    if (error instanceof ApiError) {
      if (error.code === 'INVALID_CREDENTIALS' || error.status === 401) {
        return 'That email and password combination did not match. Try a demo account below.';
      }
      if (error.code === 'RATE_LIMITED' || error.status === 429) {
        return 'Too many attempts. Wait a minute before trying again.';
      }
      if (error.details.length > 0 && error.details[0]?.message) {
        return error.details[0]!.message;
      }
      return error.message;
    }
    return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
  }
}
