# TrustVault Threat Model & Security Architecture (`THREATS.md`)

## 1. System Overview & Assets Protected

TrustVault is a confidential document sharing and auditing platform designed around five hard security guarantees (**G1–G5**).

### Protected Assets
1. **Confidential Document Bytes**: Stored exclusively in a private Supabase Storage bucket (`documents`) under random UUID object paths (`vault/<uuid>.bin`), never exposed via public or long-lived signed URLs.
2. **Document Metadata & Access Control Lists**: PostgreSQL tables `public.documents` and `public.document_shares` tracking ownership, recipient permissions (`VIEW` | `DOWNLOAD`), and revocation state (`ACTIVE` | `REVOKED`).
3. **Authentication Credentials & Sessions**: Passwords hashed via Supabase Auth (or scrypt + 16-byte random salt in local PostgreSQL test mode) and HttpOnly, SameSite=Lax cookies backed by server-verified sessions.
4. **Tamper-Evident Audit Trail**: Append-only `public.audit_logs` records protected by PostgreSQL triggers (`BEFORE UPDATE`, `BEFORE DELETE`, `BEFORE TRUNCATE`) and HMAC-SHA256 hash chaining (`previous_hash` -> `entry_hash`).
5. **Administrative Privileges**: `profiles.role` (`USER` | `ADMIN`), strictly guarded against client-side self-elevation.

---

## 2. Trust Boundaries

1. **Browser / Unauthenticated Client -> Next.js Server**: Untrusted boundary. All client input, cookies, URLs, document IDs, and form payloads are untrusted and validated with Zod schemas and CSRF checks.
2. **Next.js API Routes / Server Components -> Authorization Layer (`src/lib/security.ts`)**: Every document and audit operation calls centralized server-side functions (`requireAuthenticatedUser()`, `requireAdmin()`, `getDocumentForUser()`, `authorizeDocumentView()`, `authorizeDocumentDownload()`, `authorizeDocumentShare()`, `authorizeDocumentRevoke()`, `authorizeDocumentDelete()`).
3. **Authorization Layer -> PostgreSQL & Private Storage**: Database mutations + audit log writes execute inside serialized PostgreSQL transactions (`tv_*_with_audit` RPCs / PGlite transactions). Storage credentials (`SUPABASE_SERVICE_ROLE_KEY`, `AUDIT_HMAC_SECRET`) live strictly on the server and are never exposed to the browser.

---

## 3. Attack Scenarios, Mitigations & Automated Proof

