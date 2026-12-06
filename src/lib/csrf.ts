import { NextRequest } from "next/server";

/**
 * Verifies CSRF protection on state-changing requests:
 * 1. If Origin header is present, it must match the request Host / configured app origin.
 * 2. If Fetch Metadata Sec-Fetch-Site is present, reject cross-site requests.
 * 3. For browser form/XHR safety, cookies are SameSite=Lax/Strict and non-JSON/multipart
 *    cross-origin submissions without matching Origin are blocked.
 */
export function verifyCsrf(request: NextRequest | Request): { ok: boolean; reason?: string } {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return { ok: true };
  }

  const secFetchSite = request.headers.get("sec-fetch-site");
  if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "same-site" && secFetchSite !== "none") {
    return { ok: false, reason: "Cross-site request blocked (Sec-Fetch-Site)" };
  }

  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || request.headers.get("host");
  if (origin && host) {
    try {
      const originUrl = new URL(origin);
      if (originUrl.host !== host) {
        return { ok: false, reason: "Cross-origin state-changing request blocked" };
      }
    } catch {
      return { ok: false, reason: "Invalid Origin header" };
    }
  }

  const referer = request.headers.get("referer");
  if (!origin && referer && host) {
    try {
      const refUrl = new URL(referer);
      if (refUrl.host !== host) {
        return { ok: false, reason: "Cross-origin Referer blocked" };
      }
    } catch {
      return { ok: false, reason: "Invalid Referer header" };
    }
  }

  return { ok: true };
}
