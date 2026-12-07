import crypto from "crypto";
import { cookies } from "next/headers";
import { getAppConfig } from "@/lib/env";
import {
  getLocalPg,
  hashPasswordScrypt,
  hashPasswordScryptAsync,
  hashSessionToken,
  verifyPasswordScryptAsync,
} from "@/lib/local-pg";
import {
  LOCAL_SESSION_COOKIE,
  recordAuditEvent,
  SecurityError,
} from "@/lib/security";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";
import type { AuthenticatedUser, SafeDocumentView } from "@/lib/types";

const SESSION_DURATION_MS = 8 * 60 * 60 * 1000; // 8 hours
const DUMMY_SALT = "00112233445566778899aabbccddeeff";
const DUMMY_HASH = hashPasswordScrypt("dummy-password-for-constant-time", DUMMY_SALT).hash;

export async function registerUser(input: {
  fullName: string;
  email: string;
  password: string;
}): Promise<AuthenticatedUser> {
  const config = getAppConfig();
  const email = input.email.trim().toLowerCase();
  const fullName = input.fullName.trim();

  if (config.useLocalPg) {
    const db = await getLocalPg();
    const existing = await db.query(
      `SELECT id FROM public.profiles WHERE lower(email) = $1 LIMIT 1`,
      [email]
    );
    if (existing.rows.length > 0) {
      throw new SecurityError(409, "EMAIL_EXISTS", "An account with this email already exists");
    }

    const id = crypto.randomUUID();
    const { hash, salt } = await hashPasswordScryptAsync(input.password);

    await db.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO public.profiles (id, full_name, email, role) VALUES ($1, $2, $3, 'USER')`,
        [id, fullName, email]
      );
      await tx.query(
        `INSERT INTO public.local_auth_credentials (user_id, password_hash, password_salt) VALUES ($1, $2, $3)`,
        [id, hash, salt]
      );
    });

    return {
      id,
      email,
      fullName,
      role: "USER",
      createdAt: new Date().toISOString(),
    };
  }

  const admin = createSupabaseAdminClient();
  // Create user via Supabase Admin or public signUp; role is ALWAYS forced to 'USER' by trigger + profile insert
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: input.password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });

  if (error || !data.user) {
    const msg = error?.message || "Registration failed";
    if (msg.toLowerCase().includes("already") || msg.toLowerCase().includes("registered")) {
      throw new SecurityError(409, "EMAIL_EXISTS", "An account with this email already exists");
    }
    throw new SecurityError(400, "REGISTRATION_FAILED", msg);
  }

  // Ensure profile exists with role='USER'
  const { data: profile, error: profErr } = await admin
    .from("profiles")
    .upsert(
      {
        id: data.user.id,
        full_name: fullName,
        email,
        role: "USER",
      },
      { onConflict: "id" }
    )
    .select("id, full_name, email, role, created_at")
    .single();

  if (profErr || !profile) {
    throw new SecurityError(500, "PROFILE_CREATE_FAILED", profErr?.message || "Failed to create profile");
  }

  return {
    id: String(profile.id),
    email: String(profile.email),
    fullName: String(profile.full_name),
    role: "USER",
    createdAt: new Date(String(profile.created_at)).toISOString(),
  };
}

export async function loginUser(input: {
  email: string;
  password: string;
  metadata?: Record<string, unknown>;
}): Promise<{ user: AuthenticatedUser; sessionToken?: string; expiresAt?: Date }> {
  const config = getAppConfig();
  const email = input.email.trim().toLowerCase();

  if (config.useLocalPg) {
    const db = await getLocalPg();
    const res = await db.query<Record<string, unknown>>(
      `SELECT p.id, p.full_name, p.email, p.role, p.created_at, c.password_hash, c.password_salt
       FROM public.profiles p
       JOIN public.local_auth_credentials c ON c.user_id = p.id
       WHERE lower(p.email) = $1
       LIMIT 1`,
      [email]
    );

    if (res.rows.length === 0) {
      // Constant-time mitigation against email enumeration timing oracle
      await verifyPasswordScryptAsync(input.password, DUMMY_HASH, DUMMY_SALT);
      throw new SecurityError(401, "INVALID_CREDENTIALS", "Invalid email or password");
    }

    const row = res.rows[0];
    const ok = await verifyPasswordScryptAsync(
      input.password,
      String(row.password_hash),
      String(row.password_salt)
    );
    if (!ok) {
      throw new SecurityError(401, "INVALID_CREDENTIALS", "Invalid email or password");
    }

    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = hashSessionToken(rawToken);
    const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

    await db.query(
      `INSERT INTO public.local_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3::timestamptz)`,
      [tokenHash, row.id, expiresAt.toISOString()]
    );

    const user: AuthenticatedUser = {
      id: String(row.id),
      email: String(row.email),
      fullName: String(row.full_name),
      role: row.role === "ADMIN" ? "ADMIN" : "USER",
      createdAt: new Date(String(row.created_at)).toISOString(),
    };

    // Record exactly one LOGIN audit event per successful login
    await recordAuditEvent({
      actorId: user.id,
      action: "LOGIN",
      documentId: null,
      targetUserId: null,
      metadata: { ...(input.metadata ?? {}), method: "password" },
    });

    return { user, sessionToken: rawToken, expiresAt };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password: input.password,
  });

  if (error || !data.user) {
    throw new SecurityError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  }

  const admin = createSupabaseAdminClient();
  const { data: profile, error: profErr } = await admin
    .from("profiles")
    .select("id, full_name, email, role, created_at")
    .eq("id", data.user.id)
    .single();

  if (profErr || !profile) {
    throw new SecurityError(401, "PROFILE_NOT_FOUND", "User profile unavailable");
  }

  const user: AuthenticatedUser = {
    id: String(profile.id),
    email: String(profile.email),
    fullName: String(profile.full_name),
    role: profile.role === "ADMIN" ? "ADMIN" : "USER",
    createdAt: new Date(String(profile.created_at)).toISOString(),
  };

  await recordAuditEvent({
    actorId: user.id,
    action: "LOGIN",
    documentId: null,
    targetUserId: null,
    metadata: { ...(input.metadata ?? {}), method: "password" },
  });

  return { user };
}

export async function logoutUser(request?: Request): Promise<void> {
  const config = getAppConfig();
  if (config.useLocalPg) {
    let rawToken: string | undefined;
    if (request) {
      const cookieHeader = request.headers.get("cookie") ?? "";
      for (const part of cookieHeader.split(";")) {
        const idx = part.indexOf("=");
        if (idx !== -1 && part.slice(0, idx).trim() === LOCAL_SESSION_COOKIE) {
          rawToken = decodeURIComponent(part.slice(idx + 1).trim());
        }
      }
    }
    if (!rawToken) {
      try {
        const store = await cookies();
        rawToken = store.get(LOCAL_SESSION_COOKIE)?.value;
      } catch {
        rawToken = undefined;
      }
    }
    if (rawToken) {
      const db = await getLocalPg();
      await db.query(`DELETE FROM public.local_sessions WHERE token_hash = $1`, [
        hashSessionToken(rawToken),
      ]);
    }
    return;
  }

  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
}

export async function requestPasswordReset(email: string): Promise<{ devResetToken?: string }> {
  const config = getAppConfig();
  const normalized = email.trim().toLowerCase();

  if (config.useLocalPg) {
    const db = await getLocalPg();
    const res = await db.query<{ id: string }>(
      `SELECT id FROM public.profiles WHERE lower(email) = $1 LIMIT 1`,
      [normalized]
    );
    if (res.rows.length === 0) {
      // Do not leak email existence
      return {};
    }
    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = hashSessionToken(rawToken);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    await db.query(
      `INSERT INTO public.local_password_resets (token_hash, user_id, expires_at) VALUES ($1, $2, $3::timestamptz)`,
      [tokenHash, res.rows[0].id, expiresAt.toISOString()]
    );
    return process.env.NODE_ENV === "test" ? { devResetToken: rawToken } : {};
  }

  const supabase = await createSupabaseServerClient();
  await supabase.auth.resetPasswordForEmail(normalized, {
    redirectTo: `${config.appUrl}/reset-password`,
  });
  return {};
}

export async function resetPasswordWithTokenOrSession(input: {
  token?: string;
  password: string;
  currentUserId?: string;
}): Promise<void> {
  const config = getAppConfig();

  if (config.useLocalPg) {
    const db = await getLocalPg();
    let userId = input.currentUserId;

    if (input.token) {
      const tokenHash = hashSessionToken(input.token);
      const res = await db.query<{ user_id: string }>(
        `SELECT user_id FROM public.local_password_resets
         WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
         LIMIT 1`,
        [tokenHash]
      );
      if (res.rows.length === 0) {
        throw new SecurityError(400, "INVALID_RESET_TOKEN", "Password reset token is invalid or expired");
      }
      userId = res.rows[0].user_id;
      await db.query(
        `UPDATE public.local_password_resets SET used_at = now() WHERE token_hash = $1`,
        [tokenHash]
      );
    }

    if (!userId) {
      throw new SecurityError(401, "UNAUTHENTICATED", "Valid reset token or authenticated session required");
    }

    const { hash, salt } = await hashPasswordScryptAsync(input.password);
    await db.transaction(async (tx) => {
      await tx.query(
        `UPDATE public.local_auth_credentials SET password_hash = $1, password_salt = $2, updated_at = now() WHERE user_id = $3`,
        [hash, salt, userId]
      );
      // Invalidate active sessions upon password change
      await tx.query(`DELETE FROM public.local_sessions WHERE user_id = $1`, [userId]);
    });
    return;
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.updateUser({ password: input.password });
  if (error) {
    throw new SecurityError(400, "PASSWORD_RESET_FAILED", error.message);
  }
}

export async function updateOwnProfileName(
  user: AuthenticatedUser,
  fullName: string
): Promise<AuthenticatedUser> {
  const config = getAppConfig();
  const cleaned = fullName.trim();

  if (config.useLocalPg) {
    const db = await getLocalPg();
    const res = await db.query<Record<string, unknown>>(
      `UPDATE public.profiles SET full_name = $1 WHERE id = $2 RETURNING id, full_name, email, role, created_at`,
      [cleaned, user.id]
    );
    const r = res.rows[0];
    return {
      id: String(r.id),
      email: String(r.email),
      fullName: String(r.full_name),
      role: r.role === "ADMIN" ? "ADMIN" : "USER",
      createdAt: new Date(String(r.created_at)).toISOString(),
    };
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("profiles")
    .update({ full_name: cleaned })
    .eq("id", user.id)
    .select("id, full_name, email, role, created_at")
    .single();

  if (error || !data) {
    throw new SecurityError(500, "PROFILE_UPDATE_FAILED", error?.message || "Failed to update profile");
  }

  return {
    id: String(data.id),
    email: String(data.email),
    fullName: String(data.full_name),
    role: data.role === "ADMIN" ? "ADMIN" : "USER",
    createdAt: new Date(String(data.created_at)).toISOString(),
  };
}

export async function lookupUserByExactEmail(
  requester: AuthenticatedUser,
  email: string
): Promise<{ id: string; fullName: string; email: string } | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized || normalized === requester.email.toLowerCase()) {
    return null;
  }
  const config = getAppConfig();

  if (config.useLocalPg) {
    const db = await getLocalPg();
    const res = await db.query<{ id: string; full_name: string; email: string }>(
      `SELECT id, full_name, email FROM public.profiles WHERE lower(email) = $1 LIMIT 1`,
      [normalized]
    );
    if (res.rows.length === 0) return null;
    return {
      id: res.rows[0].id,
      fullName: res.rows[0].full_name,
      email: res.rows[0].email,
    };
  }

  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from("profiles")
    .select("id, full_name, email")
    .ilike("email", normalized)
    .maybeSingle();

  if (!data) return null;
  return {
    id: String(data.id),
    fullName: String(data.full_name),
    email: String(data.email),
  };
}

/**
 * Trusted server-side admin promotion (never callable by normal users).
 */
export async function promoteUserRoleServerSide(
  userId: string,
  role: "USER" | "ADMIN"
): Promise<void> {
  const config = getAppConfig();
  if (config.useLocalPg) {
    const db = await getLocalPg();
    await db.query(`UPDATE public.profiles SET role = $1 WHERE id = $2`, [role, userId]);
    return;
  }
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("profiles").update({ role }).eq("id", userId);
  if (error) {
    throw new SecurityError(500, "ROLE_UPDATE_FAILED", error.message);
  }
}

export async function getAdminPlatformOverview(): Promise<{
  users: AuthenticatedUser[];
  documents: SafeDocumentView[];
  stats: {
    totalUsers: number;
    totalDocuments: number;
    activeShares: number;
    totalAuditEvents: number;
  };
}> {
  const config = getAppConfig();

  if (config.useLocalPg) {
    const db = await getLocalPg();
    const [usersRes, docsRes, sharesRes, auditRes] = await Promise.all([
      db.query<Record<string, unknown>>(
        `SELECT id, full_name, email, role, created_at FROM public.profiles ORDER BY created_at DESC`
      ),
      db.query<Record<string, unknown>>(
        `SELECT d.id, d.owner_id, d.original_filename, d.mime_type, d.file_size, d.sha256_checksum, d.created_at, d.updated_at,
                p.full_name AS owner_name, p.email AS owner_email,
                (SELECT count(*)::int FROM public.document_shares s WHERE s.document_id = d.id AND s.status = 'ACTIVE') AS active_share_count
         FROM public.documents d
         JOIN public.profiles p ON p.id = d.owner_id
         WHERE d.deleted_at IS NULL
         ORDER BY d.created_at DESC`
      ),
      db.query<{ cnt: string }>(`SELECT count(*)::text AS cnt FROM public.document_shares WHERE status = 'ACTIVE'`),
      db.query<{ cnt: string }>(`SELECT count(*)::text AS cnt FROM public.audit_logs`),
    ]);

    return {
      users: usersRes.rows.map((r) => ({
        id: String(r.id),
        email: String(r.email),
        fullName: String(r.full_name),
        role: r.role === "ADMIN" ? "ADMIN" : "USER",
        createdAt: new Date(String(r.created_at)).toISOString(),
      })),
      documents: docsRes.rows.map((r) => ({
        id: String(r.id),
        ownerId: String(r.owner_id),
        ownerName: String(r.owner_name),
        ownerEmail: String(r.owner_email),
        originalFilename: String(r.original_filename),
        mimeType: String(r.mime_type),
        fileSize: Number(r.file_size),
        sha256Checksum: String(r.sha256_checksum),
        createdAt: new Date(String(r.created_at)).toISOString(),
        updatedAt: new Date(String(r.updated_at)).toISOString(),
        accessLevel: "OWNER",
        activeShareCount: Number(r.active_share_count ?? 0),
      })),
      stats: {
        totalUsers: usersRes.rows.length,
        totalDocuments: docsRes.rows.length,
        activeShares: Number(sharesRes.rows[0]?.cnt ?? 0),
        totalAuditEvents: Number(auditRes.rows[0]?.cnt ?? 0),
      },
    };
  }

  const admin = createSupabaseAdminClient();
  const [usersRes, docsRes, sharesCountRes, auditCountRes] = await Promise.all([
    admin.from("profiles").select("id, full_name, email, role, created_at").order("created_at", { ascending: false }),
    admin
      .from("documents")
      .select("id, owner_id, original_filename, mime_type, file_size, sha256_checksum, created_at, updated_at, owner:profiles!documents_owner_id_fkey(full_name, email)")
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    admin.from("document_shares").select("id", { count: "exact", head: true }).eq("status", "ACTIVE"),
    admin.from("audit_logs").select("id", { count: "exact", head: true }),
  ]);

  const users = (usersRes.data ?? []).map((r) => ({
    id: String(r.id),
    email: String(r.email),
    fullName: String(r.full_name),
    role: (r.role === "ADMIN" ? "ADMIN" : "USER") as "USER" | "ADMIN",
    createdAt: new Date(String(r.created_at)).toISOString(),
  }));

  const documents: SafeDocumentView[] = (docsRes.data ?? []).map((r) => {
    const ownerObj = (r as unknown as { owner?: { full_name?: string; email?: string } }).owner;
    return {
      id: String(r.id),
      ownerId: String(r.owner_id),
      ownerName: ownerObj?.full_name,
      ownerEmail: ownerObj?.email,
      originalFilename: String(r.original_filename),
      mimeType: String(r.mime_type),
      fileSize: Number(r.file_size),
      sha256Checksum: String(r.sha256_checksum),
      createdAt: new Date(String(r.created_at)).toISOString(),
      updatedAt: new Date(String(r.updated_at)).toISOString(),
      accessLevel: "OWNER",
    };
  });

  return {
    users,
    documents,
    stats: {
      totalUsers: users.length,
      totalDocuments: documents.length,
      activeShares: sharesCountRes.count ?? 0,
      totalAuditEvents: auditCountRes.count ?? 0,
    },
  };
}
