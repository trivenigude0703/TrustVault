import { NextResponse } from "next/server";
import { buildRequestMetadata, enforceCsrfOrThrow, handleApiError } from "@/lib/api-helpers";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  authorizeDocumentShare,
  listSharesForDocument,
  requireAuthenticatedUser,
  SecurityError,
} from "@/lib/security";
import { shareRequestSchema } from "@/lib/validation";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuthenticatedUser(request);
    const { id } = await context.params;
    const shares = await listSharesForDocument(user, id);
    return NextResponse.json({ shares }, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    enforceCsrfOrThrow(request);
    const user = await requireAuthenticatedUser(request);
    const { id } = await context.params;

    if (process.env.NODE_ENV !== "test") {
      const rl = checkRateLimit(`share:${user.id}:${getClientIp(request)}`, 40, 60_000);
      if (!rl.allowed) {
        throw new SecurityError(429, "RATE_LIMITED", "Too many share requests");
      }
    }

    const body = await request.json().catch(() => null);
    const parsed = shareRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new SecurityError(
        400,
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message || "Invalid share request payload"
      );
    }

    const share = await authorizeDocumentShare(
      user,
      id,
      parsed.data.email,
      parsed.data.permission,
      buildRequestMetadata(request)
    );

    return NextResponse.json({ share }, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}
