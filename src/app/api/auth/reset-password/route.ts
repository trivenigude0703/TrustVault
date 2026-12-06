import { NextResponse } from "next/server";
import { enforceCsrfOrThrow, handleApiError } from "@/lib/api-helpers";
import { resetPasswordWithTokenOrSession } from "@/lib/auth-service";
import { requireAuthenticatedUser, SecurityError } from "@/lib/security";
import { resetPasswordSchema } from "@/lib/validation";

export async function POST(request: Request) {
  try {
    enforceCsrfOrThrow(request);
    const body = await request.json().catch(() => null);
    const parsed = resetPasswordSchema.safeParse(body);
    if (!parsed.success) {
      throw new SecurityError(
        400,
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message || "Invalid password reset input"
      );
    }

    let currentUserId: string | undefined;
    if (!parsed.data.token) {
      const user = await requireAuthenticatedUser(request);
      currentUserId = user.id;
    }

    await resetPasswordWithTokenOrSession({
      token: parsed.data.token,
      password: parsed.data.password,
      currentUserId,
    });

    return NextResponse.json({ message: "Password updated successfully" }, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}
