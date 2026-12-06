# TrustVault Security Test Report (`SECURITY_TEST_REPORT.md`)

**Execution Environment**:
- Application: TrustVault Next.js 15 App Router + TypeScript
- Database & Storage Mode for Automated CI Verification: Local embedded PostgreSQL (`@electric-sql/pglite`) executing the TrustVault relational schema, constraints, unique active-share index, and append-only triggers + private local disk vault (`TRUSTVAULT_ALLOW_LOCAL_PG=true`). *(Hosted Supabase credentials are not configured in this workspace; see `README.md` for hosted Supabase setup.)*

## 1. Build & Static Checks

| Check | Command | Outcome |
|---|---|---|
| TypeScript Strict Check | `npm run typecheck` | **PASS** (0 errors) |
| Production Next.js Build & ESLint | `npm run build` | **PASS** (22 routes compiled cleanly) |

## 2. Backend & Security Gate Suite (Vitest — `npm run test:security`)

File: `tests/security/guarantees.test.ts` (6 test suites, 6 passed, 0 failed)

| Guarantee / Control | Verified Scenarios | Result |
|---|---|---|
| **G1 — No Unauthorized Access** | Private-by-default uploads; Charlie (`404`) blocked on metadata, `/view`, `/download`, `/shares`, guessed UUIDs, and path traversal; unauthenticated `401`; `storagePath` never exposed | **PASS** |
| **G2 — Immediate Revocation** | Bob granted `DOWNLOAD` -> views/downloads (`200`) -> Alice revokes -> Bob immediately gets `404` on metadata, `/view`, `/download`; re-login still `404`; concurrent revoke + view race verified | **PASS** |
| **G3 — Permission Enforcement** | Bob granted `VIEW` -> `/view` (`200` inline + `nosniff`), `/download` (`403`); Bob self-escalation attempt (`403`); Alice upgrades to `DOWNLOAD` without duplicate active share -> `/download` (`200` attachment) | **PASS** |
| **G4 — Owner-Only Actions & RBAC** | Recipient Bob blocked (`403`) from sharing, revoking, deleting; stranger Charlie blocked (`404`); `role: "ADMIN"` rejected on `/api/auth/me` (`400`); non-admin blocked from `/api/admin/overview` and admin audit (`403`); owner delete (`200`) | **PASS** |
| **G5 — Audit Integrity** | Exact 1:1 `LOGIN`, `UPLOAD`, `SHARE`, `VIEW`, `DOWNLOAD`, `REVOKE`, `DELETE` events; `/api/audit` mutations rejected (`403`); PostgreSQL triggers reject `UPDATE`/`DELETE`; `/api/audit/verify` passes intact log and detects controlled DB tampering at `seq=3` | **PASS** |
| **Input Validation & Hardening** | Spoofed `.pdf` containing `<script>`, `.exe` upload rejected (`400`); oversized upload rejected (`413`); malformed JSON (`400`); cross-origin CSRF blocked (`403`); SQLi payload parameterized; logout & password reset invalidate sessions (`401`) | **PASS** |

## 3. End-to-End Multi-Browser Suite (Playwright Chrome — `npm run test:e2e`)

File: `tests/e2e/trustvault.spec.ts` against production build (`next start` on `http://127.0.0.1:3100`, 1 passed, 0 failed)

| E2E Scenario | Verified Behavior in Real Chrome Contexts | Result |
|---|---|---|
| Registration & Login | Alice, Bob, Charlie sign up and sign in via UI forms | **PASS** |
| Private Upload & G1 Probe | Alice uploads `q4-board-secret.txt`; Charlie hits `/documents/:id` (`HTTP 404`) and `/api/documents/:id/view` (`404`) | **PASS** |
| G3 UI & API Enforcement | Alice shares `VIEW` with Bob; Bob sees View-only banner, no Download link, and direct `/download` returns `403` | **PASS** |
| G2 Immediate Revocation | Alice clicks Revoke -> Confirm Revoke; Bob reloads viewer and immediately sees `HTTP 404` (`404` on `/view` & `/download`) | **PASS** |
| G5 Audit & Integrity UI | Alice views document audit table (`UPLOAD`, `SHARE`, `VIEW`, `REVOKE`) and clicks `Verify Integrity` -> `Audit Chain Verified Intact` | **PASS** |
| RBAC & Mobile Layout | Non-admin Alice visiting `/admin` redirected to `/403`; mobile `390x844` renders responsive navigation drawer button | **PASS** |
