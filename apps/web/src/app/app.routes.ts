import { Routes } from '@angular/router';
import { authGuard, analyticsGuard, operationsGuard } from './core/guards';

export const routes: Routes = [
  {
    path: '',
    title: 'CivicPulse · Vadodara civic intelligence',
    loadComponent: () => import('./pages/home/home.page').then((module) => module.HomePage),
  },
  {
    path: 'issues',
    title: 'Community reports · CivicPulse',
    loadComponent: () => import('./pages/issues/issues.page').then((module) => module.IssuesPage),
  },
  {
    path: 'issues/:id',
    title: 'Report detail · CivicPulse',
    loadComponent: () =>
      import('./pages/issue-detail/issue-detail.page').then((module) => module.IssueDetailPage),
  },
  {
    path: 'map',
    title: 'City map · CivicPulse',
    loadComponent: () => import('./pages/map/map.page').then((module) => module.MapPage),
  },
  {
    path: 'report',
    title: 'Report an issue · CivicPulse',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/report/report.page').then((module) => module.ReportPage),
  },
  {
    path: 'login',
    title: 'Sign in · CivicPulse',
    data: { mode: 'login' },
    loadComponent: () => import('./pages/auth/auth.page').then((module) => module.AuthPage),
  },
  {
    path: 'register',
    title: 'Create an account · CivicPulse',
    data: { mode: 'register' },
    loadComponent: () => import('./pages/auth/auth.page').then((module) => module.AuthPage),
  },
  {
    path: 'operations',
    title: 'Operations queue · CivicPulse',
    canActivate: [operationsGuard],
    loadComponent: () =>
      import('./pages/operations/operations.page').then((module) => module.OperationsPage),
  },
  {
    path: 'analytics',
    title: 'Civic analytics · CivicPulse',
    canActivate: [analyticsGuard],
    loadComponent: () =>
      import('./pages/analytics/analytics.page').then((module) => module.AnalyticsPage),
  },
  {
    path: '**',
    title: 'Page not found · CivicPulse',
    loadComponent: () =>
      import('./pages/not-found/not-found.page').then((module) => module.NotFoundPage),
  },
];
