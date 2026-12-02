import { z } from 'zod';

const passwordSchema = z
  .string()
  .min(10, 'Use at least 10 characters.')
  .max(128, 'Password is too long.')
  .refine((value) => /[A-Za-z]/.test(value) && /\d/.test(value), 'Include at least one letter and one number.');

export const registerSchema = z
  .object({
    displayName: z.string().trim().min(2).max(80),
    email: z.string().trim().toLowerCase().email().max(254),
    password: passwordSchema,
    preferredLanguage: z.enum(['en', 'gu', 'hi']).default('en'),
    citySlug: z.string().trim().min(2).max(80).optional(),
    consentVersion: z.string().trim().min(1).max(40),
    acceptPrivacy: z.literal(true),
  })
  .strict();

export const loginSchema = z
  .object({
    email: z.string().trim().toLowerCase().email().max(254),
    password: z.string().min(1).max(128),
  })
  .strict();

export const updateProfileSchema = z
  .object({
    displayName: z.string().trim().min(2).max(80).optional(),
    preferredLanguage: z.enum(['en', 'gu', 'hi']).optional(),
    notificationPreferences: z
      .object({
        inApp: z.boolean().optional(),
        email: z.boolean().optional(),
        push: z.boolean().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(128),
    newPassword: passwordSchema,
  })
  .strict();

export const forgotPasswordSchema = z.object({ email: z.string().trim().toLowerCase().email().max(254) }).strict();

export const resetPasswordSchema = z
  .object({
    token: z.string().min(20).max(200),
    password: passwordSchema,
  })
  .strict();

export const sessionParamsSchema = z.object({ familyId: z.string().uuid() }).strict();

export const otpRequestSchema = z
  .object({
    phone: z.string().trim().min(10).max(20),
  })
  .strict();

export const otpVerifySchema = z
  .object({
    phone: z.string().trim().min(10).max(20),
    code: z.string().trim().min(4).max(8),
  })
  .strict();

export const consentSchema = z
  .object({
    version: z.string().trim().min(1).max(40),
    type: z.enum(['privacy_notice', 'terms_of_use']).default('privacy_notice'),
  })
  .strict();
