# Token Refresh and Session Lifecycle Guide

## Overview

The authentication flow keeps users signed in across page refreshes while enforcing secure session boundaries.

Current policy:

1. Access token lifetime: `15 minutes` (default).
2. Sliding idle session timeout: `7 days`.
3. Absolute session cap: `30 days` from login/register.
4. `Remember me` controls cookie persistence across browser restarts.

## Security Model

1. Access tokens are stored in memory only (Zustand state).
2. Refresh tokens are stored in an httpOnly cookie and never exposed to JavaScript.
3. Refresh token rotation is enabled on every `/api/auth/refresh` call.
4. Reuse detection revokes the full token family if a revoked refresh token is reused.

## Startup Auth Bootstrap (Fixes Refresh Logout)

On app load:

1. Frontend enters `authStatus = initializing`.
2. App calls `initializeAuth()` once.
3. `initializeAuth()` calls `/api/auth/refresh` (cookie-based). The refresh is a POST, so it needs a CSRF token; `index.html` preloads `GET /api/auth/csrf-token` alongside the JS, and `ApiClient` picks up that response.
4. If refresh succeeds, its response carries both the new access token and the user (`{ accessToken, user }`), so start-up needs no `GET /api/auth/me`.
5. Store transitions to `authenticated`.
6. If there is no refresh cookie (a signed-out visit), the refresh answers `204 No Content` and issues nothing, so the browser logs no failed request; the store transitions to `unauthenticated` quietly. If refresh fails (an invalid or expired cookie answers `401`), the store also transitions to `unauthenticated`.

In parallel, `main.tsx` starts downloading the current URL's page chunk (`preloadRoute` in `src/pageModules.ts`), so the page code is not waiting on auth to resolve.

While `authStatus = initializing`, the router shows a neutral loading screen and does not redirect to `/login`.

## Remember Me Behavior

Login supports:

```json
{
  "email": "user@example.com",
  "password": "your-password",
  "rememberMe": true
}
```

Behavior:

1. `rememberMe = false` (default): refresh cookie is a session cookie (clears on browser close).
2. `rememberMe = true`: refresh cookie is persistent with `maxAge` bounded by the remaining allowed session lifetime.

## Session Issuance

Every flow that signs a user in (register, login, invite accept) starts the session through `authService.issueSession`: a new access token and a refresh token in a new family, with `remember_me`, IP and user agent recorded. The flow service (`auth-flow.service.ts`, or `invite-flow.service.ts` for invite accept) writes the audit event (`REGISTER` or `LOGIN_SUCCESS`); the route then sets the cookie and sends `{ user, accessToken }` through `replyWithSession` (`lib/session-reply.ts`). Expired refresh-token rows are deleted by the daily retention pass (see [data-privacy.md](data-privacy.md)). Register uses a session cookie; invite accept uses a remembered (persistent) session; login follows the `rememberMe` flag. Users leave the API only through `toPublicUser`, which strips credential and 2FA fields.

## Refresh Token Lifecycle Rules

For each refresh token row:

1. `expires_at`: sliding idle timeout boundary.
2. `session_expires_at`: absolute session boundary.
3. `remember_me`: cookie persistence preference.

On refresh:

1. Reject if token is revoked.
2. Reject if token is idle-expired (`expires_at < now`).
3. Reject if token exceeds absolute cap (`session_expires_at < now`).
4. Revoke old token.
5. Issue new access + refresh token.
6. Set new `expires_at = min(now + 7 days, session_expires_at)`.
7. Keep same `session_expires_at` and `remember_me`.

## Environment Configuration

```env
# apps/backend/.env
JWT_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d
```

Notes:

1. JWT refresh expiry remains `7d` by default.
2. Database/session checks enforce absolute cap independently.
3. Cookie `secure` is enabled in production.

## Troubleshooting

See [troubleshooting/auth.md](../troubleshooting/auth.md) for symptom/cause/fix reference.
