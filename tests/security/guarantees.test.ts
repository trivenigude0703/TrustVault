import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import crypto from "crypto";
import { GET as getAdminOverview } from "@/app/api/admin/overview/route";
import { DELETE as deleteAudit, GET as getAudit, PATCH as patchAudit, POST as postAudit, PUT as putAudit } from "@/app/api/audit/route";
import { GET as verifyAuditRoute } from "@/app/api/audit/verify/route";
import { POST as forgotPasswordRoute } from "@/app/api/auth/forgot-password/route";
import { POST as loginRoute } from "@/app/api/auth/login/route";
import { POST as logoutRoute } from "@/app/api/auth/logout/route";
import { GET as getMeRoute, PATCH as patchMeRoute } from "@/app/api/auth/me/route";
import { POST as registerRoute } from "@/app/api/auth/register/route";
import { POST as resetPasswordRoute } from "@/app/api/auth/reset-password/route";
import { GET as downloadDocRoute } from "@/app/api/documents/[id]/download/route";
import { DELETE as deleteDocRoute, GET as getDocRoute } from "@/app/api/documents/[id]/route";
import { DELETE as revokeShareRoute } from "@/app/api/documents/[id]/shares/[userId]/route";
import { GET as getSharesRoute, POST as shareDocRoute } from "@/app/api/documents/[id]/shares/route";
import { GET as viewDocRoute } from "@/app/api/documents/[id]/view/route";
import { GET as listDocsRoute, POST as uploadDocRoute } from "@/app/api/documents/route";
import { promoteUserRoleServerSide } from "@/lib/auth-service";
import { getLocalPg, resetLocalPgForTest } from "@/lib/local-pg";
import { LOCAL_SESSION_COOKIE } from "@/lib/security";

class TestClient {
  public cookieHeader = "";
  public userId = "";
  public email = "";

  private captureCookies(res: Response) {
    const setCookie = res.headers.get("set-cookie");
    if (setCookie) {
      const firstPart = setCookie.split(";")[0];
      if (firstPart.startsWith(`${LOCAL_SESSION_COOKIE}=`)) {
        const val = firstPart.split("=")[1];
        this.cookieHeader = val ? firstPart : "";
      }
    }
  }

