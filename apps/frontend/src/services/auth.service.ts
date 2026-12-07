import type {
  AuthRefreshResponse,
  AuthSessionResponse,
  ChangePasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
  UpdateProfileInput,
  UserResponse,
} from "@finplan/shared";
import { apiClient } from "../lib/api";

/** The signed-in user, as the API sends it. */
export type User = UserResponse;

/** A new session: the user and an access token (the refresh token is a cookie). */
export type AuthResponse = AuthSessionResponse;

export const authService = {
  async register(data: RegisterInput): Promise<AuthResponse> {
    return apiClient.post<AuthResponse>("/api/auth/register", data);
  },

  async login(data: LoginInput): Promise<AuthResponse> {
    return apiClient.post<AuthResponse>("/api/auth/login", data);
  },

  async logout(token: string): Promise<void> {
    await apiClient.post("/api/auth/logout", {}, token);
  },

  async getCurrentUser(token: string): Promise<User> {
    return apiClient.get<User>("/api/auth/me", token);
  },

  async updateProfile(token: string, data: UpdateProfileInput): Promise<User> {
    return apiClient.patch<User>("/api/auth/me", data, token);
  },

  async refreshToken(): Promise<AuthRefreshResponse> {
    // The refresh token travels in its httpOnly cookie, not the body.
    return apiClient.post<AuthRefreshResponse>("/api/auth/refresh", {});
  },

  /**
   * Change the password for the signed-in user (SEC-2). On success the backend
   * revokes every session, so callers should treat this as a logout and route
   * the user back to /login.
   */
  async changePassword(token: string, data: ChangePasswordInput): Promise<void> {
    await apiClient.post<void>("/api/auth/change-password", data, token);
  },

  /**
   * Request a password-reset email (SEC-2). Always resolves the same way
   * (204) whether or not the account exists — never surface account existence
   * to the caller.
   */
  async forgotPassword(email: string): Promise<void> {
    await apiClient.post<void>("/api/auth/forgot-password", { email });
  },

  /** Complete a password reset with the token from the reset email (SEC-2). */
  async resetPassword(data: ResetPasswordInput): Promise<void> {
    await apiClient.post<void>("/api/auth/reset-password", data);
  },
};
