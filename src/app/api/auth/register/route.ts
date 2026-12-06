import { NextResponse } from "next/server";
import { buildRequestMetadata, enforceCsrfOrThrow, handleApiError } from "@/lib/api-helpers";
import { registerUser } from "@/lib/auth-service";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { SecurityError } from "@/lib/security";
import { registerSchema } from "@/lib/validation";

export async function POST(request: Request) {
  try {
    enforceCsrfOrThrow(request);

    if (process.env.NODE_ENV !== "test") {
      const ip = getClientIp(request);
      const rl = checkRateLimit(`register:${ip}`, 15, 60_000);
      if (!rl.allowed) {
        throw new SecurityError(429, "RATE_LIMITED", "Too many registration attempts. Please try again shortly.");
      }
    }

    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== "object") {
      throw new SecurityError(400, "INVALID_JSON", "Invalid JSON payload");
    }

    // Never accept role or privilege flags from client payload
    const parsed = registerSchema.safeParse({
      fullName: (rawBody as Record<string, unknown>).fullName,
      email: (rawBody as Record<string, unknown>).email,
      password: (rawBody as Record<string, unknown>).password,
      confirmPassword: (rawBody as Record<string, unknown>).confirmPassword,
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message || "Invalid registration data",
          code: "VALIDATION_ERROR",
          issues: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const user = await registerUser({
      fullName: parsed.data.fullName,
      email: parsed.data.email,
      password: parsed.data.password,
    });

    return NextResponse.json(
      { user, metadata: buildRequestMetadata(request) ? undefined : undefined },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
