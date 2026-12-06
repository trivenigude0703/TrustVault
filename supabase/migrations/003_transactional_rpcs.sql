-- ============================================================================
-- TrustVault Migration 003: Transactional Security & Hash-Chained Audit RPCs
-- ============================================================================
-- Every mutation + audit log write executes atomically inside a single
-- PostgreSQL transaction with an advisory lock serializing hash-chain appends.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.tv_canonical_jsonb(val jsonb)
RETURNS text
LANGUAGE sql
IMMUTABLE
STRICT
AS $$
  SELECT CASE jsonb_typeof(val)
    WHEN 'object' THEN
      '{' || COALESCE((
        SELECT string_agg(to_json(k)::text || ':' || public.tv_canonical_jsonb(v), ',' ORDER BY k COLLATE "C")
        FROM jsonb_each(val) AS t(k, v)
      ), '') || '}'
    WHEN 'array' THEN
      '[' || COALESCE((
        SELECT string_agg(public.tv_canonical_jsonb(elem), ',' ORDER BY ord)
        FROM jsonb_array_elements(val) WITH ORDINALITY AS t(elem, ord)
      ), '') || ']'
    ELSE val::text
  END;
$$;

CREATE OR REPLACE FUNCTION public.tv_compute_entry_hash(
  p_seq bigint,
  p_id uuid,
  p_actor_id uuid,
  p_action text,
  p_document_id uuid,
  p_target_user_id uuid,
  p_ts timestamptz,
  p_metadata jsonb,
  p_previous_hash text,
  p_hmac_secret text
)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_ts_str text;
  v_payload text;
