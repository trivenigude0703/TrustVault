import { NextResponse } from "next/server";
import { enforceCsrfOrThrow, handleApiError } from "@/lib/api-helpers";
import { requestPasswordReset } from "@/lib/auth-service";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { SecurityError } from "@/lib/security";
import { forgotPasswordSchema } from "@/lib/validation";

export async function POST(request: Request) {
  try {
    enforceCsrfOrThrow(request);
    if (process.env.NODE_ENV !== "test") {
      const ip = getClientIp(request);
      const rl = checkRateLimit(`forgot:${ip}`, 10, 60_000);
      if (!rl.allowed) {
        throw new SecurityError(429, "RATE_LIMITED", "Too many reset requests. Please try again later.");
      }
    }

    const body = await request.json().catch(() => null);
    const parsed = forgotPasswordSchema.safeParse(body);
    if (!parsed.success) {
      throw new SecurityError(400, "VALIDATION_ERROR", "Valid email address is required");
    }

    const result = await requestPasswordReset(parsed.data.email);
    return NextResponse.json(
      {
        message: "If an account exists for that email, password reset instructions have been issued.",
        ...(result.devResetToken ? { devResetToken: result.devResetToken } : {}),
      },
      { status: 200 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
