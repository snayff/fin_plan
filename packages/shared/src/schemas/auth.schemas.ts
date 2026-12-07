import { z } from "zod";
import { EMAIL_MAX, NAME_MAX, PASSWORD_MAX } from "./common.schemas";

/**
 * Minimum length for any newly-set password. This schema is the only place the
 * rule is enforced: the backend services do not re-check it.
 */
export const NEW_PASSWORD_MIN = 12;

/** A password being set (register / change / reset / invite accept): 12–128 chars. */
export const newPasswordSchema = z
  .string()
  .min(NEW_PASSWORD_MIN, `Password must be at least ${NEW_PASSWORD_MIN} characters long`)
  .max(PASSWORD_MAX, "Password is too long");

/**
 * A password supplied for verification only (the current password on change).
 * Only bounded — never re-length-validated, since we merely compare it.
 */
const currentPasswordSchema = z.string().min(1).max(PASSWORD_MAX);

/** Reset token carried in the reset-password link. Bounded to reject oversized payloads. */
const resetTokenSchema = z.string().min(1).max(512);

/** POST /api/auth/register (unauthenticated). */
export const registerSchema = z.object({
  email: z.string().trim().max(EMAIL_MAX).email(),
  password: newPasswordSchema,
  name: z.string().trim().min(1).max(NAME_MAX),
});
export type RegisterInput = z.infer<typeof registerSchema>;

/**
 * POST /api/auth/login (unauthenticated). The password is only bounded, never
 * length-checked, so a login never reveals the password policy.
 */
export const loginSchema = z.object({
  email: z.string().trim().max(EMAIL_MAX).email(),
  password: currentPasswordSchema,
  rememberMe: z.boolean().optional().default(false),
});
/** The request body: `rememberMe` may be omitted (it defaults to false). */
export type LoginInput = z.input<typeof loginSchema>;

/** PATCH /api/auth/me (authenticated). */
export const updateProfileSchema = z.object({
  name: z.string().trim().min(1).max(NAME_MAX),
});
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

/**
 * POST /api/auth/change-password (authenticated).
 * Verifies `currentPassword`, sets `newPassword`, and revokes all sessions.
 */
export const changePasswordSchema = z.object({
  currentPassword: currentPasswordSchema,
  newPassword: newPasswordSchema,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

/**
 * POST /api/auth/forgot-password (unauthenticated).
 * Always returns a generic 200 regardless of whether the account exists.
 */
export const forgotPasswordSchema = z.object({
  email: z.string().trim().max(EMAIL_MAX).email(),
});
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

/**
 * POST /api/auth/reset-password (unauthenticated).
 * Validates the reset token, then sets `newPassword` and revokes all sessions.
 */
export const resetPasswordSchema = z.object({
  token: resetTokenSchema,
  newPassword: newPasswordSchema,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
