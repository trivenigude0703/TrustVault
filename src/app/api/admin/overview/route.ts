import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-helpers";
import { getAdminPlatformOverview } from "@/lib/auth-service";
import { requireAdmin } from "@/lib/security";

export async function GET(request: Request) {
  try {
    await requireAdmin(request);
    const overview = await getAdminPlatformOverview();
    return NextResponse.json(overview, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}
