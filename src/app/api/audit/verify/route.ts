import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-helpers";
import { requireAuthenticatedUser, verifyAuditIntegrity } from "@/lib/security";

export async function GET(request: Request) {
  try {
    await requireAuthenticatedUser(request);
    const integrity = await verifyAuditIntegrity();
    return NextResponse.json({ integrity }, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}
