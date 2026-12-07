import { expect, test } from "@playwright/test";
import path from "path";

const runId = Date.now();
const aliceEmail = `alice.${runId}@trustvault.test`;
const bobEmail = `bob.${runId}@trustvault.test`;
const charlieEmail = `charlie.${runId}@trustvault.test`;
const password = "Password123";

async function signUpAndSignIn(page: any, fullName: string, email: string) {
  await page.goto("/signup");
  await page.fill("#fullName", fullName);
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.fill("#confirmPassword", password);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/login/);

  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/dashboard/);
}

test.describe("TrustVault End-to-End Security & Responsive UI", () => {
  test("Full G1-G5 end-to-end flow across Alice, Bob, and Charlie browsers", async ({ browser }) => {
    const aliceCtx = await browser.newContext();
    const bobCtx = await browser.newContext();
    const charlieCtx = await browser.newContext();

    const alicePage = await aliceCtx.newPage();
    const bobPage = await bobCtx.newPage();
    const charliePage = await charlieCtx.newPage();

    // 1. Register & login all three users
    await signUpAndSignIn(alicePage, "Alice Vance", aliceEmail);
    await signUpAndSignIn(bobPage, "Bob Mercer", bobEmail);
    await signUpAndSignIn(charliePage, "Charlie Stranger", charlieEmail);

    // 2. Alice uploads a confidential TXT document via UI
    await alicePage.goto("/upload");
    const fileInput = alicePage.locator('input[type="file"]');
    await fileInput.setInputFiles({
      name: "q4-board-secret.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("CONFIDENTIAL BOARD REPORT 2026", "utf8"),
    });
    await alicePage.click('button[type="submit"]');
    await alicePage.waitForURL(/\/uploads/);
    await expect(alicePage.getByText("q4-board-secret.txt")).toBeVisible();

    // Capture Alice's document ID from the View link
    const viewHref = await alicePage.locator("table").getByRole("link", { name: "View", exact: true }).first().getAttribute("href");
    expect(viewHref).toMatch(/\/documents\/[0-9a-f-]+/);
    const docId = viewHref!.split("/documents/")[1];

    // 3. G1: Charlie tries to open Alice's document URL & API directly -> 404
    await charliePage.goto(`/documents/${docId}`);
    await expect(charliePage.getByText("HTTP 404")).toBeVisible();
    const charlieApiRes = await charlieCtx.request.get(`/api/documents/${docId}/view`);
    expect(charlieApiRes.status()).toBe(404);

    // 4. G3: Alice shares with Bob as VIEW-only via UI
    await alicePage.goto(`/share?documentId=${docId}`);
    await alicePage.fill("#recipient-email", bobEmail);
    await alicePage.selectOption("#share-permission", "VIEW");
    await alicePage.getByRole("button", { name: "Grant Access" }).click();
    await expect(alicePage.getByText(`Granted VIEW access to ${bobEmail}`)).toBeVisible();

    // Bob sees document in Shared With Me (View visible, Download button hidden)
    await bobPage.goto("/shared");
    await expect(bobPage.getByText("q4-board-secret.txt")).toBeVisible();
    await expect(bobPage.getByRole("link", { name: "Download" })).toHaveCount(0);

    // Bob opens viewer (triggers VIEW audit) and tries direct /download endpoint -> 403
    await bobPage.goto(`/documents/${docId}`);
    await expect(bobPage.getByText("View-Only Access Enforced")).toBeVisible();
    const bobDownloadRes = await bobCtx.request.get(`/api/documents/${docId}/download`);
    expect(bobDownloadRes.status()).toBe(403);

    // 5. G2: Alice revokes Bob immediately via Manage Access UI
    await alicePage.goto(`/manage-access?documentId=${docId}`);
    await alicePage.getByRole("button", { name: "Revoke Access" }).click();
    await alicePage.getByRole("button", { name: "Confirm Revoke" }).click();
    await expect(alicePage.getByText(`Immediately revoked access for ${bobEmail}`)).toBeVisible();

    // Bob refreshes and tries previously working URL & endpoints -> denied immediately
    await bobPage.reload();
    await expect(bobPage.getByText("HTTP 404")).toBeVisible();
    expect((await bobCtx.request.get(`/api/documents/${docId}/view`)).status()).toBe(404);
    expect((await bobCtx.request.get(`/api/documents/${docId}/download`)).status()).toBe(404);

    // 6. G5: Alice inspects Audit History and runs Verify Integrity
    await alicePage.goto(`/audit?documentId=${docId}`);
    const auditTable = alicePage.locator("table");
    await expect(auditTable.getByText("UPLOAD", { exact: true })).toBeVisible();
    await expect(auditTable.getByText("SHARE", { exact: true })).toBeVisible();
    await expect(auditTable.getByText("VIEW", { exact: true })).toBeVisible();
    await expect(auditTable.getByText("REVOKE", { exact: true })).toBeVisible();
    await alicePage.getByRole("button", { name: "Verify Integrity" }).click();
    await expect(alicePage.getByText("Audit Chain Verified Intact")).toBeVisible();

    // 7. Non-admin Alice visiting /admin -> redirected to /403
    await alicePage.goto("/admin");
    await alicePage.waitForURL(/\/403/);
    await expect(alicePage.getByText("HTTP 403")).toBeVisible();

    // 8. Responsive mobile viewport check
    await alicePage.setViewportSize({ width: 390, height: 844 });
    await alicePage.goto("/dashboard");
    await expect(alicePage.getByRole("button", { name: "Open navigation" })).toBeVisible();

    await aliceCtx.close();
    await bobCtx.close();
    await charlieCtx.close();
  });
});
