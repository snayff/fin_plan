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

/** `ApiError.code` when a refresh finds no session to resume (a signed-out visit). */
export const NO_SESSION = "NO_SESSION";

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

  /**
   * Resume the session from the httpOnly refresh cookie (never the body).
   * Rejects with {@link NO_SESSION} when there is no session to resume: the
   * backend answers 204 to a signed-out visit, so the browser logs no error.
   */
  async refreshToken(): Promise<AuthRefreshResponse> {
    const session = await apiClient.post<AuthRefreshResponse | undefined>(
      "/api/auth/refresh",
      {}
    );
    if (!session) {
      // Same shape as ApiError (code + statusCode), so callers handle it alike.
      throw Object.assign(new Error("No session"), { code: NO_SESSION, statusCode: 204 });
    }
    return session;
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
