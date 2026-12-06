import { NextResponse } from "next/server";
import { buildRequestMetadata, enforceCsrfOrThrow, handleApiError } from "@/lib/api-helpers";
import { authorizeDocumentRevoke, requireAuthenticatedUser } from "@/lib/security";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string; userId: string }> }
) {
  try {
    enforceCsrfOrThrow(request);
    const user = await requireAuthenticatedUser(request);
    const { id, userId } = await context.params;
    const share = await authorizeDocumentRevoke(user, id, userId, buildRequestMetadata(request));
    return NextResponse.json({ ok: true, share }, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}
