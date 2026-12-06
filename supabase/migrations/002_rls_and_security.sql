-- ============================================================================
-- TrustVault Migration 002: RLS Policies, Triggers, & Private Storage Bucket
-- ============================================================================
-- Note: In Supabase hosted environments, profiles.id references auth.users(id).
-- Add foreign key if auth.users exists:
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'users') THEN
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.table_constraints
      WHERE constraint_name = 'profiles_id_auth_fkey' AND table_name = 'profiles'
    ) THEN
      ALTER TABLE public.profiles
        ADD CONSTRAINT profiles_id_auth_fkey
        FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
    END IF;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 1. Prevent Self-Elevation to ADMIN via Profile Updates
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prevent_role_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    -- Only allow role changes when executed by a privileged backend role (service_role/postgres)
    IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin') THEN
      RAISE EXCEPTION 'Forbidden: role changes require trusted server-side administration';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_role_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_role_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_role_escalation();

-- ----------------------------------------------------------------------------
-- 2. Auto-create Profile on Supabase Auth Signup (Always role = 'USER')
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_full_name text;
BEGIN
  v_full_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''),
    split_part(NEW.email, '@', 1)
  );
  INSERT INTO public.profiles (id, full_name, email, role)
  VALUES (NEW.id, left(v_full_name, 120), lower(NEW.email), 'USER')
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'users') THEN
    DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
    CREATE TRIGGER on_auth_user_created
      AFTER INSERT ON auth.users
      FOR EACH ROW
      EXECUTE FUNCTION public.handle_new_auth_user();
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 3. Append-Only Database Triggers on audit_logs (Zero Modification Allowed)
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 4. Row Level Security (RLS) Policies
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Helper for checking ADMIN role without recursive RLS loops
CREATE OR REPLACE FUNCTION public.is_admin(uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = uid AND role = 'ADMIN'
  );
$$;

-- Profiles RLS
DROP POLICY IF EXISTS profiles_select_own_or_admin ON public.profiles;
CREATE POLICY profiles_select_own_or_admin ON public.profiles
  FOR SELECT
  USING (id = auth.uid() OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE
  USING (id = auth.uid())
  WITH CHECK (
    id = auth.uid()
    AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid())
  );

-- Documents RLS (Private by default; owner or active share only; soft-deleted hidden)
DROP POLICY IF EXISTS documents_select_authorized ON public.documents;
CREATE POLICY documents_select_authorized ON public.documents
  FOR SELECT
  USING (
    (
      deleted_at IS NULL
      AND (
        owner_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.document_shares s
          WHERE s.document_id = documents.id
            AND s.shared_with_user_id = auth.uid()
            AND s.status = 'ACTIVE'
        )
      )
    )
    OR public.is_admin(auth.uid())
  );

DROP POLICY IF EXISTS documents_insert_owner ON public.documents;
CREATE POLICY documents_insert_owner ON public.documents
  FOR INSERT
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS documents_update_owner ON public.documents;
CREATE POLICY documents_update_owner ON public.documents
  FOR UPDATE
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS documents_delete_owner ON public.documents;
CREATE POLICY documents_delete_owner ON public.documents
  FOR DELETE
  USING (owner_id = auth.uid());

-- Document Shares RLS
DROP POLICY IF EXISTS shares_select_involved ON public.document_shares;
CREATE POLICY shares_select_involved ON public.document_shares
  FOR SELECT
  USING (
    owner_id = auth.uid()
    OR shared_with_user_id = auth.uid()
    OR public.is_admin(auth.uid())
  );

DROP POLICY IF EXISTS shares_insert_owner ON public.document_shares;
CREATE POLICY shares_insert_owner ON public.document_shares
  FOR INSERT
  WITH CHECK (
    owner_id = auth.uid()
    AND owner_id <> shared_with_user_id
    AND EXISTS (
      SELECT 1 FROM public.documents d
      WHERE d.id = document_id AND d.owner_id = auth.uid() AND d.deleted_at IS NULL
    )
  );

DROP POLICY IF EXISTS shares_update_owner ON public.document_shares;
CREATE POLICY shares_update_owner ON public.document_shares
  FOR UPDATE
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

-- Audit Logs RLS (Read-only for document owners on their docs, or admins globally; NO client writes)
DROP POLICY IF EXISTS audit_select_owner_or_admin ON public.audit_logs;
CREATE POLICY audit_select_owner_or_admin ON public.audit_logs
  FOR SELECT
  USING (
    public.is_admin(auth.uid())
    OR (
      document_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.documents d
        WHERE d.id = audit_logs.document_id
          AND d.owner_id = auth.uid()
      )
    )
    OR (
      document_id IS NULL
      AND actor_id = auth.uid()
      AND action = 'LOGIN'
    )
  );

-- ----------------------------------------------------------------------------
-- 5. Private Supabase Storage Bucket Setup
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'buckets') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit)
    VALUES ('documents', 'documents', false, 10485760)
    ON CONFLICT (id) DO UPDATE SET public = false;
  END IF;
END $$;