BEGIN
  v_ts_str := to_char(p_ts AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_payload := concat_ws(
    '|',
    'v1',
    p_seq::text,
    p_id::text,
    COALESCE(p_actor_id::text, ''),
    p_action,
    COALESCE(p_document_id::text, ''),
    COALESCE(p_target_user_id::text, ''),
    v_ts_str,
    public.tv_canonical_jsonb(COALESCE(p_metadata, '{}'::jsonb)),
    p_previous_hash
  );
  RETURN encode(hmac(convert_to(v_payload, 'UTF8'), convert_to(p_hmac_secret, 'UTF8'), 'sha256'), 'hex');
END;
$$;

CREATE OR REPLACE FUNCTION public.tv_append_audit_internal(
  p_actor_id uuid,
  p_action text,
  p_document_id uuid,
  p_target_user_id uuid,
  p_metadata jsonb,
  p_hmac_secret text
)
RETURNS public.audit_logs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prev_hash text;
  v_id uuid := gen_random_uuid();
  v_ts timestamptz := date_trunc('milliseconds', clock_timestamp());
  v_seq bigint;
  v_entry_hash text;
  v_row public.audit_logs;
BEGIN
  IF p_hmac_secret IS NULL OR char_length(p_hmac_secret) < 16 THEN
    RAISE EXCEPTION 'Audit HMAC secret is missing or invalid';
  END IF;

  -- Serialize concurrent audit appends so the hash chain can never fork
  PERFORM pg_advisory_xact_lock(7391042);

  SELECT entry_hash
    INTO v_prev_hash
    FROM public.audit_logs
    ORDER BY seq DESC
    LIMIT 1;

  IF v_prev_hash IS NULL THEN
    v_prev_hash := repeat('0', 64);
  END IF;

  -- Reserve identity value by inserting with placeholder then? Wait: BEFORE UPDATE trigger forbids updates!
  -- Instead, read nextval of identity sequence or use a dedicated seq-less pre-allocation via pg_get_serial_sequence!
  SELECT nextval(pg_get_serial_sequence('public.audit_logs', 'seq')) INTO v_seq;

  v_entry_hash := public.tv_compute_entry_hash(
    v_seq,
    v_id,
    p_actor_id,
    p_action,
    p_document_id,
    p_target_user_id,
    v_ts,
    COALESCE(p_metadata, '{}'::jsonb),
    v_prev_hash,
    p_hmac_secret
  );

  INSERT INTO public.audit_logs (
    id, seq, actor_id, action, document_id, target_user_id, "timestamp", metadata, previous_hash, entry_hash
  )
  OVERRIDING SYSTEM VALUE
  VALUES (
    v_id, v_seq, p_actor_id, p_action, p_document_id, p_target_user_id, v_ts, COALESCE(p_metadata, '{}'::jsonb), v_prev_hash, v_entry_hash
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

-- Transactional: Upload Document + UPLOAD Audit
CREATE OR REPLACE FUNCTION public.tv_create_document_with_audit(
  p_owner_id uuid,
  p_filename text,
  p_storage_path text,
  p_mime_type text,
  p_file_size bigint,
  p_sha256 text,
  p_metadata jsonb,
  p_hmac_secret text
)
RETURNS public.documents
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_doc public.documents;
BEGIN
  INSERT INTO public.documents (owner_id, original_filename, storage_path, mime_type, file_size, sha256_checksum)
  VALUES (p_owner_id, p_filename, p_storage_path, p_mime_type, p_file_size, p_sha256)
  RETURNING * INTO v_doc;

  PERFORM public.tv_append_audit_internal(
    p_owner_id,
    'UPLOAD',
    v_doc.id,
    NULL,
    COALESCE(p_metadata, '{}'::jsonb) || jsonb_build_object(
      'filename', p_filename,
      'mime_type', p_mime_type,
      'file_size', p_file_size
    ),
    p_hmac_secret
  );

  RETURN v_doc;
END;
$$;

-- Transactional: Share / Update Share Permission + SHARE Audit
CREATE OR REPLACE FUNCTION public.tv_share_document_with_audit(
  p_actor_id uuid,
  p_document_id uuid,
  p_target_user_id uuid,
  p_permission text,
  p_metadata jsonb,
  p_hmac_secret text
)
RETURNS public.document_shares
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_doc public.documents;
  v_actor_role text;
  v_share public.document_shares;
BEGIN
  SELECT role INTO v_actor_role FROM public.profiles WHERE id = p_actor_id;
  SELECT * INTO v_doc FROM public.documents WHERE id = p_document_id AND deleted_at IS NULL FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND';
  END IF;

  IF v_doc.owner_id <> p_actor_id AND v_actor_role IS DISTINCT FROM 'ADMIN' THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;

  IF v_doc.owner_id = p_target_user_id THEN
    RAISE EXCEPTION 'SELF_SHARE_FORBIDDEN';
  END IF;

  SELECT * INTO v_share
  FROM public.document_shares
  WHERE document_id = p_document_id AND shared_with_user_id = p_target_user_id AND status = 'ACTIVE'
  FOR UPDATE;

  IF FOUND THEN
    UPDATE public.document_shares
    SET permission = p_permission
    WHERE id = v_share.id
    RETURNING * INTO v_share;
  ELSE
    INSERT INTO public.document_shares (document_id, owner_id, shared_with_user_id, permission, status)
    VALUES (p_document_id, v_doc.owner_id, p_target_user_id, p_permission, 'ACTIVE')
    RETURNING * INTO v_share;
  END IF;

  PERFORM public.tv_append_audit_internal(
    p_actor_id,
    'SHARE',
    p_document_id,
    p_target_user_id,
    COALESCE(p_metadata, '{}'::jsonb) || jsonb_build_object(
      'filename', v_doc.original_filename,
      'permission', p_permission
    ),
    p_hmac_secret
  );

  RETURN v_share;
END;
$$;

-- Transactional: Immediate Revocation + REVOKE Audit
CREATE OR REPLACE FUNCTION public.tv_revoke_share_with_audit(
  p_actor_id uuid,
  p_document_id uuid,
  p_target_user_id uuid,
  p_metadata jsonb,
  p_hmac_secret text
)
RETURNS public.document_shares
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_doc public.documents;
  v_actor_role text;
  v_share public.document_shares;
BEGIN
  SELECT role INTO v_actor_role FROM public.profiles WHERE id = p_actor_id;
  SELECT * INTO v_doc FROM public.documents WHERE id = p_document_id AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND';
  END IF;

  IF v_doc.owner_id <> p_actor_id AND v_actor_role IS DISTINCT FROM 'ADMIN' THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;

  UPDATE public.document_shares
  SET status = 'REVOKED',
      revoked_at = date_trunc('milliseconds', clock_timestamp())
  WHERE document_id = p_document_id
    AND shared_with_user_id = p_target_user_id
    AND status = 'ACTIVE'
  RETURNING * INTO v_share;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SHARE_NOT_FOUND';
  END IF;

  PERFORM public.tv_append_audit_internal(
    p_actor_id,
    'REVOKE',
    p_document_id,
    p_target_user_id,
    COALESCE(p_metadata, '{}'::jsonb) || jsonb_build_object(
      'filename', v_doc.original_filename
    ),
    p_hmac_secret
  );

  RETURN v_share;
END;
$$;

-- Transactional: Delete Document (Soft-delete + Revoke all active shares + DELETE Audit)
CREATE OR REPLACE FUNCTION public.tv_delete_document_with_audit(
  p_actor_id uuid,
  p_document_id uuid,
  p_metadata jsonb,
  p_hmac_secret text
)
RETURNS public.documents
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_doc public.documents;
  v_actor_role text;
BEGIN
  SELECT role INTO v_actor_role FROM public.profiles WHERE id = p_actor_id;
  SELECT * INTO v_doc FROM public.documents WHERE id = p_document_id AND deleted_at IS NULL FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND';
  END IF;

  IF v_doc.owner_id <> p_actor_id AND v_actor_role IS DISTINCT FROM 'ADMIN' THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;

  UPDATE public.document_shares
  SET status = 'REVOKED',
      revoked_at = date_trunc('milliseconds', clock_timestamp())
  WHERE document_id = p_document_id AND status = 'ACTIVE';

  UPDATE public.documents
  SET deleted_at = date_trunc('milliseconds', clock_timestamp()),
      updated_at = date_trunc('milliseconds', clock_timestamp())
  WHERE id = p_document_id
  RETURNING * INTO v_doc;

  PERFORM public.tv_append_audit_internal(
    p_actor_id,
    'DELETE',
    p_document_id,
    NULL,
    COALESCE(p_metadata, '{}'::jsonb) || jsonb_build_object(
      'filename', v_doc.original_filename
    ),
    p_hmac_secret
  );

  RETURN v_doc;
END;
$$;

-- Restrict RPC execution strictly to service_role
REVOKE ALL ON FUNCTION public.tv_canonical_jsonb(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.tv_compute_entry_hash(bigint, uuid, uuid, text, uuid, uuid, timestamptz, jsonb, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.tv_append_audit_internal(uuid, text, uuid, uuid, jsonb, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.tv_create_document_with_audit(uuid, text, text, text, bigint, text, jsonb, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.tv_share_document_with_audit(uuid, uuid, uuid, text, jsonb, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.tv_revoke_share_with_audit(uuid, uuid, uuid, jsonb, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.tv_delete_document_with_audit(uuid, uuid, jsonb, text) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.tv_append_audit_internal(uuid, text, uuid, uuid, jsonb, text) TO service_role;
    GRANT EXECUTE ON FUNCTION public.tv_create_document_with_audit(uuid, text, text, text, bigint, text, jsonb, text) TO service_role;
    GRANT EXECUTE ON FUNCTION public.tv_share_document_with_audit(uuid, uuid, uuid, text, jsonb, text) TO service_role;
    GRANT EXECUTE ON FUNCTION public.tv_revoke_share_with_audit(uuid, uuid, uuid, jsonb, text) TO service_role;
    GRANT EXECUTE ON FUNCTION public.tv_delete_document_with_audit(uuid, uuid, jsonb, text) TO service_role;
  END IF;
END $$;
