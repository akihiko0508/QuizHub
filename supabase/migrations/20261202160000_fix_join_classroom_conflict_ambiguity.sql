
create or replace function public.join_classroom(
    p_verified_user_id uuid,
    p_invite_code text
)
returns table (
    classroom_id uuid,
    classroom_name text,
    joined boolean,
    already_member boolean,
    rate_limited boolean,
    retry_after_seconds integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_window_started_at timestamptz;
    v_attempt_count integer;
    v_classroom_id uuid;
    v_classroom_name text;
    v_rows_inserted integer;
    v_code_hash bytea;
    v_retry_after_seconds integer := 0;
begin
    if coalesce(auth.role(), '') <> 'service_role' then
        raise exception 'Join kelas hanya dapat dipanggil melalui Edge Function'
            using errcode = '42501';
    end if;

    if p_verified_user_id is null or not exists (
        select 1
        from public.profiles as p
        where p.id = p_verified_user_id
    ) then
        raise exception 'Pengguna terverifikasi tidak ditemukan'
            using errcode = '42501';
    end if;

    insert into public.classroom_join_attempts as attempts (
        user_id,
        window_started_at,
        attempt_count
    )
    values (
        p_verified_user_id,
        pg_catalog.statement_timestamp(),
        1
    )
    on conflict (user_id) do update
    set
        window_started_at = case
            when attempts.window_started_at
                <= pg_catalog.statement_timestamp() - interval '15 minutes'
            then pg_catalog.statement_timestamp()
            else attempts.window_started_at
        end,
        attempt_count = case
            when attempts.window_started_at
                <= pg_catalog.statement_timestamp() - interval '15 minutes'
            then 1
            else least(attempts.attempt_count + 1, 11)
        end
    returning attempt_count, window_started_at
    into v_attempt_count, v_window_started_at;

    if v_attempt_count > 10 then
        v_retry_after_seconds := greatest(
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

        return query
            select null::uuid, null::text, false, false, true,
                v_retry_after_seconds;
        return;
    end if;

    if p_invite_code is null
        or pg_catalog.char_length(pg_catalog.btrim(p_invite_code)) <> 64
        or pg_catalog.btrim(p_invite_code) ~ '[^0-9A-Fa-f]' then
        return query
            select null::uuid, null::text, false, false, false, 0;
        return;
    end if;

    v_code_hash := extensions.digest(
        pg_catalog.convert_to(
            pg_catalog.lower(pg_catalog.btrim(p_invite_code)),
            'UTF8'
        ),
        'sha256'
    );

    select c.id, c.name
    into v_classroom_id, v_classroom_name
    from public.classrooms as c
    where c.invite_code_hash = v_code_hash
        and c.status = 'active'
    for share;

    if not found then
        return query
            select null::uuid, null::text, false, false, false, 0;
        return;
    end if;

    insert into public.classroom_members (
        classroom_id,
        user_id,
        role
    )
    values (
        v_classroom_id,
        p_verified_user_id,
        'student'
    )
    on conflict on constraint classroom_members_pkey
    do nothing;

    get diagnostics v_rows_inserted = row_count;

    return query
        select
            v_classroom_id,
            v_classroom_name,
            v_rows_inserted = 1,
            v_rows_inserted = 0,
            false,
            0;
end;
$$;
