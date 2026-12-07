import { NextResponse } from "next/server";
import { isLocalPgMode } from "@/lib/env";
import { getLocalPg } from "@/lib/local-pg";

export async function GET() {
  const localMode = isLocalPgMode();
  if (localMode) {
    // Pre-warm embedded PostgreSQL during healthchecks so first auth requests are instant
    await getLocalPg();
  }

  return NextResponse.json(
    {
      status: "ok",
      service: "TrustVault",
      mode: localMode ? "local-pg" : "supabase",
      timestamp: new Date().toISOString(),
    },
    { status: 200 }
  );
}
