import { NextResponse } from "next/server";
import { enforceCsrfOrThrow, handleApiError } from "@/lib/api-helpers";
import { logoutUser } from "@/lib/auth-service";
import { LOCAL_SESSION_COOKIE } from "@/lib/security";

export async function POST(request: Request) {
  try {
    enforceCsrfOrThrow(request);
    await logoutUser(request);

    const response = NextResponse.json({ ok: true }, { status: 200 });
    response.cookies.set(LOCAL_SESSION_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
    return response;
  } catch (err) {
    return handleApiError(err);
  }
}
