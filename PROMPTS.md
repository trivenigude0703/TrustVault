# TrustVault Development & Prompt Log (`PROMPTS.md`)

This log documents the actual engineering iterations, bugs discovered by automated builds/tests, security refinements, and fixes verified during the build of TrustVault.

---

## 1. Architecture & Initial Generation
- **Task**: Build TrustVault (Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui, Supabase Auth/PostgreSQL/Private Storage) satisfying Security Guarantees G1–G5.
- **Design Decisions Made Upfront**:
  - Avoided returning `403` to uninvited strangers on document endpoints; returned `404` when a caller is neither the owner nor an active recipient so document UUIDs cannot be enumerated (while returning `403` to active `VIEW`-only recipients hitting `/download` or non-owners hitting share/revoke/delete).
  - Avoided signed storage URLs for document access; all file bytes stream exclusively through `/api/documents/[id]/view` and `/api/documents/[id]/download` after live database authorization.
  - Enforced append-only audit logs with PostgreSQL `BEFORE UPDATE OR DELETE OR TRUNCATE` triggers + `pg_advisory_xact_lock` serialization + HMAC-SHA256 hash chaining (`previous_hash` -> `entry_hash`).

## 2. Issues Discovered & Corrected During Build and Testing

### Issue 1: Implicit `any` Types in `@supabase/ssr` Cookie Adapter
- **Observed**: `npm run typecheck` failed with `TS7006` / `TS7031` on `cookiesToSet` in `src/lib/supabase/server.ts` and `src/middleware.ts`.
- **Fix**: Explicitly typed `cookiesToSet: { name: string; value: string; options: CookieOptions }[]` using `CookieOptions` from `@supabase/ssr`.
- **Verification**: `npm run typecheck` exited with code 0.

### Issue 2: External Network Dependency in `next/font/google`
- **Observed**: `npm run build` failed in offline/sandboxed environment with `getaddrinfo ENOTFOUND fonts.googleapis.com` from `Inter` in `src/app/layout.tsx`.
- **Fix**: Replaced `next/font/google` with local system sans-serif typography (`font-sans antialiased`), eliminating an unnecessary external network dependency at build and runtime.
- **Verification**: `npm run build` compiled and generated all 22 routes cleanly (exit code 0).

### Issue 3: Timestamp Millisecond Precision Loss Breaking G5 Audit Hash Verification
- **Observed**: The first run of `npm run test:security` (`tests/security/guarantees.test.ts`) passed G1–G4 and edge tests, but **failed** G5 (`verifyAuditIntegrity()` returned `valid: false`).
- **Root Cause**: `@electric-sql/pglite` returns `timestamptz` columns as native JavaScript `Date` objects. `mapAuditRow()` previously ran `new Date(String(row.timestamp)).toISOString()`. Calling `String(date)` converts a `Date` to a human-readable string without milliseconds (e.g., `"Sun Dec 06 2026 17:09:10 GMT+0530"`), dropping `.123` ms precision and causing the recomputed HMAC-SHA256 hash to mismatch the stored `entry_hash`.
- **Fix**: Added `toIsoString()` in `src/lib/security.ts` checking `if (val instanceof Date) return val.toISOString();` before falling back to `new Date(String(val)).toISOString()`.
- **Verification**: Re-ran `npm run test:security` — all 6/6 security test suites (G1–G5 + edge cases) passed.

### Issue 4: Playwright E2E Strict-Mode Locator & Windows `webServer` Process Cleanup
- **Observed**: The first Playwright run (`npm run test:e2e`) executed end-to-end through signup, login, upload, Charlie's `404`, Alice's `VIEW` share, Bob's `403` download block, Alice's immediate revoke, and Bob's `404` after reload, then failed on `alicePage.getByText("UPLOAD")` because strict mode matched sidebar links (`My Uploads`, `Upload Document`), the filter `<option value="UPLOAD">`, and the audit table cell. Additionally, Playwright's built-in `webServer` teardown hung on Windows child handles.
- **Fix**:
  1. Scoped audit action assertions to `alicePage.locator("table").getByText(..., { exact: true })` in `tests/e2e/trustvault.spec.ts`.
  2. Added `scripts/run-e2e.mjs` to start `next start`, wait for `/api/health`, run Playwright, and cleanly terminate the Windows process tree (`taskkill /PID ... /T /F`).
- **Verification**: `npm run test:e2e` passed 1/1 in Chrome (`40.9s`, exit code 0).
