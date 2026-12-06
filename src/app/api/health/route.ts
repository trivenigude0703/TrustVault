import { NextResponse } from "next/server";
import { isLocalPgMode } from "@/lib/env";

export async function GET() {
  return NextResponse.json(
    {
      status: "ok",
      service: "TrustVault",
      mode: isLocalPgMode() ? "local-pg" : "supabase",
      timestamp: new Date().toISOString(),
    },
    { status: 200 }
  );
}
