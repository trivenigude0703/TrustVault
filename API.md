# TrustVault API Documentation (`API.md`)

All endpoints enforce server-side session authentication (except `/api/auth/*` public entry points and `/api/health`). State-changing endpoints enforce CSRF validation (`verifyCsrf`) and Zod input validation.

## Authentication
- `POST /api/auth/register` — Register a new `USER` account (`{ fullName, email, password, confirmPassword }`). Client-supplied roles are ignored. Returns `201`.
- `POST /api/auth/login` — Authenticate with `{ email, password }`. Sets HttpOnly session cookies and records exactly one `LOGIN` audit entry. Returns `200`.
- `POST /api/auth/logout` — Invalidates current session and clears cookies. Returns `200`.
- `POST /api/auth/forgot-password` — Issues password reset instructions without leaking account existence. Returns `200`.
- `POST /api/auth/reset-password` — Resets password using recovery token or authenticated session and invalidates prior sessions. Returns `200`.
- `GET /api/auth/me` — Returns authenticated user profile (`401` if unauthenticated).
- `PATCH /api/auth/me` — Updates `fullName` only (`.strict()` schema rejects `role` or `id` modifications with `400`).

## Users
- `GET /api/users/search?email=<email>` — Exact-match lookup of an eligible registered user for sharing. Requires authentication.

## Documents
- `GET /api/documents` — Returns `{ owned, shared }` for the authenticated user (`storagePath` omitted).
- `POST /api/documents` — Multipart `file` upload. Validates extension + binary magic bytes + max upload size, writes to private storage under UUID path, and atomically records metadata + `UPLOAD` audit entry. Returns `201`.
- `GET /api/documents/:id` — Returns document metadata and caller's `accessLevel` (`OWNER` | `DOWNLOAD` | `VIEW`), or `404` if unauthorized/non-existent.
- `DELETE /api/documents/:id` — Owner/Admin only (`403` for recipients, `404` for strangers). Soft-deletes metadata, revokes all active shares, removes storage object, and logs `DELETE`.
- `GET /api/documents/:id/view` — Streams file inline (`Content-Disposition: inline`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, restrictive CSP) for `OWNER`, `DOWNLOAD`, or `VIEW`. Records one `VIEW` event. Returns `404` for unauthorized/revoked callers.
- `GET /api/documents/:id/download` — Streams file as attachment (`Content-Type: application/octet-stream`, `Content-Disposition: attachment`) for `OWNER` or `DOWNLOAD` only. Returns `403` for `VIEW`-only users and `404` for unauthorized/revoked callers. Records one `DOWNLOAD` event.

## Sharing & Revocation
- `GET /api/documents/:id/shares` — Lists shares for a document (Owner/Admin only; `403` for recipients, `404` for strangers).
- `POST /api/documents/:id/shares` — Grants or updates `{ email, permission: "VIEW" | "DOWNLOAD" }`. Prevents self-sharing and duplicate active shares; logs one `SHARE` event transactionally.
- `DELETE /api/documents/:id/shares/:userId` — Immediately marks active share `REVOKED` and logs one `REVOKE` event transactionally.

## Audit & Administration
- `GET /api/audit?scope=owner|admin&action=...&documentId=...&userId=...&from=...&to=...&search=...&page=1&pageSize=25` — Chronological audit trail. `scope=admin` requires `ADMIN` (`403` otherwise).
- `POST|PUT|PATCH|DELETE /api/audit` — Always returns `403 AUDIT_IMMUTABLE`.
- `GET /api/audit/verify` — Verifies the complete sequential HMAC-SHA256 hash chain and returns `{ integrity: { valid, totalEntries, verifiedEntries, brokenAtSeq, brokenEntryId, reason, checkedAt } }`.
- `GET /api/admin/overview` — Admin-only (`403` for `USER`) returning user directory, document metadata, and platform stats.
- `GET /api/health` — Service health check.
