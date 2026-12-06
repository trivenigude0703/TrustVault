import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-helpers";
import {
  listAuditLogsForUser,
  requireAdmin,
  requireAuthenticatedUser,
} from "@/lib/security";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const requestedScope = searchParams.get("scope") === "admin" ? "admin" : "owner";
    const actor =
      requestedScope === "admin"
        ? await requireAdmin(request)
        : await requireAuthenticatedUser(request);

    const result = await listAuditLogsForUser({
      actor,
      scope: requestedScope,
      action: searchParams.get("action") || undefined,
      documentId: searchParams.get("documentId") || undefined,
      userId: searchParams.get("userId") || undefined,
      from: searchParams.get("from") || undefined,
      to: searchParams.get("to") || undefined,
      search: searchParams.get("search") || undefined,
      page: Number(searchParams.get("page") || 1),
      pageSize: Number(searchParams.get("pageSize") || 25),
    });

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}

async function rejectMutation() {
  return NextResponse.json(
    {
      error: "Audit logs are strictly append-only and immutable. Client modification or deletion is forbidden.",
      code: "AUDIT_IMMUTABLE",
    },
    { status: 403 }
  );
}

export const POST = rejectMutation;
export const PUT = rejectMutation;
export const PATCH = rejectMutation;
export const DELETE = rejectMutation;
