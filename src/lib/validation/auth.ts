import { z } from 'zod';
import { emailSchema, idSchema, passwordSchema, personNameSchema } from './common';

export const registerSchema = z.object({
  name: personNameSchema,
  email: emailSchema,
  password: passwordSchema,
  acceptTerms: z.boolean().refine((value) => value === true, { message: 'You must accept the Terms of Service and Privacy Policy.' }),
  next: z.string().max(300).optional(),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required.').max(128),
  remember: z.boolean().optional().default(false),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const verifyEmailSchema = z.object({
  token: z.string().min(10, 'Verification token is required.').max(200),
  /** Optional app-relative destination to continue to after verification (e.g. an invitation). */
  next: z.string().max(300).optional(),
});

export const resendVerificationSchema = z.object({
  email: emailSchema,
});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z.object({
  token: z.string().min(10, 'Reset token is required.').max(200),
  password: passwordSchema,
});

export const changePasswordSchema = z.object({
  /** Not required for accounts that only sign in with OAuth (no password yet). */
  currentPassword: z.string().max(128).optional().default(''),
  newPassword: passwordSchema,
});

export const twoFactorChallengeSchema = z.object({
  challengeToken: z.string().min(10).max(2000),
  code: z.string().trim().min(6, 'Enter the 6-digit code or a recovery code.').max(20),
  remember: z.boolean().optional().default(false),
});

export const twoFactorCodeSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code from your authenticator app.'),
});

export const twoFactorDisableSchema = z.object({
  password: z.string().max(128).optional().default(''),
  code: z.string().trim().min(6, 'Enter a 6-digit authenticator code or a recovery code.').max(20),
});

export const updateProfileSchema = z.object({
  name: personNameSchema.optional(),
  timezone: z.string().trim().max(64).optional().nullable(),
  theme: z.enum(['light', 'dark', 'system']).optional(),
});

export const deleteAccountSchema = z.object({
  password: z.string().max(128).optional().default(''),
  confirmation: z
    .string()
    .refine((value) => value === 'DELETE', { message: 'Type DELETE to confirm account deletion.' }),
});

export const revokeSessionSchema = z.object({ sessionId: idSchema });

export const notificationListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type TwoFactorChallengeInput = z.infer<typeof twoFactorChallengeSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type TwoFactorCodeInput = z.infer<typeof twoFactorCodeSchema>;
export type TwoFactorDisableInput = z.infer<typeof twoFactorDisableSchema>;
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResendVerificationInput = z.infer<typeof resendVerificationSchema>;
export type RevokeSessionInput = z.infer<typeof revokeSessionSchema>;
export type NotificationPreferencesUpdateInput = z.infer<typeof notificationPreferencesUpdateSchema>;

export const notificationPreferenceSchema = z.object({
  category: z.string().min(1).max(40),
  inApp: z.boolean(),
  email: z.boolean(),
});
export const notificationPreferencesUpdateSchema = z.object({
  preferences: z.array(notificationPreferenceSchema).min(1).max(20),
});
