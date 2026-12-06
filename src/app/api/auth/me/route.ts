import { NextResponse } from "next/server";
import { enforceCsrfOrThrow, handleApiError } from "@/lib/api-helpers";
import { updateOwnProfileName } from "@/lib/auth-service";
import { requireAuthenticatedUser, SecurityError } from "@/lib/security";
import { updateProfileSchema } from "@/lib/validation";

export async function GET(request: Request) {
  try {
    const user = await requireAuthenticatedUser(request);
    return NextResponse.json({ user }, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    enforceCsrfOrThrow(request);
    const user = await requireAuthenticatedUser(request);
    const body = await request.json().catch(() => null);

    // updateProfileSchema is .strict(), rejecting any attempt to supply `role` or `id`
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      throw new SecurityError(
        400,
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message || "Invalid profile update payload"
      );
    }

    const updated = await updateOwnProfileName(user, parsed.data.fullName);
    return NextResponse.json({ user: updated }, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}