  async json(
    handler: (req: Request, ctx?: any) => Promise<Response>,
    method: string,
    urlPath: string,
    body?: unknown,
    params?: Record<string, string>,
    extraHeaders: Record<string, string> = {}
  ) {
    const headers: Record<string, string> = {
      host: "localhost:3000",
      origin: "http://localhost:3000",
      ...extraHeaders,
    };
    if (this.cookieHeader) headers.cookie = this.cookieHeader;
    if (body !== undefined) headers["content-type"] = "application/json";

    const req = new Request(`http://localhost:3000${urlPath}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    const res = await handler(req, params ? { params: Promise.resolve(params) } : undefined);
    this.captureCookies(res);
    const text = await res.text();
    let parsed: any = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // keep raw
    }
    return { status: res.status, headers: res.headers, body: parsed, rawText: text };
  }

  async upload(filename: string, content: Buffer, mime = "application/pdf") {
    const formData = new FormData();
    formData.append("file", new File([new Uint8Array(content)], filename, { type: mime }));
    const headers: Record<string, string> = {
      host: "localhost:3000",
      origin: "http://localhost:3000",
    };
    if (this.cookieHeader) headers.cookie = this.cookieHeader;

    const req = new Request("http://localhost:3000/api/documents", {
      method: "POST",
      headers,
      body: formData,
    });
    const res = await uploadDocRoute(req);
    const body = await res.json();
    return { status: res.status, body };
  }
}

async function createRegisteredClient(fullName: string, email: string, password = "Password123"): Promise<TestClient> {
  const client = new TestClient();
  const reg = await client.json(registerRoute, "POST", "/api/auth/register", {
    fullName,
    email,
    password,
    confirmPassword: password,
  });
  expect(reg.status).toBe(201);
  client.userId = reg.body.user.id;
  client.email = email;

  const login = await client.json(loginRoute, "POST", "/api/auth/login", {
    email,
    password,
  });
  expect(login.status).toBe(200);
  expect(client.cookieHeader).toContain(`${LOCAL_SESSION_COOKIE}=`);
  return client;
}

const VALID_PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n", "utf8");

describe("TrustVault Security Hard Gates (G1 - G5) & Edge Cases", () => {
  let alice: TestClient;
  let bob: TestClient;
  let charlie: TestClient;
  let admin: TestClient;

  beforeAll(() => {
    process.env.TRUSTVAULT_ALLOW_LOCAL_PG = "true";
    process.env.AUDIT_HMAC_SECRET = "trustvault-vitest-hmac-secret-key-at-least-32-chars";
    process.env.MAX_UPLOAD_SIZE_BYTES = String(1024 * 1024); // 1 MB for quick oversized test
  });

  beforeEach(async () => {
    await resetLocalPgForTest();
    alice = await createRegisteredClient("Alice Vance", "alice@trustvault.test");
    bob = await createRegisteredClient("Bob Mercer", "bob@trustvault.test");
    charlie = await createRegisteredClient("Charlie Rogue", "charlie@trustvault.test");
    admin = await createRegisteredClient("Security Admin", "admin@trustvault.test");
    await promoteUserRoleServerSide(admin.userId, "ADMIN");
  });

  it("G1: Private by default — blocks all unauthorized access, IDOR, direct API calls, and path enumeration", async () => {
    const up = await alice.upload("confidential-q4.pdf", VALID_PDF);
    expect(up.status).toBe(201);
    const docId = up.body.document.id;

    // Never expose internal storagePath
    expect(up.body.document.storagePath).toBeUndefined();

    // Charlie (stranger) attempts metadata, view, download, shares
    expect((await charlie.json(getDocRoute, "GET", `/api/documents/${docId}`, undefined, { id: docId })).status).toBe(404);
    expect((await charlie.json(viewDocRoute, "GET", `/api/documents/${docId}/view`, undefined, { id: docId })).status).toBe(404);
    expect((await charlie.json(downloadDocRoute, "GET", `/api/documents/${docId}/download`, undefined, { id: docId })).status).toBe(404);
    expect((await charlie.json(getSharesRoute, "GET", `/api/documents/${docId}/shares`, undefined, { id: docId })).status).toBe(404);

    // Charlie lists documents -> empty
    const list = await charlie.json(listDocsRoute, "GET", "/api/documents");
    expect(list.status).toBe(200);
    expect(list.body.owned).toEqual([]);
    expect(list.body.shared).toEqual([]);

    // Guessed random UUID & invalid UUID / path traversal
    const randomId = crypto.randomUUID();
    expect((await charlie.json(viewDocRoute, "GET", `/api/documents/${randomId}/view`, undefined, { id: randomId })).status).toBe(404);
    expect((await charlie.json(viewDocRoute, "GET", "/api/documents/../../etc/passwd/view", undefined, { id: "../../etc/passwd" })).status).toBe(404);

    // Unauthenticated client
    const anon = new TestClient();
    expect((await anon.json(listDocsRoute, "GET", "/api/documents")).status).toBe(401);
    expect((await anon.json(viewDocRoute, "GET", `/api/documents/${docId}/view`, undefined, { id: docId })).status).toBe(401);
    expect((await anon.json(downloadDocRoute, "GET", `/api/documents/${docId}/download`, undefined, { id: docId })).status).toBe(401);
  });

  it("G2: Immediate revocation — kills all view/download/metadata access across sessions & concurrent requests", async () => {
    const up = await alice.upload("merger-terms.pdf", VALID_PDF);
    const docId = up.body.document.id;

    // Share with Bob (DOWNLOAD)
    const shareRes = await alice.json(
      shareDocRoute,
      "POST",
      `/api/documents/${docId}/shares`,
      { email: bob.email, permission: "DOWNLOAD" },
      { id: docId }
    );
    expect(shareRes.status).toBe(200);

    // Bob views and downloads successfully
    expect((await bob.json(viewDocRoute, "GET", `/api/documents/${docId}/view`, undefined, { id: docId })).status).toBe(200);
    expect((await bob.json(downloadDocRoute, "GET", `/api/documents/${docId}/download`, undefined, { id: docId })).status).toBe(200);

    // Alice revokes Bob immediately
    const revokeRes = await alice.json(
      revokeShareRoute,
      "DELETE",
      `/api/documents/${docId}/shares/${bob.userId}`,
      undefined,
      { id: docId, userId: bob.userId }
    );
    expect(revokeRes.status).toBe(200);
    expect(revokeRes.body.share.status).toBe("REVOKED");

    // Every subsequent endpoint fails immediately with 404
    expect((await bob.json(getDocRoute, "GET", `/api/documents/${docId}`, undefined, { id: docId })).status).toBe(404);
    expect((await bob.json(viewDocRoute, "GET", `/api/documents/${docId}/view`, undefined, { id: docId })).status).toBe(404);
    expect((await bob.json(downloadDocRoute, "GET", `/api/documents/${docId}/download`, undefined, { id: docId })).status).toBe(404);

    // Re-login does NOT restore access
    const bobRelogin = new TestClient();
    await bobRelogin.json(loginRoute, "POST", "/api/auth/login", {
      email: bob.email,
      password: "Password123",
    });
    expect((await bobRelogin.json(viewDocRoute, "GET", `/api/documents/${docId}/view`, undefined, { id: docId })).status).toBe(404);

    // Concurrent revocation & view stress check
    await alice.json(
      shareDocRoute,
      "POST",
      `/api/documents/${docId}/shares`,
      { email: bob.email, permission: "VIEW" },
      { id: docId }
    );
    const [revConc, ...viewConcs] = await Promise.all([
      alice.json(revokeShareRoute, "DELETE", `/api/documents/${docId}/shares/${bob.userId}`, undefined, { id: docId, userId: bob.userId }),
      bob.json(viewDocRoute, "GET", `/api/documents/${docId}/view`, undefined, { id: docId }),
      bob.json(viewDocRoute, "GET", `/api/documents/${docId}/view`, undefined, { id: docId }),
    ]);
    expect(revConc.status).toBe(200);
    expect(viewConcs.every((r) => r.status === 200 || r.status === 404)).toBe(true);
    // After concurrent revoke finishes, access MUST be 404
    expect((await bob.json(viewDocRoute, "GET", `/api/documents/${docId}/view`, undefined, { id: docId })).status).toBe(404);
  });

  it("G3: Permission enforcement — VIEW allows inline view and blocks download; DOWNLOAD allows both; no self-escalation", async () => {
    const up = await alice.upload("board-deck.pdf", VALID_PDF);
    const docId = up.body.document.id;

    // Grant VIEW
    expect(
      (await alice.json(shareDocRoute, "POST", `/api/documents/${docId}/shares`, { email: bob.email, permission: "VIEW" }, { id: docId })).status
    ).toBe(200);

    // VIEW works with inline header & nosniff
    const viewRes = await bob.json(viewDocRoute, "GET", `/api/documents/${docId}/view`, undefined, { id: docId });
    expect(viewRes.status).toBe(200);
    expect(viewRes.headers.get("content-disposition")).toContain("inline");
    expect(viewRes.headers.get("x-content-type-options")).toBe("nosniff");

    // DOWNLOAD must be rejected with 403
    const dlForbidden = await bob.json(downloadDocRoute, "GET", `/api/documents/${docId}/download`, undefined, { id: docId });
    expect(dlForbidden.status).toBe(403);

    // Bob cannot escalate his own permission
    const bobEscalate = await bob.json(
      shareDocRoute,
      "POST",
      `/api/documents/${docId}/shares`,
      { email: bob.email, permission: "DOWNLOAD" },
      { id: docId }
    );
    expect(bobEscalate.status).toBe(403);

    // Alice updates Bob to DOWNLOAD (tests duplicate-share prevention -> updates in-place)
    const upgradeRes = await alice.json(
      shareDocRoute,
      "POST",
      `/api/documents/${docId}/shares`,
      { email: bob.email, permission: "DOWNLOAD" },
      { id: docId }
    );
    expect(upgradeRes.status).toBe(200);
    const sharesList = await alice.json(getSharesRoute, "GET", `/api/documents/${docId}/shares`, undefined, { id: docId });
    expect(sharesList.body.shares.filter((s: any) => s.status === "ACTIVE")).toHaveLength(1);

    // Bob can now download with attachment header
    const dlAllowed = await bob.json(downloadDocRoute, "GET", `/api/documents/${docId}/download`, undefined, { id: docId });
    expect(dlAllowed.status).toBe(200);
    expect(dlAllowed.headers.get("content-disposition")).toContain("attachment");
    expect(dlAllowed.headers.get("content-type")).toBe("application/octet-stream");
  });

  it("G4: Owner-only actions & role escalation prevention", async () => {
    const up = await alice.upload("ip-roadmap.pdf", VALID_PDF);
    const docId = up.body.document.id;

    // Share with Bob (DOWNLOAD)
    await alice.json(shareDocRoute, "POST", `/api/documents/${docId}/shares`, { email: bob.email, permission: "DOWNLOAD" }, { id: docId });

    // Bob (recipient) cannot share, revoke, or delete
    expect((await bob.json(shareDocRoute, "POST", `/api/documents/${docId}/shares`, { email: charlie.email, permission: "VIEW" }, { id: docId })).status).toBe(403);
    expect((await bob.json(revokeShareRoute, "DELETE", `/api/documents/${docId}/shares/${bob.userId}`, undefined, { id: docId, userId: bob.userId })).status).toBe(403);
    expect((await bob.json(deleteDocRoute, "DELETE", `/api/documents/${docId}`, undefined, { id: docId })).status).toBe(403);

    // Charlie (stranger) gets 404 on owner actions
    expect((await charlie.json(shareDocRoute, "POST", `/api/documents/${docId}/shares`, { email: charlie.email, permission: "DOWNLOAD" }, { id: docId })).status).toBe(404);
    expect((await charlie.json(deleteDocRoute, "DELETE", `/api/documents/${docId}`, undefined, { id: docId })).status).toBe(404);

    // Bob cannot make himself ADMIN via profile PATCH or registration
    const roleHack = await bob.json(patchMeRoute, "PATCH", "/api/auth/me", { fullName: "Bob Hack", role: "ADMIN" });
    expect(roleHack.status).toBe(400);
    const meCheck = await bob.json(getMeRoute, "GET", "/api/auth/me");
    expect(meCheck.body.user.role).toBe("USER");

    // Non-admin cannot access admin overview or admin audit scope
    expect((await bob.json(getAdminOverview, "GET", "/api/admin/overview")).status).toBe(403);
    expect((await bob.json(getAudit, "GET", "/api/audit?scope=admin")).status).toBe(403);
    expect((await admin.json(getAdminOverview, "GET", "/api/admin/overview")).status).toBe(200);

    // Alice deletes document -> 200 and inaccessible thereafter
    expect((await alice.json(deleteDocRoute, "DELETE", `/api/documents/${docId}`, undefined, { id: docId })).status).toBe(200);
    expect((await alice.json(viewDocRoute, "GET", `/api/documents/${docId}/view`, undefined, { id: docId })).status).toBe(404);
    expect((await bob.json(viewDocRoute, "GET", `/api/documents/${docId}/view`, undefined, { id: docId })).status).toBe(404);
  });

  it("G5: Audit integrity — exact single events, API & DB trigger immutability, hash chain verification & tamper detection", async () => {
    const up = await alice.upload("audit-spec.txt", Buffer.from("Confidential specs", "utf8"), "text/plain");
    const docId = up.body.document.id;

    await alice.json(shareDocRoute, "POST", `/api/documents/${docId}/shares`, { email: bob.email, permission: "DOWNLOAD" }, { id: docId });
    await bob.json(viewDocRoute, "GET", `/api/documents/${docId}/view`, undefined, { id: docId });
    await bob.json(downloadDocRoute, "GET", `/api/documents/${docId}/download`, undefined, { id: docId });
    await alice.json(revokeShareRoute, "DELETE", `/api/documents/${docId}/shares/${bob.userId}`, undefined, { id: docId, userId: bob.userId });
    await alice.json(deleteDocRoute, "DELETE", `/api/documents/${docId}`, undefined, { id: docId });

    // Owner sees exact sequence of actions on her document
    const docAudit = await alice.json(getAudit, "GET", `/api/audit?scope=owner&documentId=${docId}`);
    expect(docAudit.status).toBe(200);
    const actions = docAudit.body.entries.map((e: any) => e.action);
    expect(actions).toEqual(["UPLOAD", "SHARE", "VIEW", "DOWNLOAD", "REVOKE", "DELETE"]);

    // Verify 4 LOGIN events across the 4 accounts
    const adminAudit = await admin.json(getAudit, "GET", "/api/audit?scope=admin&action=LOGIN");
    expect(adminAudit.status).toBe(200);
    expect(adminAudit.body.entries).toHaveLength(4);

    // Charlie cannot view Alice's document audit logs
    const charlieAudit = await charlie.json(getAudit, "GET", `/api/audit?scope=owner&documentId=${docId}`);
    expect(charlieAudit.body.entries).toEqual([]);

    // API mutations on /api/audit are rejected
    expect((await alice.json(postAudit, "POST", "/api/audit", { action: "FAKE" })).status).toBe(403);
    expect((await alice.json(putAudit, "PUT", "/api/audit", { action: "FAKE" })).status).toBe(403);
    expect((await alice.json(patchAudit, "PATCH", "/api/audit", { action: "FAKE" })).status).toBe(403);
    expect((await alice.json(deleteAudit, "DELETE", "/api/audit")).status).toBe(403);

    // Verify intact hash chain
    const verifyOk = await admin.json(verifyAuditRoute, "GET", "/api/audit/verify");
    expect(verifyOk.status).toBe(200);
    expect(verifyOk.body.integrity.valid).toBe(true);
    expect(verifyOk.body.integrity.verifiedEntries).toBeGreaterThanOrEqual(10);

    // DB trigger immutability test
    const db = await getLocalPg();
    await expect(db.query(`UPDATE public.audit_logs SET action = 'DELETE' WHERE seq = 1`)).rejects.toThrow(/append-only/i);
    await expect(db.query(`DELETE FROM public.audit_logs WHERE seq = 1`)).rejects.toThrow(/append-only/i);

    // Controlled tampering test (attacker with DB superuser drops trigger and modifies seq=3)
    await db.exec(`DROP TRIGGER trg_audit_no_update ON public.audit_logs;`);
    await db.query(`UPDATE public.audit_logs SET action = 'DELETE' WHERE seq = 3`);

    const verifyTampered = await admin.json(verifyAuditRoute, "GET", "/api/audit/verify");
    expect(verifyTampered.status).toBe(200);
    expect(verifyTampered.body.integrity.valid).toBe(false);
    expect(verifyTampered.body.integrity.brokenAtSeq).toBe(3);
  });

  it("Input validation, upload safety, session expiry, password reset, SQLi, XSS, and CSRF defenses", async () => {
    // 1. Unsupported extension & spoofed content (HTML/XSS pretending to be PDF)
    const spoofedPdf = await alice.upload("evil.pdf", Buffer.from("<script>alert(1)</script>", "utf8"));
    expect(spoofedPdf.status).toBe(400);

    const exeUpload = await alice.upload("payload.exe", Buffer.from("MZ\x90\x00", "utf8"), "application/octet-stream");
    expect(exeUpload.status).toBe(400);

    // 2. Oversized upload (> 1 MB test limit)
    const oversized = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(1024 * 1024 + 50, 0x41)]);
    const bigRes = await alice.upload("too-big.pdf", oversized);
    expect(bigRes.status).toBe(413);

    // 3. Malformed JSON
    const badJsonReq = new Request("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: { host: "localhost:3000", origin: "http://localhost:3000", "content-type": "application/json" },
      body: "{bad-json",
    });
    expect((await loginRoute(badJsonReq)).status).toBe(400);

    // 4. CSRF defense on cross-origin POST
    const csrfBlocked = await alice.json(
      shareDocRoute,
      "POST",
      `/api/documents/${crypto.randomUUID()}/shares`,
      { email: bob.email, permission: "VIEW" },
      { id: crypto.randomUUID() },
      { origin: "https://attacker.evil", "sec-fetch-site": "cross-site" }
    );
    expect(csrfBlocked.status).toBe(403);

    // 5. SQL injection attempt in search / email lookup
    const sqliAudit = await alice.json(
      getAudit,
      "GET",
      `/api/audit?scope=owner&search=${encodeURIComponent("' OR '1'='1'; DROP TABLE audit_logs; --")}`
    );
    expect(sqliAudit.status).toBe(200);
    expect(sqliAudit.body.entries).toEqual([]);

    // 6. Session expiration & logout invalidation
    await alice.json(logoutRoute, "POST", "/api/auth/logout");
    expect((await alice.json(getMeRoute, "GET", "/api/auth/me")).status).toBe(401);

    // 7. Forgot & Reset password flow invalidates sessions
    const forgot = await bob.json(forgotPasswordRoute, "POST", "/api/auth/forgot-password", {
      email: bob.email,
    });
    expect(forgot.status).toBe(200);
    const resetToken = forgot.body.devResetToken;
    expect(resetToken).toBeTruthy();

    const reset = await new TestClient().json(resetPasswordRoute, "POST", "/api/auth/reset-password", {
      token: resetToken,
      password: "NewPassword456",
      confirmPassword: "NewPassword456",
    });
    expect(reset.status).toBe(200);

    // Old Bob session is invalidated after password change
    expect((await bob.json(getMeRoute, "GET", "/api/auth/me")).status).toBe(401);

    // 8. Re-login multiple times with updated credentials succeeds consistently
    const bobLogin1 = new TestClient();
    expect((await bobLogin1.json(loginRoute, "POST", "/api/auth/login", { email: bob.email, password: "NewPassword456" })).status).toBe(200);
    await bobLogin1.json(logoutRoute, "POST", "/api/auth/logout");
    const bobLogin2 = new TestClient();
    expect((await bobLogin2.json(loginRoute, "POST", "/api/auth/login", { email: bob.email, password: "NewPassword456" })).status).toBe(200);
  });
});
