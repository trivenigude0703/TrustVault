import crypto from "crypto";

export interface AppConfig {
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
  supabaseServiceRoleKey: string | null;
  auditHmacSecret: string;
  appUrl: string;
  maxUploadBytes: number;
  storageBucket: string;
  useLocalPg: boolean;
}

const DEFAULT_MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

// Ephemeral fallback ONLY for isolated local tests when AUDIT_HMAC_SECRET isn't provided
let ephemeralTestSecret: string | null = null;

export function isLocalPgMode(): boolean {
  if (process.env.VERCEL_ENV === "production") {
    return false;
  }
  return process.env.TRUSTVAULT_ALLOW_LOCAL_PG === "true";
}

export function getAppConfig(): AppConfig {
  const localPg = isLocalPgMode();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || null;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || null;
  const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || null;

  if (!localPg) {
    if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceRoleKey) {
      throw new Error(
        "Missing required Supabase configuration (NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY). Set TRUSTVAULT_ALLOW_LOCAL_PG=true only for isolated local testing."
      );
    }
  }

  let auditHmacSecret = process.env.AUDIT_HMAC_SECRET?.trim() || "";
  if (!auditHmacSecret) {
    if (localPg) {
      if (!ephemeralTestSecret) {
        // Persist across Next.js hot reloads / server processes in local dev/test if needed via env or fixed test default
        ephemeralTestSecret =
          process.env.NODE_ENV === "test"
            ? "trustvault-test-only-hmac-secret-do-not-use-in-prod-32bytes"
            : crypto.randomBytes(32).toString("hex");
      }
      auditHmacSecret = ephemeralTestSecret;
    } else {
      throw new Error("Missing required AUDIT_HMAC_SECRET environment variable.");
    }
  }

  if (auditHmacSecret.length < 16) {
    throw new Error("AUDIT_HMAC_SECRET must be at least 16 characters long.");
  }

  const parsedMax = Number(process.env.MAX_UPLOAD_SIZE_BYTES || DEFAULT_MAX_UPLOAD_BYTES);
  const maxUploadBytes =
    Number.isFinite(parsedMax) && parsedMax > 0 ? parsedMax : DEFAULT_MAX_UPLOAD_BYTES;

  return {
    supabaseUrl,
    supabaseAnonKey,
    supabaseServiceRoleKey,
    auditHmacSecret,
    appUrl: process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000",
    maxUploadBytes,
    storageBucket: process.env.SUPABASE_STORAGE_BUCKET?.trim() || "documents",
    useLocalPg: localPg,
  };
}
