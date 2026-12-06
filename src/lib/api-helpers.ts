import { NextResponse } from "next/server";
import { verifyCsrf } from "@/lib/csrf";
import { SecurityError } from "@/lib/security";

export function handleApiError(error: unknown): NextResponse {
  if (error instanceof SecurityError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status }
    );
  }
  console.error("[TrustVault API Error]", error);
  return NextResponse.json(
    { error: "An internal server error occurred", code: "INTERNAL_ERROR" },
    { status: 500 }
  );
}

export function enforceCsrfOrThrow(request: Request): void {
  const result = verifyCsrf(request);
  if (!result.ok) {
    throw new SecurityError(403, "CSRF_BLOCKED", result.reason || "CSRF validation failed");
  }
}

export function buildRequestMetadata(request: Request): Record<string, unknown> {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "unknown";
  const userAgent = (request.headers.get("user-agent") || "unknown").slice(0, 200);
  return { ip, userAgent };
}
