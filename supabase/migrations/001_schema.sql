-- ============================================================================
-- TrustVault Migration 001: Core Relational Schema
-- ============================================================================
-- Tables:
--   1. public.profiles
--   2. public.documents
--   3. public.document_shares
--   4. public.audit_logs
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. User Profiles (linked 1:1 to auth.users in Supabase)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY,
  full_name text NOT NULL CHECK (char_length(trim(full_name)) >= 2 AND char_length(full_name) <= 120),
  email text NOT NULL UNIQUE,
  role text NOT NULL DEFAULT 'USER' CHECK (role IN ('USER', 'ADMIN')),
  created_at timestamptz NOT NULL DEFAULT date_trunc('milliseconds', clock_timestamp())
);

CREATE INDEX IF NOT EXISTS idx_profiles_email_lower ON public.profiles (lower(email));

-- 2. Confidential Documents (metadata only; bytes live in private storage)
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

-- 3. Document Sharing Permissions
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

-- Prevent duplicate active sharing records for the same user and document
CREATE UNIQUE INDEX IF NOT EXISTS idx_document_shares_active_unique
  ON public.document_shares (document_id, shared_with_user_id)
  WHERE status = 'ACTIVE';

CREATE INDEX IF NOT EXISTS idx_document_shares_recipient_active
  ON public.document_shares (shared_with_user_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_document_shares_doc_status
  ON public.document_shares (document_id, status);

-- 4. Append-Only Tamper-Evident Audit Logs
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
CREATE INDEX IF NOT EXISTS idx_audit_logs_action_ts ON public.audit_logs (action, "timestamp" DESC);
