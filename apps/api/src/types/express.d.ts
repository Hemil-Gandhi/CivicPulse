import type { Role } from '@civicpulse/contracts';

export interface AuthUser {
  id: string;
  displayName: string;
  email: string | null;
  phone: string | null;
  roles: Role[];
  cityId: string;
  departmentIds: string[];
  wardIds: string[];
  permissions: string[];
  preferredLanguage: 'en' | 'gu' | 'hi';
  isVerified: boolean;
  notificationPreferences: {
    inApp: boolean;
    email: boolean;
    push: boolean;
  };
  sessionFamilyId: string;
}

declare global {
  namespace Express {
    interface Request {
      id?: string;
      user?: AuthUser;
      requestStartTime?: number;
    }
  }
}

export {};