| Threat / Attack Vector | Mitigation Implemented | Automated Verification |
|---|---|---|
| **IDOR / Guessed Document IDs (G1)** | `getDocumentForUser()` validates UUID format and resolves ownership or `ACTIVE` share from live database state on every request. Strangers receive `404` (same as non-existent IDs) to prevent resource enumeration. | `tests/security/guarantees.test.ts` (G1), `tests/e2e/trustvault.spec.ts` |
| **Unauthorized / Unauthenticated API Access (G1)** | `requireAuthenticatedUser()` runs before any document, share, or audit logic and rejects missing/expired sessions with `401`. | `tests/security/guarantees.test.ts` (G1) |
| **Direct Storage Exposure (G1)** | Storage bucket `documents` is private (`public = false`) with zero public policies. `storage_path` is stripped from all API responses. Bytes are streamed only through `/api/documents/[id]/view` and `/api/documents/[id]/download`. | `tests/security/guarantees.test.ts` (G1), `supabase/migrations/002_rls_and_security.sql` |
| **Bypassing Revoked Access / Cached Links (G2)** | No capability tokens or long-lived signed URLs are issued. Revocation (`authorizeDocumentRevoke()`) atomically marks `status = 'REVOKED'` + writes `REVOKE` audit log. Every view/download queries live DB with `Cache-Control: no-store`. | `tests/security/guarantees.test.ts` (G2), `tests/e2e/trustvault.spec.ts` |
| **Permission Escalation (`VIEW` -> `DOWNLOAD`, Self-Share, Admin Escalation) (G3, G4)** | `/api/documents/[id]/download` enforces `accessLevel === 'OWNER' \| 'DOWNLOAD'` and returns `403` for `VIEW` users. `shareRequestSchema` + `assertCanManageDocument` block recipients from altering permissions. `updateProfileSchema.strict()` + `prevent_role_escalation` DB trigger + RLS prevent `USER` -> `ADMIN` elevation. | `tests/security/guarantees.test.ts` (G3, G4), `tests/e2e/trustvault.spec.ts` |
| **Unauthorized Owner Actions (G4)** | `authorizeDocumentShare`, `authorizeDocumentRevoke`, and `authorizeDocumentDelete` require `doc.ownerId === user.id \|\| user.role === 'ADMIN'`. Recipients get `403`; strangers get `404`. | `tests/security/guarantees.test.ts` (G4) |
| **Audit Log Tampering / Deletion / Race Forking (G5)** | `/api/audit` rejects `POST/PUT/PATCH/DELETE` with `403`. RLS grants zero insert/update/delete policies to clients. PostgreSQL triggers (`trg_audit_no_update`, `trg_audit_no_delete`, `trg_audit_no_truncate`) block mutations even at SQL level. `pg_advisory_xact_lock` serializes writes so the HMAC-SHA256 hash chain cannot fork. | `tests/security/guarantees.test.ts` (G5: DB trigger rejection + controlled tampering detection via `/api/audit/verify`) |
| **Session Hijacking / Expiration** | HttpOnly `SameSite=Lax` (Secure in prod) session cookies; server-side expiry checks; password reset invalidates active sessions. | `tests/security/guarantees.test.ts` |
| **SQL Injection** | Parameterized queries (`$1, $2`) in PostgreSQL/PGlite and parameterized PostgREST/RPC calls in Supabase; UUID validation on path params. | `tests/security/guarantees.test.ts` |
| **Stored XSS via Malicious Uploads** | `validateUploadedFile()` verifies both extension and binary magic bytes (rejecting HTML/scripts disguised as PDF/PNG). `/view` serves `X-Content-Type-Options: nosniff` and restrictive CSP (`default-src 'none'; script-src 'none'`); `/download` forces `application/octet-stream` attachment. | `tests/security/guarantees.test.ts`, `src/lib/validation.ts` |
| **CSRF on State-Changing Routes** | `verifyCsrf()` checks `Sec-Fetch-Site` and `Origin`/`Referer` vs `Host` on all non-GET/HEAD/OPTIONS routes, paired with `SameSite=Lax` HttpOnly cookies. | `tests/security/guarantees.test.ts` |
| **Brute Force / Abuse (Rate Limiting)** | Sliding-window rate limiting (`src/lib/rate-limit.ts`) on `/api/auth/register`, `/api/auth/login`, `/api/auth/forgot-password`, `/api/documents`, and `/api/documents/[id]/shares`. | `src/lib/rate-limit.ts` |

---

## 4. Residual Risks & Honest Limitations

1. **Client-Side Screen Capture / Exfiltration of Viewed Content**: Once a browser renders a `VIEW`-only document on screen, no web server can technically prevent a user from taking screenshots, photographing the monitor, or reading decoded DOM/canvas/browser memory. TrustVault enforces the `VIEW` vs `DOWNLOAD` boundary strictly at the server endpoints (`/view` inline without attachment vs `/download` returning `403`) and hides viewer download UI controls, while acknowledging this browser physics limitation honestly.
2. **Pre-Revocation Delivered Bytes**: Downloads completed or document bytes already transmitted to a recipient's browser/device *before* revocation occurs cannot be remotely erased from the recipient's local disk. Revocation guarantees that **every new request** after revocation commits is immediately denied.
3. **Database Superuser + Secret Compromise**: While triggers and HMAC-SHA256 hash chaining detect tampering of intermediate or modified rows, an attacker holding *both* raw PostgreSQL superuser access (to drop triggers and truncate the tail of `audit_logs`) *and* `AUDIT_HMAC_SECRET` could rewrite the chain from the truncation point onward. Mitigate in production by exporting periodic audit chain head hashes (`seq`, `entry_hash`) to an external immutable WORM sink.
4. **In-Memory Rate Limiter Scope**: `src/lib/rate-limit.ts` operates per-Node-instance in memory; in multi-region serverless Vercel deployments, pair it with Redis/Upstash or Vercel WAF rules for globally shared rate-limit counters.
