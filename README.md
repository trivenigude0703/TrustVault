# TrustVault — Secure Document Sharing & Auditing Platform

TrustVault is a full-stack Next.js (App Router) and Supabase application built around five non-negotiable security guarantees (**G1–G5**):

- **G1 — Private by Default**: Uploaded documents reside in a private Supabase Storage bucket under random UUID object paths. Zero public URLs exist; unauthenticated or unauthorized requests fail closed (`401` / `404`).
- **G2 — Immediate Revocation**: Revoking access updates live database permissions transactionally. Every subsequent view, download, or metadata request fails immediately.
- **G3 — Granular Permission Enforcement**: `VIEW` permits inline viewing only and returns `403` on the download endpoint; `DOWNLOAD` permits both; `OWNER` grants full lifecycle control.
- **G4 — Owner-Only Actions & Least Privilege**: Only owners (or authorized admins for platform management) can share, revoke, or delete. Users cannot self-elevate to `ADMIN` or alter their own permissions.
- **G5 — Tamper-Evident Audit Trail**: Append-only `audit_logs` protected by PostgreSQL triggers (`BEFORE UPDATE / DELETE / TRUNCATE`) and serialized HMAC-SHA256 hash chaining (`Verify Integrity`).

---

## Technology Stack

- **Frontend**: Next.js 15 (App Router), TypeScript, React 19, Tailwind CSS, Radix UI / shadcn-style components, Lucide icons
- **Backend**: Next.js Server API Routes, centralized server-side authorization (`src/lib/security.ts`), Zod input validation, CSRF origin checks, sliding-window rate limiting
- **Database & Auth & Storage**: Supabase PostgreSQL (with RLS, triggers, and transactional RPCs), Supabase Auth (`@supabase/ssr`), Supabase Private Storage (`documents` bucket)
- **Automated Testing**: Vitest (backend & security integration tests using embedded PostgreSQL via `@electric-sql/pglite`) + Playwright (multi-browser E2E tests in Chrome)

---

## Application Pages

1. `/` — Landing page
2. `/signup` — User registration
3. `/login` — Login
4. `/forgot-password` & `/reset-password` — Password recovery
5. `/dashboard` — User security overview & recent activity
6. `/uploads` — My Uploads management table
7. `/shared` — Shared With Me table
8. `/upload` — Private document upload
9. `/share` — Share document & assign `VIEW` / `DOWNLOAD`
10. `/manage-access` — Active share ACL & immediate revocation
11. `/documents/[id]` — Server-authorized document viewer
12. `/audit` — Owner audit history + hash-chain integrity verifier
13. `/settings` — Profile & password settings
14. `/admin` — Admin console (users & document metadata)
15. `/admin/audit` — Platform-wide admin audit dashboard
16. `/403` — Unauthorized access page
17. `/404` — Resource not found page

---

## Setup & Deployment Instructions

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Supabase (Hosted Backend)
1. Create a new project in [Supabase](https://supabase.com).
2. Run the SQL migrations in order inside the Supabase SQL Editor (or via `supabase db push`):
   - `supabase/migrations/001_schema.sql`
   - `supabase/migrations/002_rls_and_security.sql`
   - `supabase/migrations/003_transactional_rpcs.sql`
3. Verify in Supabase Storage that the `documents` bucket exists and **Public bucket** is **OFF** (`public = false`).
4. In Supabase Auth -> URL Configuration, add your site URL and redirect URL `<NEXT_PUBLIC_APP_URL>/reset-password`.
5. To grant `ADMIN` role to an account via trusted server-side SQL in Supabase SQL Editor:
   ```sql
   UPDATE public.profiles SET role = 'ADMIN' WHERE email = 'admin@yourdomain.com';
   ```

### 3. Configure Environment Variables
Copy `.env.example` to `.env.local` for local development (never commit `.env.local`):
```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
AUDIT_HMAC_SECRET=replace-with-64-hex-char-cryptographic-secret
NEXT_PUBLIC_APP_URL=http://localhost:3000
MAX_UPLOAD_SIZE_BYTES=10485760
SUPABASE_STORAGE_BUCKET=documents
TRUSTVAULT_ALLOW_LOCAL_PG=false
```

### 4. Deploy to Vercel
1. Push this repository to GitHub (ensure `.env*` files are ignored via `.gitignore`).
2. Import the GitHub repository into Vercel.
3. Add all environment variables from `.env.example` in **Vercel Project Settings -> Environment Variables** (ensure `TRUSTVAULT_ALLOW_LOCAL_PG` is `false` or omitted in production).
4. Deploy. `vercel.json` automatically configures HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy`.

---

## Running Automated Security Tests

### Backend & Security Gate Tests (Vitest)
```bash
npm run test:security
```
Runs `tests/security/guarantees.test.ts` covering G1–G5, DB trigger immutability, controlled tampering detection, concurrent revocation, upload magic-byte validation, CSRF, SQLi, and session expiration.

### End-to-End Browser Tests (Playwright)
```bash
npm run build
npm run test:e2e
```
Runs `tests/e2e/trustvault.spec.ts` against the production Next.js build (`next start`) across separate Chrome contexts for Alice, Bob, and Charlie, verifying UI + API enforcement and mobile/desktop responsiveness.

---

## Production Security Checklist
- [ ] `SUPABASE_SERVICE_ROLE_KEY` and `AUDIT_HMAC_SECRET` are set only as server-side secrets (never `NEXT_PUBLIC_`).
- [ ] `TRUSTVAULT_ALLOW_LOCAL_PG` is NOT `"true"` in production.
- [ ] Supabase Storage bucket `documents` is private (`public = false`) with no public read policies.
- [ ] All three SQL migrations (`001`, `002`, `003`) are applied and RLS is enabled on all tables.
- [ ] `AUDIT_HMAC_SECRET` is a unique 32+ byte cryptographic random hex string and rotated/backed up securely.
- [ ] HTTPS is enforced (`Strict-Transport-Security` active on Vercel).
