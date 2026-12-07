import crypto from "crypto";
import { cookies } from "next/headers";
import {
  computeAuditEntryHash,
  GENESIS_PREVIOUS_HASH,
  verifyAuditChain,
} from "@/lib/audit-hash";
import { getAppConfig } from "@/lib/env";
import {
  getLocalPg,
  hashSessionToken,
  localStorageDelete,
  localStorageGet,
  localStoragePut,
  withSerializedAuditLock,
} from "@/lib/local-pg";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";
import type {
  AccessLevel,
  AuditAction,
  AuditIntegrityResult,
  AuditLogEntry,
  AuthenticatedUser,
  DocumentRecord,
  DocumentShareRecord,
  SafeDocumentView,
  SharePermission,
} from "@/lib/types";
import { isValidUuid } from "@/lib/validation";

export const LOCAL_SESSION_COOKIE = "tv_session";

export class SecurityError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function toIsoString(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  return new Date(String(val)).toISOString();
}

function mapProfileRow(row: Record<string, unknown>): AuthenticatedUser {
  return {
    id: String(row.id),
    email: String(row.email),
    fullName: String(row.full_name),
    role: row.role === "ADMIN" ? "ADMIN" : "USER",
    createdAt: toIsoString(row.created_at),
  };
}

function mapDocumentRow(row: Record<string, unknown>): DocumentRecord {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    originalFilename: String(row.original_filename),
    storagePath: String(row.storage_path),
    mimeType: String(row.mime_type),
    fileSize: Number(row.file_size),
    sha256Checksum: String(row.sha256_checksum),
    deletedAt: row.deleted_at ? toIsoString(row.deleted_at) : null,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

function mapAuditRow(row: Record<string, unknown>): AuditLogEntry {
  return {
    id: String(row.id),
    seq: Number(row.seq),
    actorId: row.actor_id ? String(row.actor_id) : null,
    actorName: row.actor_name ? String(row.actor_name) : null,
    actorEmail: row.actor_email ? String(row.actor_email) : null,
    action: String(row.action) as AuditAction,
    documentId: row.document_id ? String(row.document_id) : null,
    documentName: row.document_name ? String(row.document_name) : null,
    targetUserId: row.target_user_id ? String(row.target_user_id) : null,
    targetUserName: row.target_user_name ? String(row.target_user_name) : null,
    targetUserEmail: row.target_user_email ? String(row.target_user_email) : null,
    timestamp: toIsoString(row.timestamp),
    metadata:
      row.metadata && typeof row.metadata === "object"
        ? (row.metadata as Record<string, unknown>)
        : {},
    previousHash: String(row.previous_hash),
    entryHash: String(row.entry_hash),
  };
}

function parseCookieTokenFromHeader(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

/**
 * 1. requireAuthenticatedUser()
 * Resolves the current authenticated user solely from verified server-side session cookies.
 * Never trusts client-supplied user IDs, roles, or headers.
 */
export async function requireAuthenticatedUser(request?: Request): Promise<AuthenticatedUser> {
  const config = getAppConfig();

  if (config.useLocalPg) {
    let rawToken: string | undefined;
    if (request) {
      rawToken = parseCookieTokenFromHeader(request.headers.get("cookie"), LOCAL_SESSION_COOKIE) ?? undefined;
    }
    if (!rawToken) {
      try {
        const store = await cookies();
        rawToken = store.get(LOCAL_SESSION_COOKIE)?.value;
      } catch {
        rawToken = undefined;
      }
    }
    if (!rawToken) {
      throw new SecurityError(401, "UNAUTHENTICATED", "Authentication required");
    }

    const tokenHash = hashSessionToken(rawToken);
    const db = await getLocalPg();
    const res = await db.query<Record<string, unknown>>(
      `SELECT p.id, p.full_name, p.email, p.role, p.created_at, s.expires_at
       FROM public.local_sessions s
       JOIN public.profiles p ON p.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > now()
       LIMIT 1`,
      [tokenHash]
    );
    if (res.rows.length === 0) {
      throw new SecurityError(401, "SESSION_EXPIRED", "Session is invalid or expired");
    }
    return mapProfileRow(res.rows[0]);
  }

  // Supabase Auth mode
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    throw new SecurityError(401, "UNAUTHENTICATED", "Authentication required");
  }

  const admin = createSupabaseAdminClient();
  const { data: profile, error: profileErr } = await admin
    .from("profiles")
    .select("id, full_name, email, role, created_at")
    .eq("id", user.id)
    .single();

  if (profileErr || !profile) {
    throw new SecurityError(401, "PROFILE_NOT_FOUND", "Authenticated user profile unavailable");
  }

  return mapProfileRow(profile as Record<string, unknown>);
}

/**
 * 2. requireAdmin()
 * Verifies the user is authenticated AND has server-stored role === 'ADMIN'.
 */
export async function requireAdmin(request?: Request): Promise<AuthenticatedUser> {
  const user = await requireAuthenticatedUser(request);
  if (user.role !== "ADMIN") {
    throw new SecurityError(403, "ADMIN_REQUIRED", "Administrator privileges required");
  }
  return user;
}

/**
 * 9. recordAuditEvent()
 * Appends a tamper-evident hash-chained audit record inside a serialized DB transaction.
 * Failures throw explicitly and are never silently ignored.
 */
export async function recordAuditEvent(params: {
  actorId: string | null;
  action: AuditAction;
  documentId?: string | null;
  targetUserId?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<AuditLogEntry> {
  const config = getAppConfig();
  const metadata = params.metadata ?? {};

  if (config.useLocalPg) {
    return withSerializedAuditLock(async () => {
      const db = await getLocalPg();
      return db.transaction(async (tx) => {
        const prevRes = await tx.query<{ entry_hash: string }>(
          `SELECT entry_hash FROM public.audit_logs ORDER BY seq DESC LIMIT 1`
        );
        const previousHash = prevRes.rows[0]?.entry_hash ?? GENESIS_PREVIOUS_HASH;

        const seqRes = await tx.query<{ next_seq: string }>(
          `SELECT nextval(pg_get_serial_sequence('public.audit_logs', 'seq'))::text AS next_seq`
        );
        const seq = Number(seqRes.rows[0].next_seq);
        const id = crypto.randomUUID();
        const tsIso = new Date(Date.now()).toISOString();

        const entryHash = computeAuditEntryHash({
          seq,
          id,
          actorId: params.actorId,
          action: params.action,
          documentId: params.documentId ?? null,
          targetUserId: params.targetUserId ?? null,
          timestampIso: tsIso,
          metadata,
          previousHash,
          hmacSecret: config.auditHmacSecret,
        });

        const ins = await tx.query<Record<string, unknown>>(
          `INSERT INTO public.audit_logs (
             id, seq, actor_id, action, document_id, target_user_id, "timestamp", metadata, previous_hash, entry_hash
           ) OVERRIDING SYSTEM VALUE
           VALUES ($1, $2, $3, $4, $5, $6, $7::timestamptz, $8::jsonb, $9, $10)
           RETURNING *`,
          [
            id,
            seq,
            params.actorId,
            params.action,
            params.documentId ?? null,
            params.targetUserId ?? null,
            tsIso,
            JSON.stringify(metadata),
            previousHash,
            entryHash,
          ]
        );
        return mapAuditRow(ins.rows[0]);
      });
    });
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.rpc("tv_append_audit_internal", {
    p_actor_id: params.actorId,
    p_action: params.action,
    p_document_id: params.documentId ?? null,
    p_target_user_id: params.targetUserId ?? null,
    p_metadata: metadata,
    p_hmac_secret: config.auditHmacSecret,
  });

  if (error || !data) {
    throw new SecurityError(
      500,
      "AUDIT_WRITE_FAILED",
      `Failed to record audit entry: ${error?.message || "unknown error"}`
    );
  }
  return mapAuditRow(data as Record<string, unknown>);
}

/**
 * 3. getDocumentForUser()
 * Queries live database state (never cached) to resolve the document and caller's access level.
 * Returns 404 when document doesn't exist, is deleted, or caller has no ownership/active share
 * to prevent document ID enumeration.
 */
export async function getDocumentForUser(
  user: AuthenticatedUser,
  documentId: string
): Promise<{ document: DocumentRecord; accessLevel: AccessLevel }> {
  if (!isValidUuid(documentId)) {
    throw new SecurityError(404, "DOCUMENT_NOT_FOUND", "Document not found");
  }

  const config = getAppConfig();

  if (config.useLocalPg) {
    const db = await getLocalPg();
    const docRes = await db.query<Record<string, unknown>>(
      `SELECT * FROM public.documents WHERE id = $1 AND deleted_at IS NULL LIMIT 1`,
      [documentId]
    );
    if (docRes.rows.length === 0) {
      throw new SecurityError(404, "DOCUMENT_NOT_FOUND", "Document not found");
    }
    const document = mapDocumentRow(docRes.rows[0]);
    if (document.ownerId === user.id) {
      return { document, accessLevel: "OWNER" };
    }

    const shareRes = await db.query<{ permission: SharePermission }>(
      `SELECT permission
       FROM public.document_shares
       WHERE document_id = $1 AND shared_with_user_id = $2 AND status = 'ACTIVE'
       LIMIT 1`,
      [documentId, user.id]
    );

    if (shareRes.rows.length === 0) {
      throw new SecurityError(404, "DOCUMENT_NOT_FOUND", "Document not found");
    }
    return { document, accessLevel: shareRes.rows[0].permission };
  }

  const admin = createSupabaseAdminClient();
  const { data: docRow, error: docErr } = await admin
    .from("documents")
    .select("*")
    .eq("id", documentId)
    .is("deleted_at", null)
    .maybeSingle();

  if (docErr || !docRow) {
    throw new SecurityError(404, "DOCUMENT_NOT_FOUND", "Document not found");
  }

  const document = mapDocumentRow(docRow as Record<string, unknown>);
  if (document.ownerId === user.id) {
    return { document, accessLevel: "OWNER" };
  }

  const { data: shareRow } = await admin
    .from("document_shares")
    .select("permission")
    .eq("document_id", documentId)
    .eq("shared_with_user_id", user.id)
    .eq("status", "ACTIVE")
    .maybeSingle();

  if (!shareRow) {
    throw new SecurityError(404, "DOCUMENT_NOT_FOUND", "Document not found");
  }

  return {
    document,
    accessLevel: (shareRow.permission as SharePermission) === "DOWNLOAD" ? "DOWNLOAD" : "VIEW",
  };
}

async function readPrivateDocumentBytes(storagePath: string): Promise<Buffer> {
  const config = getAppConfig();
  if (config.useLocalPg) {
    return localStorageGet(storagePath);
  }
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.storage.from(config.storageBucket).download(storagePath);
  if (error || !data) {
    throw new SecurityError(500, "STORAGE_READ_FAILED", "Failed to retrieve document from private storage");
  }
  return Buffer.from(await data.arrayBuffer());
}

/**
 * 4. authorizeDocumentView()
 * Enforces OWNER | DOWNLOAD | VIEW permission, reads private storage bytes,
 * and records exactly one VIEW audit event before returning bytes.
 */
export async function authorizeDocumentView(
  user: AuthenticatedUser,
  documentId: string,
  metadata: Record<string, unknown> = {}
): Promise<{ document: DocumentRecord; accessLevel: AccessLevel; fileBytes: Buffer }> {
  let docInfo: { document: DocumentRecord; accessLevel: AccessLevel };
  try {
    docInfo = await getDocumentForUser(user, documentId);
  } catch (err) {
    if (err instanceof SecurityError && err.status === 404 && isValidUuid(documentId)) {
      await recordAuditEvent({
        actorId: user.id,
        action: "ACCESS_DENIED",
        documentId: null,
        metadata: { ...metadata, targetDocumentId: documentId, operation: "VIEW" },
      }).catch(() => {});
    }
    throw err;
  }

  const fileBytes = await readPrivateDocumentBytes(docInfo.document.storagePath);
  await recordAuditEvent({
    actorId: user.id,
    action: "VIEW",
    documentId: docInfo.document.id,
    metadata: {
      ...metadata,
      filename: docInfo.document.originalFilename,
      accessLevel: docInfo.accessLevel,
    },
  });

  return { ...docInfo, fileBytes };
}

/**
 * 5. authorizeDocumentDownload()
 * Enforces OWNER | DOWNLOAD permission ONLY. Rejects VIEW-only users with 403.
 * Reads private storage bytes and records exactly one DOWNLOAD audit event.
 */
export async function authorizeDocumentDownload(
  user: AuthenticatedUser,
  documentId: string,
  metadata: Record<string, unknown> = {}
): Promise<{ document: DocumentRecord; accessLevel: AccessLevel; fileBytes: Buffer }> {
  let docInfo: { document: DocumentRecord; accessLevel: AccessLevel };
  try {
    docInfo = await getDocumentForUser(user, documentId);
  } catch (err) {
    if (err instanceof SecurityError && err.status === 404 && isValidUuid(documentId)) {
      await recordAuditEvent({
        actorId: user.id,
        action: "ACCESS_DENIED",
        documentId: null,
        metadata: { ...metadata, targetDocumentId: documentId, operation: "DOWNLOAD" },
      }).catch(() => {});
    }
    throw err;
  }

  if (docInfo.accessLevel === "VIEW") {
    await recordAuditEvent({
      actorId: user.id,
      action: "ACCESS_DENIED",
      documentId: docInfo.document.id,
      metadata: {
        ...metadata,
        operation: "DOWNLOAD",
        reason: "VIEW_ONLY_PERMISSION",
      },
    });
    throw new SecurityError(
      403,
      "DOWNLOAD_FORBIDDEN",
      "Your permission level is VIEW only. Downloading this document is not permitted."
    );
  }

  const fileBytes = await readPrivateDocumentBytes(docInfo.document.storagePath);
  await recordAuditEvent({
    actorId: user.id,
    action: "DOWNLOAD",
    documentId: docInfo.document.id,
    metadata: {
      ...metadata,
      filename: docInfo.document.originalFilename,
      accessLevel: docInfo.accessLevel,
    },
  });

  return { ...docInfo, fileBytes };
}

/**
 * Resolves owner/admin management authorization for a document without leaking
 * existence to strangers (strangers get 404; recipients get 403).
 */
async function assertCanManageDocument(
  user: AuthenticatedUser,
  documentId: string
): Promise<DocumentRecord> {
  if (!isValidUuid(documentId)) {
    throw new SecurityError(404, "DOCUMENT_NOT_FOUND", "Document not found");
  }
  const config = getAppConfig();

  if (config.useLocalPg) {
    const db = await getLocalPg();
    const docRes = await db.query<Record<string, unknown>>(
      `SELECT * FROM public.documents WHERE id = $1 AND deleted_at IS NULL LIMIT 1`,
      [documentId]
    );
    if (docRes.rows.length === 0) {
      throw new SecurityError(404, "DOCUMENT_NOT_FOUND", "Document not found");
    }
    const doc = mapDocumentRow(docRes.rows[0]);
    if (doc.ownerId === user.id || user.role === "ADMIN") {
      return doc;
    }

    const shareRes = await db.query(
      `SELECT 1 FROM public.document_shares WHERE document_id = $1 AND shared_with_user_id = $2 AND status = 'ACTIVE' LIMIT 1`,
      [documentId, user.id]
    );
    if (shareRes.rows.length > 0) {
      throw new SecurityError(403, "OWNER_REQUIRED", "Only the document owner or administrator can perform this action");
    }
    throw new SecurityError(404, "DOCUMENT_NOT_FOUND", "Document not found");
  }

  const admin = createSupabaseAdminClient();
  const { data: docRow } = await admin
    .from("documents")
    .select("*")
    .eq("id", documentId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!docRow) {
    throw new SecurityError(404, "DOCUMENT_NOT_FOUND", "Document not found");
  }
  const doc = mapDocumentRow(docRow as Record<string, unknown>);
  if (doc.ownerId === user.id || user.role === "ADMIN") {
    return doc;
  }

  const { data: shareRow } = await admin
    .from("document_shares")
    .select("id")
    .eq("document_id", documentId)
    .eq("shared_with_user_id", user.id)
    .eq("status", "ACTIVE")
    .maybeSingle();

  if (shareRow) {
    throw new SecurityError(403, "OWNER_REQUIRED", "Only the document owner or administrator can perform this action");
  }
  throw new SecurityError(404, "DOCUMENT_NOT_FOUND", "Document not found");
}

/**
 * 6. authorizeDocumentShare()
 * Allows ONLY owner or ADMIN to share a document with a registered user email.
 * Atomically upserts active share + appends SHARE audit log.
 */
export async function authorizeDocumentShare(
  actor: AuthenticatedUser,
  documentId: string,
  recipientEmail: string,
  permission: SharePermission,
  metadata: Record<string, unknown> = {}
): Promise<DocumentShareRecord> {
  const doc = await assertCanManageDocument(actor, documentId);
  const config = getAppConfig();
  const normalizedEmail = recipientEmail.trim().toLowerCase();

  if (config.useLocalPg) {
    return withSerializedAuditLock(async () => {
      const db = await getLocalPg();
      return db.transaction(async (tx) => {
        const targetRes = await tx.query<{ id: string; email: string; full_name: string }>(
          `SELECT id, email, full_name FROM public.profiles WHERE lower(email) = $1 LIMIT 1`,
          [normalizedEmail]
        );
        if (targetRes.rows.length === 0) {
          throw new SecurityError(404, "USER_NOT_FOUND", "No registered user found with that email");
        }
        const target = targetRes.rows[0];

        if (target.id === doc.ownerId || target.id === actor.id) {
          throw new SecurityError(400, "SELF_SHARE_FORBIDDEN", "Cannot share a document with its owner or yourself");
        }

        const existingRes = await tx.query<Record<string, unknown>>(
          `SELECT * FROM public.document_shares
           WHERE document_id = $1 AND shared_with_user_id = $2 AND status = 'ACTIVE'
           FOR UPDATE`,
          [documentId, target.id]
        );

        let shareRow: Record<string, unknown>;
        if (existingRes.rows.length > 0) {
          const upd = await tx.query<Record<string, unknown>>(
            `UPDATE public.document_shares SET permission = $1 WHERE id = $2 RETURNING *`,
            [permission, existingRes.rows[0].id]
          );
          shareRow = upd.rows[0];
        } else {
          const ins = await tx.query<Record<string, unknown>>(
            `INSERT INTO public.document_shares (document_id, owner_id, shared_with_user_id, permission, status)
             VALUES ($1, $2, $3, $4, 'ACTIVE')
             RETURNING *`,
            [documentId, doc.ownerId, target.id, permission]
          );
          shareRow = ins.rows[0];
        }

        // Append SHARE audit log in the SAME transaction
        const prevRes = await tx.query<{ entry_hash: string }>(
          `SELECT entry_hash FROM public.audit_logs ORDER BY seq DESC LIMIT 1`
        );
        const previousHash = prevRes.rows[0]?.entry_hash ?? GENESIS_PREVIOUS_HASH;
        const seqRes = await tx.query<{ next_seq: string }>(
          `SELECT nextval(pg_get_serial_sequence('public.audit_logs', 'seq'))::text AS next_seq`
        );
        const seq = Number(seqRes.rows[0].next_seq);
        const auditId = crypto.randomUUID();
        const tsIso = new Date(Date.now()).toISOString();
        const auditMeta = {
          ...metadata,
          filename: doc.originalFilename,
          permission,
        };
        const entryHash = computeAuditEntryHash({
          seq,
          id: auditId,
          actorId: actor.id,
          action: "SHARE",
          documentId: doc.id,
          targetUserId: target.id,
          timestampIso: tsIso,
          metadata: auditMeta,
          previousHash,
          hmacSecret: config.auditHmacSecret,
        });
        await tx.query(
          `INSERT INTO public.audit_logs (
             id, seq, actor_id, action, document_id, target_user_id, "timestamp", metadata, previous_hash, entry_hash
           ) OVERRIDING SYSTEM VALUE
           VALUES ($1, $2, $3, 'SHARE', $4, $5, $6::timestamptz, $7::jsonb, $8, $9)`,
          [auditId, seq, actor.id, doc.id, target.id, tsIso, JSON.stringify(auditMeta), previousHash, entryHash]
        );

        return {
          id: String(shareRow.id),
          documentId: String(shareRow.document_id),
          ownerId: String(shareRow.owner_id),
          sharedWithUserId: String(shareRow.shared_with_user_id),
          sharedWithEmail: target.email,
          sharedWithName: target.full_name,
          permission: String(shareRow.permission) as SharePermission,
          status: String(shareRow.status) as "ACTIVE" | "REVOKED",
          createdAt: new Date(String(shareRow.created_at)).toISOString(),
          revokedAt: shareRow.revoked_at ? new Date(String(shareRow.revoked_at)).toISOString() : null,
        };
      });
    });
  }

  const admin = createSupabaseAdminClient();
  const { data: target, error: targetErr } = await admin
    .from("profiles")
    .select("id, email, full_name")
    .ilike("email", normalizedEmail)
    .maybeSingle();

  if (targetErr || !target) {
    throw new SecurityError(404, "USER_NOT_FOUND", "No registered user found with that email");
  }
  if (target.id === doc.ownerId || target.id === actor.id) {
    throw new SecurityError(400, "SELF_SHARE_FORBIDDEN", "Cannot share a document with its owner or yourself");
  }

  const { data: shareRow, error: rpcErr } = await admin.rpc("tv_share_document_with_audit", {
    p_actor_id: actor.id,
    p_document_id: documentId,
    p_target_user_id: target.id,
    p_permission: permission,
    p_metadata: metadata,
    p_hmac_secret: config.auditHmacSecret,
  });

  if (rpcErr || !shareRow) {
    const msg = rpcErr?.message || "Failed to share document";
    if (msg.includes("FORBIDDEN")) throw new SecurityError(403, "FORBIDDEN", "Forbidden");
    if (msg.includes("NOT_FOUND")) throw new SecurityError(404, "NOT_FOUND", "Document not found");
    if (msg.includes("SELF_SHARE")) throw new SecurityError(400, "SELF_SHARE_FORBIDDEN", "Cannot share with owner");
    throw new SecurityError(500, "SHARE_FAILED", msg);
  }

  const s = shareRow as Record<string, unknown>;
  return {
    id: String(s.id),
    documentId: String(s.document_id),
    ownerId: String(s.owner_id),
    sharedWithUserId: String(s.shared_with_user_id),
    sharedWithEmail: target.email,
    sharedWithName: target.full_name,
    permission: String(s.permission) as SharePermission,
    status: String(s.status) as "ACTIVE" | "REVOKED",
    createdAt: new Date(String(s.created_at)).toISOString(),
    revokedAt: s.revoked_at ? new Date(String(s.revoked_at)).toISOString() : null,
  };
}

/**
 * 7. authorizeDocumentRevoke()
 * Immediately revokes an active share + records REVOKE audit log in a single DB transaction.
 */
export async function authorizeDocumentRevoke(
  actor: AuthenticatedUser,
  documentId: string,
  targetUserId: string,
  metadata: Record<string, unknown> = {}
): Promise<DocumentShareRecord> {
  if (!isValidUuid(targetUserId)) {
    throw new SecurityError(400, "INVALID_USER_ID", "Invalid recipient identifier");
  }
  const doc = await assertCanManageDocument(actor, documentId);
  const config = getAppConfig();

  if (config.useLocalPg) {
    return withSerializedAuditLock(async () => {
      const db = await getLocalPg();
      return db.transaction(async (tx) => {
        const upd = await tx.query<Record<string, unknown>>(
          `UPDATE public.document_shares
           SET status = 'REVOKED', revoked_at = date_trunc('milliseconds', clock_timestamp())
           WHERE document_id = $1 AND shared_with_user_id = $2 AND status = 'ACTIVE'
           RETURNING *`,
          [documentId, targetUserId]
        );
        if (upd.rows.length === 0) {
          throw new SecurityError(404, "SHARE_NOT_FOUND", "Active share record not found");
        }
        const shareRow = upd.rows[0];

        const prevRes = await tx.query<{ entry_hash: string }>(
          `SELECT entry_hash FROM public.audit_logs ORDER BY seq DESC LIMIT 1`
        );
        const previousHash = prevRes.rows[0]?.entry_hash ?? GENESIS_PREVIOUS_HASH;
        const seqRes = await tx.query<{ next_seq: string }>(
          `SELECT nextval(pg_get_serial_sequence('public.audit_logs', 'seq'))::text AS next_seq`
        );
        const seq = Number(seqRes.rows[0].next_seq);
        const auditId = crypto.randomUUID();
        const tsIso = new Date(Date.now()).toISOString();
        const auditMeta = { ...metadata, filename: doc.originalFilename };
        const entryHash = computeAuditEntryHash({
          seq,
          id: auditId,
          actorId: actor.id,
          action: "REVOKE",
          documentId: doc.id,
          targetUserId,
          timestampIso: tsIso,
          metadata: auditMeta,
          previousHash,
          hmacSecret: config.auditHmacSecret,
        });
        await tx.query(
          `INSERT INTO public.audit_logs (
             id, seq, actor_id, action, document_id, target_user_id, "timestamp", metadata, previous_hash, entry_hash
           ) OVERRIDING SYSTEM VALUE
           VALUES ($1, $2, $3, 'REVOKE', $4, $5, $6::timestamptz, $7::jsonb, $8, $9)`,
          [auditId, seq, actor.id, doc.id, targetUserId, tsIso, JSON.stringify(auditMeta), previousHash, entryHash]
        );

        return {
          id: String(shareRow.id),
          documentId: String(shareRow.document_id),
          ownerId: String(shareRow.owner_id),
          sharedWithUserId: String(shareRow.shared_with_user_id),
          permission: String(shareRow.permission) as SharePermission,
          status: "REVOKED",
          createdAt: new Date(String(shareRow.created_at)).toISOString(),
          revokedAt: new Date(String(shareRow.revoked_at)).toISOString(),
        };
      });
    });
  }

  const admin = createSupabaseAdminClient();
  const { data: shareRow, error: rpcErr } = await admin.rpc("tv_revoke_share_with_audit", {
    p_actor_id: actor.id,
    p_document_id: documentId,
    p_target_user_id: targetUserId,
    p_metadata: metadata,
    p_hmac_secret: config.auditHmacSecret,
  });

  if (rpcErr || !shareRow) {
    const msg = rpcErr?.message || "Revoke failed";
    if (msg.includes("SHARE_NOT_FOUND")) throw new SecurityError(404, "SHARE_NOT_FOUND", "Active share record not found");
    if (msg.includes("FORBIDDEN")) throw new SecurityError(403, "FORBIDDEN", "Forbidden");
    if (msg.includes("NOT_FOUND")) throw new SecurityError(404, "NOT_FOUND", "Document not found");
    throw new SecurityError(500, "REVOKE_FAILED", msg);
  }

  const s = shareRow as Record<string, unknown>;
  return {
    id: String(s.id),
    documentId: String(s.document_id),
    ownerId: String(s.owner_id),
    sharedWithUserId: String(s.shared_with_user_id),
    permission: String(s.permission) as SharePermission,
    status: "REVOKED",
    createdAt: new Date(String(s.created_at)).toISOString(),
    revokedAt: s.revoked_at ? new Date(String(s.revoked_at)).toISOString() : null,
  };
}

/**
 * 8. authorizeDocumentDelete()
 * Allows ONLY owner or ADMIN. Soft-deletes metadata, revokes all shares, removes blob
 * from private storage, and appends DELETE audit log atomically.
 */
export async function authorizeDocumentDelete(
  actor: AuthenticatedUser,
  documentId: string,
  metadata: Record<string, unknown> = {}
): Promise<DocumentRecord> {
  const doc = await assertCanManageDocument(actor, documentId);
  const config = getAppConfig();

  let deletedDoc: DocumentRecord;

  if (config.useLocalPg) {
    deletedDoc = await withSerializedAuditLock(async () => {
      const db = await getLocalPg();
      return db.transaction(async (tx) => {
        await tx.query(
          `UPDATE public.document_shares
           SET status = 'REVOKED', revoked_at = date_trunc('milliseconds', clock_timestamp())
           WHERE document_id = $1 AND status = 'ACTIVE'`,
          [documentId]
        );
        const upd = await tx.query<Record<string, unknown>>(
          `UPDATE public.documents
           SET deleted_at = date_trunc('milliseconds', clock_timestamp()),
               updated_at = date_trunc('milliseconds', clock_timestamp())
           WHERE id = $1 AND deleted_at IS NULL
           RETURNING *`,
          [documentId]
        );
        if (upd.rows.length === 0) {
          throw new SecurityError(404, "DOCUMENT_NOT_FOUND", "Document not found");
        }

        const prevRes = await tx.query<{ entry_hash: string }>(
          `SELECT entry_hash FROM public.audit_logs ORDER BY seq DESC LIMIT 1`
        );
        const previousHash = prevRes.rows[0]?.entry_hash ?? GENESIS_PREVIOUS_HASH;
        const seqRes = await tx.query<{ next_seq: string }>(
          `SELECT nextval(pg_get_serial_sequence('public.audit_logs', 'seq'))::text AS next_seq`
        );
        const seq = Number(seqRes.rows[0].next_seq);
        const auditId = crypto.randomUUID();
        const tsIso = new Date(Date.now()).toISOString();
        const auditMeta = { ...metadata, filename: doc.originalFilename };
        const entryHash = computeAuditEntryHash({
          seq,
          id: auditId,
          actorId: actor.id,
          action: "DELETE",
          documentId: doc.id,
          targetUserId: null,
          timestampIso: tsIso,
          metadata: auditMeta,
          previousHash,
          hmacSecret: config.auditHmacSecret,
        });
        await tx.query(
          `INSERT INTO public.audit_logs (
             id, seq, actor_id, action, document_id, target_user_id, "timestamp", metadata, previous_hash, entry_hash
           ) OVERRIDING SYSTEM VALUE
           VALUES ($1, $2, $3, 'DELETE', $4, NULL, $5::timestamptz, $6::jsonb, $7, $8)`,
          [auditId, seq, actor.id, doc.id, tsIso, JSON.stringify(auditMeta), previousHash, entryHash]
        );

        return mapDocumentRow(upd.rows[0]);
      });
    });
    await localStorageDelete(doc.storagePath);
    return deletedDoc;
  }

  const admin = createSupabaseAdminClient();
  const { data: docRow, error: rpcErr } = await admin.rpc("tv_delete_document_with_audit", {
    p_actor_id: actor.id,
    p_document_id: documentId,
    p_metadata: metadata,
    p_hmac_secret: config.auditHmacSecret,
  });

  if (rpcErr || !docRow) {
    const msg = rpcErr?.message || "Delete failed";
    if (msg.includes("FORBIDDEN")) throw new SecurityError(403, "FORBIDDEN", "Forbidden");
    if (msg.includes("NOT_FOUND")) throw new SecurityError(404, "NOT_FOUND", "Document not found");
    throw new SecurityError(500, "DELETE_FAILED", msg);
  }

  await admin.storage.from(config.storageBucket).remove([doc.storagePath]);
  return mapDocumentRow(docRow as Record<string, unknown>);
}

/**
 * Uploads file bytes to private storage using a random UUID object key,
 * then atomically stores document metadata + UPLOAD audit log.
 */
export async function uploadPrivateDocument(params: {
  owner: AuthenticatedUser;
  filename: string;
  mimeType: string;
  buffer: Buffer;
  metadata?: Record<string, unknown>;
}): Promise<SafeDocumentView> {
  const config = getAppConfig();
  const storagePath = `vault/${crypto.randomUUID()}.bin`;
  const sha256 = crypto.createHash("sha256").update(params.buffer).digest("hex");

  if (config.useLocalPg) {
    await localStoragePut(storagePath, params.buffer);
    try {
      const doc = await withSerializedAuditLock(async () => {
        const db = await getLocalPg();
        return db.transaction(async (tx) => {
          const ins = await tx.query<Record<string, unknown>>(
            `INSERT INTO public.documents (owner_id, original_filename, storage_path, mime_type, file_size, sha256_checksum)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING *`,
            [params.owner.id, params.filename, storagePath, params.mimeType, params.buffer.length, sha256]
          );
          const created = mapDocumentRow(ins.rows[0]);

          const prevRes = await tx.query<{ entry_hash: string }>(
            `SELECT entry_hash FROM public.audit_logs ORDER BY seq DESC LIMIT 1`
          );
          const previousHash = prevRes.rows[0]?.entry_hash ?? GENESIS_PREVIOUS_HASH;
          const seqRes = await tx.query<{ next_seq: string }>(
            `SELECT nextval(pg_get_serial_sequence('public.audit_logs', 'seq'))::text AS next_seq`
          );
          const seq = Number(seqRes.rows[0].next_seq);
          const auditId = crypto.randomUUID();
          const tsIso = new Date(Date.now()).toISOString();
          const auditMeta = {
            ...(params.metadata ?? {}),
            filename: params.filename,
            mime_type: params.mimeType,
            file_size: params.buffer.length,
          };
          const entryHash = computeAuditEntryHash({
            seq,
            id: auditId,
            actorId: params.owner.id,
            action: "UPLOAD",
            documentId: created.id,
            targetUserId: null,
            timestampIso: tsIso,
            metadata: auditMeta,
            previousHash,
            hmacSecret: config.auditHmacSecret,
          });
          await tx.query(
            `INSERT INTO public.audit_logs (
               id, seq, actor_id, action, document_id, target_user_id, "timestamp", metadata, previous_hash, entry_hash
             ) OVERRIDING SYSTEM VALUE
             VALUES ($1, $2, $3, 'UPLOAD', $4, NULL, $5::timestamptz, $6::jsonb, $7, $8)`,
            [auditId, seq, params.owner.id, created.id, tsIso, JSON.stringify(auditMeta), previousHash, entryHash]
          );
          return created;
        });
      });

      return {
        id: doc.id,
        ownerId: doc.ownerId,
        ownerName: params.owner.fullName,
        ownerEmail: params.owner.email,
        originalFilename: doc.originalFilename,
        mimeType: doc.mimeType,
        fileSize: doc.fileSize,
        sha256Checksum: doc.sha256Checksum,
        createdAt: doc.createdAt,
        updatedAt: doc.updatedAt,
        accessLevel: "OWNER",
        activeShareCount: 0,
      };
    } catch (err) {
      await localStorageDelete(storagePath);
      throw err;
    }
  }

  const admin = createSupabaseAdminClient();
  const { error: uploadErr } = await admin.storage
    .from(config.storageBucket)
    .upload(storagePath, params.buffer, {
      contentType: "application/octet-stream",
      upsert: false,
    });

  if (uploadErr) {
    throw new SecurityError(500, "STORAGE_UPLOAD_FAILED", `Failed to store document: ${uploadErr.message}`);
  }

  const { data: docRow, error: rpcErr } = await admin.rpc("tv_create_document_with_audit", {
    p_owner_id: params.owner.id,
    p_filename: params.filename,
    p_storage_path: storagePath,
    p_mime_type: params.mimeType,
    p_file_size: params.buffer.length,
    p_sha256: sha256,
    p_metadata: params.metadata ?? {},
    p_hmac_secret: config.auditHmacSecret,
  });

  if (rpcErr || !docRow) {
    await admin.storage.from(config.storageBucket).remove([storagePath]);
    throw new SecurityError(500, "UPLOAD_DB_FAILED", rpcErr?.message || "Failed to record document metadata");
  }

  const doc = mapDocumentRow(docRow as Record<string, unknown>);
  return {
    id: doc.id,
    ownerId: doc.ownerId,
    ownerName: params.owner.fullName,
    ownerEmail: params.owner.email,
    originalFilename: doc.originalFilename,
    mimeType: doc.mimeType,
    fileSize: doc.fileSize,
    sha256Checksum: doc.sha256Checksum,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    accessLevel: "OWNER",
    activeShareCount: 0,
  };
}

/**
 * 10. verifyAuditIntegrity()
 * Reads the complete audit log in monotonic seq order and verifies every previous_hash
 * link and HMAC-SHA256 entry_hash.
 */
export async function verifyAuditIntegrity(): Promise<AuditIntegrityResult> {
  const config = getAppConfig();

  if (config.useLocalPg) {
    const db = await getLocalPg();
    const res = await db.query<Record<string, unknown>>(
      `SELECT id, seq, actor_id, action, document_id, target_user_id, "timestamp", metadata, previous_hash, entry_hash
       FROM public.audit_logs
       ORDER BY seq ASC`
    );
    const entries = res.rows.map(mapAuditRow);
    return verifyAuditChain(entries, config.auditHmacSecret);
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("audit_logs")
    .select("id, seq, actor_id, action, document_id, target_user_id, timestamp, metadata, previous_hash, entry_hash")
    .order("seq", { ascending: true });

  if (error || !data) {
    throw new SecurityError(500, "AUDIT_VERIFY_FAILED", error?.message || "Unable to read audit logs");
  }

  const entries = (data as Record<string, unknown>[]).map(mapAuditRow);
  return verifyAuditChain(entries, config.auditHmacSecret);
}

/**
 * Lists documents owned by and shared with the authenticated user.
 * Never exposes storage_path.
 */
export async function listDocumentsForUser(user: AuthenticatedUser): Promise<{
  owned: SafeDocumentView[];
  shared: SafeDocumentView[];
}> {
  const config = getAppConfig();

  if (config.useLocalPg) {
    const db = await getLocalPg();
    const ownedRes = await db.query<Record<string, unknown>>(
      `SELECT d.id, d.owner_id, d.original_filename, d.mime_type, d.file_size, d.sha256_checksum, d.created_at, d.updated_at,
              (SELECT count(*)::int FROM public.document_shares s WHERE s.document_id = d.id AND s.status = 'ACTIVE') AS active_share_count
       FROM public.documents d
       WHERE d.owner_id = $1 AND d.deleted_at IS NULL
       ORDER BY d.created_at DESC`,
      [user.id]
    );

    const sharedRes = await db.query<Record<string, unknown>>(
      `SELECT d.id, d.owner_id, d.original_filename, d.mime_type, d.file_size, d.sha256_checksum, d.created_at, d.updated_at,
              s.permission, s.created_at AS shared_at, p.full_name AS owner_name, p.email AS owner_email
       FROM public.document_shares s
       JOIN public.documents d ON d.id = s.document_id
       JOIN public.profiles p ON p.id = d.owner_id
       WHERE s.shared_with_user_id = $1 AND s.status = 'ACTIVE' AND d.deleted_at IS NULL
       ORDER BY s.created_at DESC`,
      [user.id]
    );

    return {
      owned: ownedRes.rows.map((r) => ({
        id: String(r.id),
        ownerId: String(r.owner_id),
        ownerName: user.fullName,
        ownerEmail: user.email,
        originalFilename: String(r.original_filename),
        mimeType: String(r.mime_type),
        fileSize: Number(r.file_size),
        sha256Checksum: String(r.sha256_checksum),
        createdAt: new Date(String(r.created_at)).toISOString(),
        updatedAt: new Date(String(r.updated_at)).toISOString(),
        accessLevel: "OWNER",
        activeShareCount: Number(r.active_share_count ?? 0),
      })),
      shared: sharedRes.rows.map((r) => ({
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
        accessLevel: String(r.permission) as AccessLevel,
        sharedAt: new Date(String(r.shared_at)).toISOString(),
      })),
    };
  }

  const admin = createSupabaseAdminClient();
  const { data: ownedRows } = await admin
    .from("documents")
    .select("id, owner_id, original_filename, mime_type, file_size, sha256_checksum, created_at, updated_at")
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  const ownedIds = (ownedRows ?? []).map((r) => String(r.id));
  const shareCounts = new Map<string, number>();
  if (ownedIds.length > 0) {
    const { data: activeShares } = await admin
      .from("document_shares")
      .select("document_id")
      .in("document_id", ownedIds)
      .eq("status", "ACTIVE");
    for (const s of activeShares ?? []) {
      const id = String(s.document_id);
      shareCounts.set(id, (shareCounts.get(id) ?? 0) + 1);
    }
  }

  const { data: sharedRows } = await admin
    .from("document_shares")
    .select("permission, created_at, documents!inner(id, owner_id, original_filename, mime_type, file_size, sha256_checksum, created_at, updated_at, deleted_at, profiles!documents_owner_id_fkey(full_name, email))")
    .eq("shared_with_user_id", user.id)
    .eq("status", "ACTIVE")
    .is("documents.deleted_at", null)
    .order("created_at", { ascending: false });

  return {
    owned: (ownedRows ?? []).map((r) => ({
      id: String(r.id),
      ownerId: String(r.owner_id),
      ownerName: user.fullName,
      ownerEmail: user.email,
      originalFilename: String(r.original_filename),
      mimeType: String(r.mime_type),
      fileSize: Number(r.file_size),
      sha256Checksum: String(r.sha256_checksum),
      createdAt: new Date(String(r.created_at)).toISOString(),
      updatedAt: new Date(String(r.updated_at)).toISOString(),
      accessLevel: "OWNER",
      activeShareCount: shareCounts.get(String(r.id)) ?? 0,
    })),
    shared: (sharedRows ?? []).map((row) => {
      const d = (row as unknown as { documents: Record<string, unknown> }).documents;
      const ownerProfile = d.profiles as Record<string, unknown> | undefined;
      return {
        id: String(d.id),
        ownerId: String(d.owner_id),
        ownerName: ownerProfile ? String(ownerProfile.full_name) : undefined,
        ownerEmail: ownerProfile ? String(ownerProfile.email) : undefined,
        originalFilename: String(d.original_filename),
        mimeType: String(d.mime_type),
        fileSize: Number(d.file_size),
        sha256Checksum: String(d.sha256_checksum),
        createdAt: new Date(String(d.created_at)).toISOString(),
        updatedAt: new Date(String(d.updated_at)).toISOString(),
        accessLevel: String(row.permission) as AccessLevel,
        sharedAt: new Date(String(row.created_at)).toISOString(),
      };
    }),
  };
}

export async function listSharesForDocument(
  actor: AuthenticatedUser,
  documentId: string
): Promise<DocumentShareRecord[]> {
  await assertCanManageDocument(actor, documentId);
  const config = getAppConfig();

  if (config.useLocalPg) {
    const db = await getLocalPg();
    const res = await db.query<Record<string, unknown>>(
      `SELECT s.*, p.email AS shared_with_email, p.full_name AS shared_with_name
       FROM public.document_shares s
       JOIN public.profiles p ON p.id = s.shared_with_user_id
       WHERE s.document_id = $1
       ORDER BY (s.status = 'ACTIVE') DESC, s.created_at DESC`,
      [documentId]
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      documentId: String(r.document_id),
      ownerId: String(r.owner_id),
      sharedWithUserId: String(r.shared_with_user_id),
      sharedWithEmail: String(r.shared_with_email),
      sharedWithName: String(r.shared_with_name),
      permission: String(r.permission) as SharePermission,
      status: String(r.status) as "ACTIVE" | "REVOKED",
      createdAt: new Date(String(r.created_at)).toISOString(),
      revokedAt: r.revoked_at ? new Date(String(r.revoked_at)).toISOString() : null,
    }));
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("document_shares")
    .select("*, recipient:profiles!document_shares_shared_with_user_id_fkey(email, full_name)")
    .eq("document_id", documentId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new SecurityError(500, "SHARES_FETCH_FAILED", error.message);
  }

  return (data ?? []).map((r) => {
    const rec = (r as unknown as { recipient?: { email: string; full_name: string } }).recipient;
    return {
      id: String(r.id),
      documentId: String(r.document_id),
      ownerId: String(r.owner_id),
      sharedWithUserId: String(r.shared_with_user_id),
      sharedWithEmail: rec?.email,
      sharedWithName: rec?.full_name,
      permission: String(r.permission) as SharePermission,
      status: String(r.status) as "ACTIVE" | "REVOKED",
      createdAt: new Date(String(r.created_at)).toISOString(),
      revokedAt: r.revoked_at ? new Date(String(r.revoked_at)).toISOString() : null,
    };
  });
}

export async function listAuditLogsForUser(params: {
  actor: AuthenticatedUser;
  scope: "owner" | "admin";
  action?: string;
  documentId?: string;
  userId?: string;
  from?: string;
  to?: string;
  search?: string;
  page?: number;
  pageSize?: number;
  order?: "asc" | "desc";
}): Promise<{ entries: AuditLogEntry[]; total: number; page: number; pageSize: number }> {
  const { actor, scope } = params;
  const sortOrder = params.order === "desc" ? "DESC" : "ASC";
  if (scope === "admin" && actor.role !== "ADMIN") {
    throw new SecurityError(403, "ADMIN_REQUIRED", "Administrator privileges required");
  }

  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 25));
  const config = getAppConfig();

  if (config.useLocalPg) {
    const db = await getLocalPg();
    const res = await db.query<Record<string, unknown>>(
      scope === "owner"
        ? `SELECT a.*,
                  ap.full_name AS actor_name, ap.email AS actor_email,
                  tp.full_name AS target_user_name, tp.email AS target_user_email,
                  COALESCE(d.original_filename, a.metadata->>'filename') AS document_name,
                  d.owner_id AS doc_owner_id
           FROM public.audit_logs a
           LEFT JOIN public.profiles ap ON ap.id = a.actor_id
           LEFT JOIN public.profiles tp ON tp.id = a.target_user_id
           LEFT JOIN public.documents d ON d.id = a.document_id
           WHERE d.owner_id = $1 OR (a.document_id IS NULL AND a.actor_id = $1 AND a.action = 'LOGIN')
           ORDER BY a.seq ${sortOrder}`
        : `SELECT a.*,
                  ap.full_name AS actor_name, ap.email AS actor_email,
                  tp.full_name AS target_user_name, tp.email AS target_user_email,
                  COALESCE(d.original_filename, a.metadata->>'filename') AS document_name,
                  d.owner_id AS doc_owner_id
           FROM public.audit_logs a
           LEFT JOIN public.profiles ap ON ap.id = a.actor_id
           LEFT JOIN public.profiles tp ON tp.id = a.target_user_id
           LEFT JOIN public.documents d ON d.id = a.document_id
           ORDER BY a.seq ${sortOrder}`,
      scope === "owner" ? [actor.id] : []
    );

    let items = res.rows.map((r) => ({
      entry: mapAuditRow(r),
      docOwnerId: r.doc_owner_id ? String(r.doc_owner_id) : null,
    }));

    if (scope === "owner") {
      items = items.filter(
        ({ entry, docOwnerId }) =>
          docOwnerId === actor.id || (entry.documentId === null && entry.actorId === actor.id && entry.action === "LOGIN")
      );
    }

    if (params.action && params.action !== "ALL") {
      items = items.filter(({ entry }) => entry.action === params.action);
    }
    if (params.documentId) {
      items = items.filter(({ entry }) => entry.documentId === params.documentId);
    }
    if (params.userId) {
      items = items.filter(
        ({ entry }) => entry.actorId === params.userId || entry.targetUserId === params.userId
      );
    }
    if (params.from) {
      const fromMs = Date.parse(params.from);
      if (!Number.isNaN(fromMs)) {
        items = items.filter(({ entry }) => Date.parse(entry.timestamp) >= fromMs);
      }
    }
    if (params.to) {
      const toMs = Date.parse(params.to);
      if (!Number.isNaN(toMs)) {
        items = items.filter(({ entry }) => Date.parse(entry.timestamp) <= toMs);
      }
    }
    if (params.search?.trim()) {
      const q = params.search.trim().toLowerCase();
      items = items.filter(({ entry }) =>
        [
          entry.action,
          entry.actorName,
          entry.actorEmail,
          entry.targetUserName,
          entry.targetUserEmail,
          entry.documentName,
          entry.id,
        ]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q))
      );
    }

    const total = items.length;
    const offset = (page - 1) * pageSize;
    const paged = items.slice(offset, offset + pageSize).map((x) => x.entry);
    return { entries: paged, total, page, pageSize };
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("audit_logs")
    .select(
      `*,
       actor:profiles!audit_logs_actor_id_fkey(full_name, email),
       target:profiles!audit_logs_target_user_id_fkey(full_name, email),
       doc:documents!audit_logs_document_id_fkey(original_filename, owner_id)`
    )
    .order("seq", { ascending: sortOrder === "ASC" });

  if (error || !data) {
    throw new SecurityError(500, "AUDIT_FETCH_FAILED", error?.message || "Failed to load audit logs");
  }

  let items = (data as Record<string, unknown>[]).map((r) => {
    const actorObj = r.actor as { full_name?: string; email?: string } | null;
    const targetObj = r.target as { full_name?: string; email?: string } | null;
    const docObj = r.doc as { original_filename?: string; owner_id?: string } | null;
    const meta = (r.metadata ?? {}) as Record<string, unknown>;
    const entry = mapAuditRow({
      ...r,
      actor_name: actorObj?.full_name ?? null,
      actor_email: actorObj?.email ?? null,
      target_user_name: targetObj?.full_name ?? null,
      target_user_email: targetObj?.email ?? null,
      document_name: docObj?.original_filename ?? (meta.filename ? String(meta.filename) : null),
    });
    return { entry, docOwnerId: docObj?.owner_id ?? null };
  });

  if (scope === "owner") {
    items = items.filter(
      ({ entry, docOwnerId }) =>
        docOwnerId === actor.id || (entry.documentId === null && entry.actorId === actor.id && entry.action === "LOGIN")
    );
  }
  if (params.action && params.action !== "ALL") {
    items = items.filter(({ entry }) => entry.action === params.action);
  }
  if (params.documentId) {
    items = items.filter(({ entry }) => entry.documentId === params.documentId);
  }
  if (params.userId) {
    items = items.filter(({ entry }) => entry.actorId === params.userId || entry.targetUserId === params.userId);
  }
  if (params.from) {
    const fromMs = Date.parse(params.from);
    if (!Number.isNaN(fromMs)) {
      items = items.filter(({ entry }) => Date.parse(entry.timestamp) >= fromMs);
    }
  }
  if (params.to) {
    const toMs = Date.parse(params.to);
    if (!Number.isNaN(toMs)) {
      items = items.filter(({ entry }) => Date.parse(entry.timestamp) <= toMs);
    }
  }
  if (params.search?.trim()) {
    const q = params.search.trim().toLowerCase();
    items = items.filter(({ entry }) =>
      [
        entry.action,
        entry.actorName,
        entry.actorEmail,
        entry.targetUserName,
        entry.targetUserEmail,
        entry.documentName,
        entry.id,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }

  const total = items.length;
  const offset = (page - 1) * pageSize;
  return { entries: items.slice(offset, offset + pageSize).map((x) => x.entry), total, page, pageSize };
}
