import type { AuthRefreshResponse } from "@finplan/shared";
import { api } from "./api";

/** `ApiError.code` when a refresh finds no session to resume (a signed-out visit). */
export const NO_SESSION = "NO_SESSION";

/**
 * Resume the session from the httpOnly refresh cookie (never the body).
 * Rejects with {@link NO_SESSION} when there is no session to resume: the
 * backend answers 204 to a signed-out visit, so the browser logs no error.
 */
export async function refreshToken(): Promise<AuthRefreshResponse> {
  const session = await api("POST /api/auth/refresh", { body: {} });
  if (!session) {
    // Same shape as ApiError (code + statusCode), so callers handle it alike.
    throw Object.assign(new Error("No session"), { code: NO_SESSION, statusCode: 204 });
  }
  return session;
}
