-- MVP six-digit classroom invite codes.
-- Requires the classrooms schema and pgcrypto setup from the earlier migration.
-- SHA-256 is used without Vault/HMAC; this is intended for limited staging tests.

CREATE OR REPLACE FUNCTION public.create_classroom(
    p_name text,
    p_description text DEFAULT ''
)
RETURNS TABLE (
    classroom_id uuid,
    invite_code text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid := auth.uid();
    v_classroom_id uuid;
    v_invite_code text;
    v_code_hash bytea;
    v_random_bytes bytea;
    v_random_value bigint;
    v_attempt integer;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Pengguna harus login'
            USING ERRCODE = '42501';
    END IF;

    IF p_name IS NULL
        OR pg_catalog.char_length(pg_catalog.btrim(p_name)) NOT BETWEEN 2 AND 100 THEN
        RAISE EXCEPTION 'Nama kelas harus terdiri dari 2 sampai 100 karakter'
            USING ERRCODE = '22023';
    END IF;

    IF pg_catalog.char_length(COALESCE(p_description, '')) > 2000 THEN
        RAISE EXCEPTION 'Deskripsi kelas maksimal 2000 karakter'
            USING ERRCODE = '22023';
    END IF;

    PERFORM pg_catalog.pg_advisory_xact_lock(17491, 62026);

    FOR v_attempt IN 1..100 LOOP
        v_random_bytes := extensions.gen_random_bytes(4);

        v_random_value :=
              pg_catalog.get_byte(v_random_bytes, 0)::bigint * 16777216
            + pg_catalog.get_byte(v_random_bytes, 1)::bigint * 65536
            + pg_catalog.get_byte(v_random_bytes, 2)::bigint * 256
            + pg_catalog.get_byte(v_random_bytes, 3)::bigint;

        IF v_random_value >= 4294000000 THEN
            CONTINUE;
        END IF;

        v_invite_code := pg_catalog.lpad(
            (v_random_value % 1000000)::text,
            6,
            '0'
        );
        v_code_hash := extensions.digest(
            pg_catalog.convert_to(v_invite_code, 'UTF8'),
            'sha256'
        );

        IF NOT EXISTS (
            SELECT 1
            FROM public.classrooms AS c
            WHERE c.invite_code_hash = v_code_hash
        ) THEN
            EXIT;
        END IF;

        v_invite_code := NULL;
    END LOOP;

    IF v_invite_code IS NULL THEN
        RAISE EXCEPTION 'Gagal membuat kode undangan unik. Coba lagi.'
            USING ERRCODE = '54000';
    END IF;

    INSERT INTO public.classrooms (
        owner_id,
        name,
        description,
        invite_code_hash
    )
    VALUES (
        v_user_id,
        pg_catalog.btrim(p_name),
        COALESCE(p_description, ''),
        v_code_hash
    )
    RETURNING id INTO v_classroom_id;

    INSERT INTO public.classroom_members (
        classroom_id,
        user_id,
        role
    )
    VALUES (
        v_classroom_id,
        v_user_id,
        'teacher'
    );

    RETURN QUERY
        SELECT v_classroom_id, v_invite_code;
END;
$$;

ALTER FUNCTION public.create_classroom(text, text)
    OWNER TO postgres;

REVOKE ALL ON FUNCTION public.create_classroom(text, text)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_classroom(text, text)
    TO authenticated;


CREATE OR REPLACE FUNCTION public.rotate_classroom_invite_code(
    p_classroom_id uuid
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid := auth.uid();
    v_owner_id uuid;
    v_status text;
    v_invite_code text;
    v_code_hash bytea;
    v_random_bytes bytea;
    v_random_value bigint;
    v_attempt integer;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Pengguna harus login'
            USING ERRCODE = '42501';
    END IF;

    SELECT c.owner_id, c.status
    INTO v_owner_id, v_status
    FROM public.classrooms AS c
    WHERE c.id = p_classroom_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Kelas tidak ditemukan'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_owner_id <> v_user_id THEN
        RAISE EXCEPTION 'Hanya pemilik kelas yang dapat mengganti kode'
            USING ERRCODE = '42501';
    END IF;

    IF v_status <> 'active' THEN
        RAISE EXCEPTION 'Kelas tidak aktif'
            USING ERRCODE = '55000';
    END IF;

    PERFORM pg_catalog.pg_advisory_xact_lock(17491, 62026);

    FOR v_attempt IN 1..100 LOOP
        v_random_bytes := extensions.gen_random_bytes(4);

        v_random_value :=
              pg_catalog.get_byte(v_random_bytes, 0)::bigint * 16777216
            + pg_catalog.get_byte(v_random_bytes, 1)::bigint * 65536
            + pg_catalog.get_byte(v_random_bytes, 2)::bigint * 256
            + pg_catalog.get_byte(v_random_bytes, 3)::bigint;

        IF v_random_value >= 4294000000 THEN
            CONTINUE;
        END IF;

        v_invite_code := pg_catalog.lpad(
            (v_random_value % 1000000)::text,
            6,
            '0'
        );
        v_code_hash := extensions.digest(
            pg_catalog.convert_to(v_invite_code, 'UTF8'),
            'sha256'
        );

        IF NOT EXISTS (
            SELECT 1
            FROM public.classrooms AS c
            WHERE c.invite_code_hash = v_code_hash
              AND c.id <> p_classroom_id
        ) THEN
            EXIT;
        END IF;

        v_invite_code := NULL;
    END LOOP;

    IF v_invite_code IS NULL THEN
        RAISE EXCEPTION 'Gagal membuat kode undangan unik. Coba lagi.'
            USING ERRCODE = '54000';
    END IF;

    UPDATE public.classrooms AS c
    SET
        invite_code_hash = v_code_hash,
        updated_at = pg_catalog.statement_timestamp()
    WHERE c.id = p_classroom_id;

    RETURN v_invite_code;
END;
$$;

ALTER FUNCTION public.rotate_classroom_invite_code(uuid)
    OWNER TO postgres;

REVOKE ALL ON FUNCTION public.rotate_classroom_invite_code(uuid)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.rotate_classroom_invite_code(uuid)
    TO authenticated;


CREATE OR REPLACE FUNCTION public.join_classroom(
    p_verified_user_id uuid,
    p_invite_code text
)
RETURNS TABLE (
    classroom_id uuid,
    classroom_name text,
    joined boolean,
    already_member boolean,
    rate_limited boolean,
    retry_after_seconds integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_window_started_at timestamptz;
    v_attempt_count integer;
    v_classroom_id uuid;
    v_classroom_name text;
    v_rows_inserted integer;
    v_code_hash bytea;
    v_retry_after_seconds integer := 0;
    v_normalized_code text;
BEGIN
    IF COALESCE(auth.role(), '') <> 'service_role' THEN
        RAISE EXCEPTION 'Join kelas hanya dapat dipanggil melalui Edge Function'
            USING ERRCODE = '42501';
    END IF;

    IF p_verified_user_id IS NULL OR NOT EXISTS (
        SELECT 1
        FROM public.profiles AS p
        WHERE p.id = p_verified_user_id
    ) THEN
        RAISE EXCEPTION 'Pengguna terverifikasi tidak ditemukan'
            USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.classroom_join_attempts AS attempts (
        user_id,
        window_started_at,
        attempt_count
    )
    VALUES (
        p_verified_user_id,
        pg_catalog.statement_timestamp(),
        1
    )
    ON CONFLICT (user_id) DO UPDATE
    SET
        window_started_at = CASE
            WHEN attempts.window_started_at
                <= pg_catalog.statement_timestamp() - interval '15 minutes'
            THEN pg_catalog.statement_timestamp()
            ELSE attempts.window_started_at
        END,
        attempt_count = CASE
            WHEN attempts.window_started_at
                <= pg_catalog.statement_timestamp() - interval '15 minutes'
            THEN 1
            WHEN attempts.attempt_count < 11
            THEN attempts.attempt_count + 1
            ELSE 11
        END
    RETURNING attempt_count, window_started_at
    INTO v_attempt_count, v_window_started_at;

    IF v_attempt_count > 10 THEN
        v_retry_after_seconds := GREATEST(
            1,
            pg_catalog.ceil(
                pg_catalog.date_part(
                    'epoch',
                    v_window_started_at
                        + interval '15 minutes'
                        - pg_catalog.statement_timestamp()
                )
            )::integer
        );

        RETURN QUERY
            SELECT NULL::uuid, NULL::text, false, false, true,
                v_retry_after_seconds;
        RETURN;
    END IF;

    v_normalized_code := pg_catalog.btrim(p_invite_code);

    IF v_normalized_code IS NULL
        OR v_normalized_code !~ '^[0-9]{6}$' THEN
        RETURN QUERY
            SELECT NULL::uuid, NULL::text, false, false, false, 0;
        RETURN;
    END IF;

    v_code_hash := extensions.digest(
        pg_catalog.convert_to(v_normalized_code, 'UTF8'),
        'sha256'
    );

    SELECT c.id, c.name
    INTO v_classroom_id, v_classroom_name
    FROM public.classrooms AS c
    WHERE c.invite_code_hash = v_code_hash
      AND c.status = 'active'
    FOR SHARE;

    IF NOT FOUND THEN
        RETURN QUERY
            SELECT NULL::uuid, NULL::text, false, false, false, 0;
        RETURN;
    END IF;

    INSERT INTO public.classroom_members (
        classroom_id,
        user_id,
        role
    )
    VALUES (
        v_classroom_id,
        p_verified_user_id,
        'student'
    )
    ON CONFLICT ON CONSTRAINT classroom_members_pkey
    DO NOTHING;

    GET DIAGNOSTICS v_rows_inserted = ROW_COUNT;

    RETURN QUERY
        SELECT
            v_classroom_id,
            v_classroom_name,
            v_rows_inserted = 1,
            v_rows_inserted = 0,
            false,
            0;
END;
$$;

ALTER FUNCTION public.join_classroom(uuid, text)
    OWNER TO postgres;

REVOKE ALL ON FUNCTION public.join_classroom(uuid, text)
    FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.join_classroom(uuid, text)
    TO service_role;
