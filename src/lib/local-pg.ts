import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { PGlite } from "@electric-sql/pglite";

const globalForPg = globalThis as unknown as {
  __tvPglite?: PGlite;
  __tvPgliteInitPromise?: Promise<PGlite>;
  __tvAuditWriteQueue?: Promise<unknown>;
};

export function getLocalStorageDir(): string {
  return (
    process.env.TRUSTVAULT_LOCAL_STORAGE_DIR ||
    path.join(process.cwd(), ".trustvault-local-storage")
  );
}

export async function getLocalPg(): Promise<PGlite> {
  if (globalForPg.__tvPglite) {
    return globalForPg.__tvPglite;
  }
  if (!globalForPg.__tvPgliteInitPromise) {
    globalForPg.__tvPgliteInitPromise = (async () => {
      const dbDir =
        process.env.TRUSTVAULT_LOCAL_DB_DIR ||
        (process.env.VITEST ? "memory://" : path.join(process.cwd(), ".trustvault-local-data", "pg"));

      if (dbDir !== "memory://") {
        await fs.mkdir(dbDir, { recursive: true });
      }
      await fs.mkdir(getLocalStorageDir(), { recursive: true });

      const db = new PGlite(dbDir);
      await initializeLocalSchema(db);
      globalForPg.__tvPglite = db;
      return db;
    })();
  }
  return globalForPg.__tvPgliteInitPromise;
}

