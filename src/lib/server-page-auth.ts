import { redirect } from "next/navigation";
import { requireAuthenticatedUser, SecurityError } from "@/lib/security";
import type { AuthenticatedUser } from "@/lib/types";

export async function getServerPageUser(): Promise<AuthenticatedUser> {
  try {
    return await requireAuthenticatedUser();
  } catch {
    redirect("/login");
  }
}

export async function getServerPageAdmin(): Promise<AuthenticatedUser> {
  let user: AuthenticatedUser;
  try {
    user = await requireAuthenticatedUser();
  } catch {
    redirect("/login");
  }
  if (user.role !== "ADMIN") {
    redirect("/403");
  }
  return user;
}

export function isSecurityRedirectError(err: unknown): err is SecurityError {
  return err instanceof SecurityError;
}
