import { NextResponse } from "next/server";
import { buildRequestMetadata, enforceCsrfOrThrow, handleApiError } from "@/lib/api-helpers";
import { loginUser } from "@/lib/auth-service";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { LOCAL_SESSION_COOKIE, SecurityError } from "@/lib/security";
import { loginSchema } from "@/lib/validation";

export async function POST(request: Request) {
  try {
    enforceCsrfOrThrow(request);

    if (process.env.NODE_ENV !== "test") {
      const ip = getClientIp(request);
      const rl = checkRateLimit(`login:${ip}`, 20, 60_000);
      if (!rl.allowed) {
        throw new SecurityError(429, "RATE_LIMITED", "Too many login attempts. Please wait before retrying.");
      }
    }

    const body = await request.json().catch(() => null);
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      throw new SecurityError(
        400,
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message || "Invalid login credentials format"
      );
    }

    const result = await loginUser({
      email: parsed.data.email,
      password: parsed.data.password,
      metadata: buildRequestMetadata(request),
    });

    const response = NextResponse.json({ user: result.user }, { status: 200 });

    if (result.sessionToken && result.expiresAt) {
      const isHttps =
        request.headers.get("x-forwarded-proto") === "https" ||
        request.url.startsWith("https://");
      response.cookies.set(LOCAL_SESSION_COOKIE, result.sessionToken, {
        httpOnly: true,
        sameSite: "lax",
        secure: isHttps,
        path: "/",
        expires: result.expiresAt,
      });
    }

    return response;
  } catch (err) {
    return handleApiError(err);
  }
}