export async function resetLocalPgForTest(): Promise<void> {
  if (globalForPg.__tvPglite) {
    await globalForPg.__tvPglite.close();
    globalForPg.__tvPglite = undefined;
  }
  globalForPg.__tvPgliteInitPromise = undefined;
  const storageDir = getLocalStorageDir();
  try {
    await fs.rm(storageDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup errors
  }
  await getLocalPg();
}

/**
 * Serializes audit-writing transactions in-process so seq + previous_hash never fork.
 */
export async function withSerializedAuditLock<T>(fn: () => Promise<T>): Promise<T> {
  const previous = globalForPg.__tvAuditWriteQueue ?? Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  globalForPg.__tvAuditWriteQueue = previous.then(() => next, () => next);
  await previous;
  try {
    return await fn();
  } finally {
    release();
  }
}

async function initializeLocalSchema(db: PGlite): Promise<void> {
  const existing = await db.query<{ tbl: string | null }>(
    `SELECT to_regclass('public.audit_logs')::text AS tbl`
  );
  if (existing.rows[0]?.tbl) {
    return;
  }

  await db.exec(`
    CREATE TABLE IF NOT EXISTS public.profiles (
      id uuid PRIMARY KEY,
      full_name text NOT NULL CHECK (char_length(trim(full_name)) >= 2 AND char_length(full_name) <= 120),
      email text NOT NULL UNIQUE,
      role text NOT NULL DEFAULT 'USER' CHECK (role IN ('USER', 'ADMIN')),
      created_at timestamptz NOT NULL DEFAULT date_trunc('milliseconds', clock_timestamp())
    );

    CREATE INDEX IF NOT EXISTS idx_profiles_email_lower ON public.profiles (lower(email));

    CREATE TABLE IF NOT EXISTS public.local_auth_credentials (
      user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
      password_hash text NOT NULL,
      password_salt text NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS public.local_sessions (
      token_hash text PRIMARY KEY,
      user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
      expires_at timestamptz NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE INDEX IF NOT EXISTS idx_local_sessions_user ON public.local_sessions (user_id);

    CREATE TABLE IF NOT EXISTS public.local_password_resets (
      token_hash text PRIMARY KEY,
      user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
      expires_at timestamptz NOT NULL,
      used_at timestamptz NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS public.documents (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
      original_filename text NOT NULL CHECK (char_length(original_filename) >= 1 AND char_length(original_filename) <= 255),
      storage_path text NOT NULL UNIQUE,
      mime_type text NOT NULL,
      file_size bigint NOT NULL CHECK (file_size > 0),
      sha256_checksum text NOT NULL,
      deleted_at timestamptz NULL,
      created_at timestamptz NOT NULL DEFAULT date_trunc('milliseconds', clock_timestamp()),
      updated_at timestamptz NOT NULL DEFAULT date_trunc('milliseconds', clock_timestamp())
    );

    CREATE INDEX IF NOT EXISTS idx_documents_owner_active ON public.documents (owner_id, created_at DESC) WHERE deleted_at IS NULL;

    CREATE TABLE IF NOT EXISTS public.document_shares (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
      owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
      shared_with_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
      permission text NOT NULL CHECK (permission IN ('VIEW', 'DOWNLOAD')),
      status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'REVOKED')),
      created_at timestamptz NOT NULL DEFAULT date_trunc('milliseconds', clock_timestamp()),
      revoked_at timestamptz NULL,
      CONSTRAINT chk_no_self_share CHECK (owner_id <> shared_with_user_id),
      CONSTRAINT chk_revoked_timestamp CHECK (
        (status = 'ACTIVE' AND revoked_at IS NULL) OR
        (status = 'REVOKED' AND revoked_at IS NOT NULL)
      )
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_document_shares_active_unique
      ON public.document_shares (document_id, shared_with_user_id)
      WHERE status = 'ACTIVE';

    CREATE INDEX IF NOT EXISTS idx_document_shares_recipient_active
      ON public.document_shares (shared_with_user_id, status, created_at DESC);

    CREATE TABLE IF NOT EXISTS public.audit_logs (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      seq bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
      actor_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
      action text NOT NULL CHECK (
        action IN ('LOGIN', 'UPLOAD', 'SHARE', 'REVOKE', 'VIEW', 'DOWNLOAD', 'DELETE', 'ACCESS_DENIED')
      ),
      document_id uuid NULL REFERENCES public.documents(id) ON DELETE SET NULL,
      target_user_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
      "timestamp" timestamptz NOT NULL DEFAULT date_trunc('milliseconds', clock_timestamp()),
      metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
      previous_hash text NOT NULL,
      entry_hash text NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_audit_logs_seq ON public.audit_logs (seq ASC);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_document ON public.audit_logs (document_id, "timestamp" DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON public.audit_logs (actor_id, "timestamp" DESC);

    CREATE OR REPLACE FUNCTION public.enforce_audit_append_only()
    RETURNS trigger
    LANGUAGE plpgsql
    AS $$
    BEGIN
      RAISE EXCEPTION 'Security violation: audit_logs is strictly append-only (% is prohibited)', TG_OP;
    END;
    $$;

    DROP TRIGGER IF EXISTS trg_audit_no_update ON public.audit_logs;
    CREATE TRIGGER trg_audit_no_update
      BEFORE UPDATE ON public.audit_logs
      FOR EACH ROW
      EXECUTE FUNCTION public.enforce_audit_append_only();

    DROP TRIGGER IF EXISTS trg_audit_no_delete ON public.audit_logs;
    CREATE TRIGGER trg_audit_no_delete
      BEFORE DELETE ON public.audit_logs
      FOR EACH ROW
      EXECUTE FUNCTION public.enforce_audit_append_only();

    DROP TRIGGER IF EXISTS trg_audit_no_truncate ON public.audit_logs;
    CREATE TRIGGER trg_audit_no_truncate
      BEFORE TRUNCATE ON public.audit_logs
      EXECUTE FUNCTION public.enforce_audit_append_only();
  `);
}

export function hashPasswordScrypt(password: string, saltHex?: string): { hash: string; salt: string } {
  const salt = saltHex ?? crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return { hash: derived, salt };
}

export function hashPasswordScryptAsync(
  password: string,
  saltHex?: string
): Promise<{ hash: string; salt: string }> {
  const salt = saltHex ?? crypto.randomBytes(16).toString("hex");
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, derived) => {
      if (err) return reject(err);
      resolve({ hash: derived.toString("hex"), salt });
    });
  });
}

export function verifyPasswordScrypt(password: string, storedHash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(storedHash, "hex");
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

export function verifyPasswordScryptAsync(
  password: string,
  storedHash: string,
  salt: string
): Promise<boolean> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, derived) => {
      if (err) return reject(err);
      const stored = Buffer.from(storedHash, "hex");
      if (derived.length !== stored.length) return resolve(false);
      resolve(crypto.timingSafeEqual(derived, stored));
    });
  });
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken, "utf8").digest("hex");
}

export async function localStoragePut(storagePath: string, data: Buffer): Promise<void> {
  const dir = getLocalStorageDir();
  await fs.mkdir(dir, { recursive: true });
  const safeName = path.basename(storagePath);
  await fs.writeFile(path.join(dir, safeName), data);
}

export async function localStorageGet(storagePath: string): Promise<Buffer> {
  const dir = getLocalStorageDir();
  const safeName = path.basename(storagePath);
  return fs.readFile(path.join(dir, safeName));
}

export async function localStorageDelete(storagePath: string): Promise<void> {
  const dir = getLocalStorageDir();
  const safeName = path.basename(storagePath);
  try {
    await fs.unlink(path.join(dir, safeName));
  } catch {
    // ignore if already absent
  }
}
