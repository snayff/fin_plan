# Data Privacy

## PII Inventory

The following personally identifiable information is stored:

| Field         | Location                | Purpose                         |
| ------------- | ----------------------- | ------------------------------- |
| `email`       | `User` table            | Login identifier                |
| `name`        | `User` table            | Display name in household       |
| `name`        | `Member` table          | Member display name             |
| `dateOfBirth` | `Member` table          | Age-based financial forecasting |
| `email`       | `HouseholdInvite` table | Invite addressee                |
| `actorName`   | `AuditLog` table        | Who made the change             |
| IP address    | `AuditLog` table        | Security audit trail            |
| User agent    | `AuditLog` table        | Security audit trail            |
| IP address    | `RefreshToken` table    | Active-session list             |
| User agent    | `RefreshToken` table    | Active-session list             |

## Storage Rules

1. **Passwords:** Bcrypt-hashed with cost factor 12 (`SALT_ROUNDS` in `apps/backend/src/utils/password.ts`). Plaintext passwords are never stored or logged.
2. **Refresh tokens:** SHA-256 hashed before database storage (`apps/backend/src/utils/jwt.ts`). The raw token exists only in the httpOnly cookie.
3. **No plaintext secrets in the database.** If a new secret field is needed, hash it before storage.

## Logging Rules

1. **Never log** email, password, token values, or refresh tokens.
2. Use `userId` for log correlation — not email.
3. The audit service's `SYSTEM_FIELDS` set (applied by `isHiddenField` in `computeDiff`) keeps sensitive fields such as `passwordHash`, `tokenHash` and `email` out of audit diffs. See [audit-logging.md](audit-logging.md).

## Token Storage

1. **Access tokens:** Memory only (Zustand store). Never written to localStorage, sessionStorage, or cookies.
2. **Refresh tokens:** httpOnly cookie with `sameSite=strict` and `secure=true` in production. Never exposed to JavaScript.
3. **CSRF tokens:** Issued by `GET /api/auth/csrf-token` and required (`X-CSRF-Token` header) on the state-changing auth endpoints and invite accept.

## Cookie Policy

| Attribute  | Value                             |
| ---------- | --------------------------------- |
| `httpOnly` | `true`                            |
| `secure`   | `true` in production              |
| `sameSite` | `strict`                          |
| `path`     | `/api/auth/refresh`               |
| Storage    | No localStorage for tokens — ever |

## Retention

1. **Refresh tokens:** Revoked, not deleted, on rotation, logout, session revoke and reuse detection (reuse detection revokes the whole family). The daily retention pass deletes rows, with their IP address and user agent, once they are past their idle expiry (`expires_at`) or absolute session expiry (`session_expires_at`). All of a user's rows are removed when the user is deleted.
2. **Audit logs + IP/user-agent:** Deleted after 180 days by `startRetentionJob` in `apps/backend/src/services/retention.service.ts` (first run 60 seconds after boot, then daily). See [audit-logging.md](audit-logging.md).
3. The retention job covers `AuditLog` and `RefreshToken` rows.
