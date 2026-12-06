import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-helpers";
import { lookupUserByExactEmail } from "@/lib/auth-service";
import { requireAuthenticatedUser, SecurityError } from "@/lib/security";

export async function GET(request: Request) {
  try {
    const user = await requireAuthenticatedUser(request);
    const { searchParams } = new URL(request.url);
    const email = searchParams.get("email")?.trim();

    if (!email) {
      throw new SecurityError(400, "MISSING_EMAIL", "Query parameter 'email' is required");
    }

    const found = await lookupUserByExactEmail(user, email);
    return NextResponse.json({ user: found }, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}
