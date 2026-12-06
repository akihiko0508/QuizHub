create schema if not exists extensions;

create extension if not exists pgcrypto with schema extensions;

-- CREATE EXTENSION IF NOT EXISTS tidak memindahkan extension yang sudah
-- terpasang. pgcrypto relocatable; pindahkan agar extensions.digest tersedia
-- pada schema yang dipakai fungsi di bawah.
do $$
declare
    v_extension_schema name;
begin
    select n.nspname
    into v_extension_schema
    from pg_catalog.pg_extension as e
    join pg_catalog.pg_namespace as n
        on n.oid = e.extnamespace
    where e.extname = 'pgcrypto';

    if v_extension_schema is null then
        raise exception 'Extension pgcrypto tidak tersedia';
    end if;

    if v_extension_schema <> 'extensions' then
        execute 'alter extension pgcrypto set schema extensions';
    end if;

    if pg_catalog.to_regprocedure('extensions.digest(bytea,text)') is null
        or pg_catalog.to_regprocedure('extensions.gen_random_bytes(integer)') is null then
        raise exception
            'pgcrypto tidak menyediakan extensions.digest dan extensions.gen_random_bytes';
    end if;
end;
$$;


create table public.classrooms (
    id uuid primary key default pg_catalog.gen_random_uuid(),
    owner_id uuid not null
        references public.profiles (id) on delete restrict,
    name text not null
        check (pg_catalog.char_length(pg_catalog.btrim(name)) between 2 and 100),
    description text not null default ''
        check (pg_catalog.char_length(description) <= 2000),
    image_path text,
    invite_code_hash bytea not null unique
        check (pg_catalog.octet_length(invite_code_hash) = 32),
    status text not null default 'active'
        check (status in ('active', 'deleting')),
    created_at timestamptz not null default pg_catalog.now(),
    updated_at timestamptz not null default pg_catalog.now(),
    constraint classrooms_image_path_check check (
        image_path is null
        or (
            image_path !~ '[[:cntrl:]]'
            and pg_catalog.char_length(image_path) <= 256
            and pg_catalog.lower(image_path) ~ (
                '^' || id::text
                || '/[a-z0-9][a-z0-9._-]{0,127}[.](jpg|jpeg|png|webp)$'
            )
        )
    )
);

create table public.classroom_members (
    classroom_id uuid not null
        references public.classrooms (id) on delete cascade,
    user_id uuid not null
        references public.profiles (id) on delete cascade,
    role text not null
        check (role in ('teacher', 'student')),
    joined_at timestamptz not null default pg_catalog.now(),
    primary key (classroom_id, user_id)
);

create index classrooms_owner_id_idx
    on public.classrooms (owner_id);

create index classroom_members_user_class_idx
    on public.classroom_members (user_id, classroom_id);

create index classroom_members_teacher_idx
    on public.classroom_members (classroom_id, user_id)
    where role = 'teacher';


-- Percobaan join dihitung per akun terverifikasi yang diberikan Edge Function.
-- Tabel ini tidak memiliki akses langsung untuk anon/authenticated.
create table public.classroom_join_attempts (
    user_id uuid primary key
        references public.profiles (id) on delete cascade,
    window_started_at timestamptz not null,
    attempt_count integer not null
        check (attempt_count between 1 and 11)
);


-- Outbox untuk penghapusan Storage. Job tetap ada sampai worker melaporkan
-- bahwa seluruh objek di folder kelas telah dihapus.
create table public.classroom_storage_cleanup_jobs (
    id uuid primary key default pg_catalog.gen_random_uuid(),
    classroom_id uuid not null unique,
    folder_path text not null,
    attempt_count integer not null default 0
        check (attempt_count >= 0),
    next_attempt_at timestamptz not null default pg_catalog.now(),
    lease_until timestamptz,
    lease_token uuid,
    last_error text,
    created_at timestamptz not null default pg_catalog.now(),
    constraint classroom_storage_cleanup_folder_check
        check (folder_path = classroom_id::text)
);


alter table public.classrooms enable row level security;
alter table public.classroom_members enable row level security;
alter table public.classroom_join_attempts enable row level security;
alter table public.classroom_storage_cleanup_jobs enable row level security;


revoke all on table public.classrooms
    from public, anon, authenticated;
revoke all on table public.classroom_members
    from public, anon, authenticated;
revoke all on table public.classroom_join_attempts
    from public, anon, authenticated;
revoke all on table public.classroom_storage_cleanup_jobs
    from public, anon, authenticated, service_role;


grant select (id, name, description, image_path, created_at, updated_at)
    on public.classrooms to authenticated;

grant update (name, description, image_path)
    on public.classrooms to authenticated;

grant select (classroom_id, user_id, role, joined_at)
    on public.classroom_members to authenticated;


create policy "Active classrooms are readable by members"
    on public.classrooms
    for select
    to authenticated
    using (
        status = 'active'
        and exists (
            select 1
            from public.classroom_members as m
            where m.classroom_id = id
                and m.user_id = (select auth.uid())
        )
    );

create policy "Teachers can update active classroom details"
    on public.classrooms
    for update
    to authenticated
    using (
        status = 'active'
        and exists (
            select 1
            from public.classroom_members as m
            where m.classroom_id = id
                and m.user_id = (select auth.uid())
                and m.role = 'teacher'
        )
    )
    with check (
        status = 'active'
        and exists (
            select 1
            from public.classroom_members as m
            where m.classroom_id = id
                and m.user_id = (select auth.uid())
                and m.role = 'teacher'
        )
    );

create policy "Members can read their own active membership"
    on public.classroom_members
    for select
    to authenticated
    using (
        user_id = (select auth.uid())
        and exists (
            select 1
            from public.classrooms as c
            where c.id = classroom_id
                and c.status = 'active'
        )
    );


create function public.set_classroom_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    new.updated_at = pg_catalog.now();
    return new;
end;
$$;

revoke all on function public.set_classroom_updated_at()
    from public, anon, authenticated;

create trigger on_classroom_updated
    before update on public.classrooms
    for each row
    execute function public.set_classroom_updated_at();


-- Deferred constraint triggers memeriksa keadaan akhir transaksi. Dengan
-- demikian create dan transfer dapat membuat beberapa perubahan atomik,
-- tetapi transaksi tidak dapat meninggalkan owner tanpa membership teacher.
create function public.assert_classroom_owner_is_teacher()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_classroom_ids uuid[];
    v_classroom_id uuid;
    v_owner_id uuid;
begin
    if tg_table_name = 'classrooms' then
        if tg_op = 'DELETE' then
            v_classroom_ids := array[old.id];
        else
            v_classroom_ids := array[new.id];
        end if;
    elsif tg_op = 'INSERT' then
        v_classroom_ids := array[new.classroom_id];
    elsif tg_op = 'DELETE' then
        v_classroom_ids := array[old.classroom_id];
    else
        v_classroom_ids := array[old.classroom_id, new.classroom_id];
    end if;

    foreach v_classroom_id in array v_classroom_ids
    loop
        select c.owner_id
        into v_owner_id
        from public.classrooms as c
        where c.id = v_classroom_id;

        -- Penghapusan kelas yang memang telah selesai tidak lagi memiliki parent
        -- yang perlu diperiksa.
        if found and not exists (
            select 1
            from public.classroom_members as m
            where m.classroom_id = v_classroom_id
                and m.user_id = v_owner_id
                and m.role = 'teacher'
        ) then
            raise exception
                'Owner kelas harus menjadi anggota kelas dengan role teacher'
                using errcode = '23514';
        end if;
    end loop;

    return null;
end;
$$;

revoke all on function public.assert_classroom_owner_is_teacher()
    from public, anon, authenticated;

create constraint trigger classrooms_owner_membership_check
    after insert or update or delete on public.classrooms
    deferrable initially deferred
    for each row
    execute function public.assert_classroom_owner_is_teacher();

create constraint trigger classroom_members_owner_check
    after insert or update or delete on public.classroom_members
    deferrable initially deferred
    for each row
    execute function public.assert_classroom_owner_is_teacher();


create function public.create_classroom(
    p_name text,
    p_description text default ''
)
returns table (classroom_id uuid, invite_code text)
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_classroom_id uuid;
    v_invite_code text;
    v_invite_code_hash bytea;
begin
    if v_user_id is null then
        raise exception 'Autentikasi diperlukan' using errcode = '42501';
    end if;

    if p_name is null
        or pg_catalog.char_length(pg_catalog.btrim(p_name)) not between 2 and 100 then
        raise exception 'Nama kelas harus terdiri dari 2 sampai 100 karakter';
    end if;

    if pg_catalog.char_length(coalesce(p_description, '')) > 2000 then
        raise exception 'Deskripsi kelas terlalu panjang';
    end if;

    -- Kode berisi 256 bit acak. Hash saja yang disimpan di database.
    v_invite_code := pg_catalog.encode(
        extensions.gen_random_bytes(32),
        'hex'
    );

    v_invite_code_hash := extensions.digest(
        pg_catalog.convert_to(v_invite_code, 'UTF8'),
        'sha256'
    );

    insert into public.classrooms (
        owner_id,
        name,
        description,
        invite_code_hash
    )
    values (
        v_user_id,
        pg_catalog.btrim(p_name),
        coalesce(p_description, ''),
        v_invite_code_hash
    )
    returning id into v_classroom_id;

    insert into public.classroom_members (classroom_id, user_id, role)
    values (v_classroom_id, v_user_id, 'teacher');

    -- Plaintext hanya diberikan satu kali pada saat pembuatan.
    return query select v_classroom_id, v_invite_code;
end;
$$;


-- RPC ini hanya boleh dipanggil Edge Function tepercaya. Edge Function wajib
-- memverifikasi access token pengguna dengan Supabase Auth, menerapkan rate
-- limit IP, lalu meneruskan user ID hasil verifikasi. Client tidak dapat
-- memanggil fungsi ini dengan role authenticated.
create function public.join_classroom(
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

    -- Upsert atomik: maksimum 10 percobaan per akun setiap 15 menit.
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
        -- Kode salah tidak mengungkap nama atau ID kelas.
        return query
            select null::uuid, null::text, false, false, false, 0;
        return;
    end if;

    insert into public.classroom_members (classroom_id, user_id, role)
    values (v_classroom_id, p_verified_user_id, 'student')
    on conflict (classroom_id, user_id) do nothing;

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


create function public.leave_classroom(p_classroom_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_owner_id uuid;
    v_rows_deleted integer;
begin
    if v_user_id is null then
        raise exception 'Autentikasi diperlukan' using errcode = '42501';
    end if;

    select c.owner_id
    into v_owner_id
    from public.classrooms as c
    where c.id = p_classroom_id
        and c.status = 'active'
    for update;

    if not found then
        raise exception 'Kelas tidak ditemukan';
    end if;

    if v_owner_id = v_user_id then
        raise exception 'Owner harus mentransfer kepemilikan sebelum keluar';
    end if;

    delete from public.classroom_members as m
    where m.classroom_id = p_classroom_id
        and m.user_id = v_user_id;

    get diagnostics v_rows_deleted = row_count;

    if v_rows_deleted = 0 then
        raise exception 'Keanggotaan kelas tidak ditemukan';
    end if;
end;
$$;


create function public.list_classroom_members(p_classroom_id uuid)
returns table (
    member_user_id uuid,
    display_name text,
    avatar_url text,
    member_role text,
    joined_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
begin
    if v_user_id is null or not exists (
        select 1
        from public.classroom_members as m
        join public.classrooms as c
            on c.id = m.classroom_id
        where m.classroom_id = p_classroom_id
            and m.user_id = v_user_id
            and m.role = 'teacher'
            and c.status = 'active'
    ) then
        raise exception 'Akses teacher kelas aktif diperlukan'
            using errcode = '42501';
    end if;

    return query
        select m.user_id, p.display_name, p.avatar_url, m.role, m.joined_at
        from public.classroom_members as m
        join public.profiles as p
            on p.id = m.user_id
        where m.classroom_id = p_classroom_id
        order by m.joined_at, m.user_id;
end;
$$;


create function public.remove_classroom_member(
    p_classroom_id uuid,
    p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_actor uuid := auth.uid();
    v_owner_id uuid;
    v_target_role text;
begin
    if v_actor is null then
        raise exception 'Autentikasi diperlukan' using errcode = '42501';
    end if;

    select c.owner_id
    into v_owner_id
    from public.classrooms as c
    where c.id = p_classroom_id
        and c.status = 'active'
    for update;

    if not found then
        raise exception 'Kelas tidak ditemukan';
    end if;

    if v_actor <> v_owner_id and not exists (
        select 1
        from public.classroom_members as m
        where m.classroom_id = p_classroom_id
            and m.user_id = v_actor
            and m.role = 'teacher'
    ) then
        raise exception 'Akses teacher diperlukan' using errcode = '42501';
    end if;

    select m.role
    into v_target_role
    from public.classroom_members as m
    where m.classroom_id = p_classroom_id
        and m.user_id = p_user_id
    for update;

    if not found then
        raise exception 'Anggota tidak ditemukan';
    end if;

    if p_user_id = v_owner_id then
        raise exception 'Owner tidak dapat dikeluarkan';
    end if;

    if v_target_role = 'teacher' and v_actor <> v_owner_id then
        raise exception 'Teacher hanya dapat dikeluarkan oleh owner'
            using errcode = '42501';
    end if;

    delete from public.classroom_members as m
    where m.classroom_id = p_classroom_id
        and m.user_id = p_user_id;
end;
$$;


create function public.set_classroom_member_role(
    p_classroom_id uuid,
    p_user_id uuid,
    p_role text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_actor uuid := auth.uid();
    v_owner_id uuid;
    v_rows_updated integer;
begin
    if v_actor is null then
        raise exception 'Autentikasi diperlukan' using errcode = '42501';
    end if;

    select c.owner_id
    into v_owner_id
    from public.classrooms as c
    where c.id = p_classroom_id
        and c.status = 'active'
    for update;

    if not found then
        raise exception 'Kelas tidak ditemukan';
    end if;

    if v_actor <> v_owner_id then
        raise exception 'Hanya owner yang dapat mengubah role'
            using errcode = '42501';
    end if;

    if p_role is null or p_role not in ('teacher', 'student') then
        raise exception 'Role tidak valid';
    end if;

    if p_user_id = v_owner_id then
        raise exception 'Role owner tidak dapat diubah';
    end if;

    update public.classroom_members as m
    set role = p_role
    where m.classroom_id = p_classroom_id
        and m.user_id = p_user_id;

    get diagnostics v_rows_updated = row_count;

    if v_rows_updated = 0 then
        raise exception 'Anggota tidak ditemukan';
    end if;
end;
$$;


create function public.transfer_classroom_ownership(
    p_classroom_id uuid,
    p_new_owner_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_actor uuid := auth.uid();
    v_owner_id uuid;
    v_rows_updated integer;
begin
    if v_actor is null then
        raise exception 'Autentikasi diperlukan' using errcode = '42501';
    end if;

    select c.owner_id
    into v_owner_id
    from public.classrooms as c
    where c.id = p_classroom_id
        and c.status = 'active'
    for update;

    if not found then
        raise exception 'Kelas tidak ditemukan';
    end if;

    if v_actor <> v_owner_id then
        raise exception 'Hanya owner saat ini yang dapat mentransfer kepemilikan'
            using errcode = '42501';
    end if;

    if p_new_owner_id is null or p_new_owner_id = v_owner_id then
        raise exception 'Penerima transfer tidak valid';
    end if;

    perform 1
    from public.classroom_members as m
    where m.classroom_id = p_classroom_id
        and m.user_id = p_new_owner_id
    for update;

    if not found then
        raise exception 'Penerima harus sudah menjadi anggota kelas';
    end if;

    update public.classroom_members as m
    set role = 'teacher'
    where m.classroom_id = p_classroom_id
        and m.user_id in (v_owner_id, p_new_owner_id);

    get diagnostics v_rows_updated = row_count;

    if v_rows_updated <> 2 then
        raise exception 'Keanggotaan owner atau penerima tidak valid';
    end if;

    update public.classrooms as c
    set owner_id = p_new_owner_id
    where c.id = p_classroom_id;
end;
$$;


create function public.rotate_classroom_invite_code(p_classroom_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_owner_id uuid;
    v_invite_code text;
begin
    if v_user_id is null then
        raise exception 'Autentikasi diperlukan' using errcode = '42501';
    end if;

    select c.owner_id
    into v_owner_id
    from public.classrooms as c
    where c.id = p_classroom_id
        and c.status = 'active'
    for update;

    if not found then
        raise exception 'Kelas tidak ditemukan';
    end if;

    if v_owner_id <> v_user_id then
        raise exception 'Hanya owner yang dapat merotasi kode'
            using errcode = '42501';
    end if;

    v_invite_code := pg_catalog.encode(
        extensions.gen_random_bytes(32),
        'hex'
    );

    update public.classrooms as c
    set invite_code_hash = extensions.digest(
        pg_catalog.convert_to(v_invite_code, 'UTF8'),
        'sha256'
    )
    where c.id = p_classroom_id;

    return v_invite_code;
end;
$$;


-- Ini hanya meminta penghapusan. Kelas tetap tersimpan dengan status deleting
-- sampai worker berhasil menghapus semua objek Storage dan memanggil
-- complete_classroom_deletion.
create function public.delete_classroom(p_classroom_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_owner_id uuid;
    v_status text;
begin
    if v_user_id is null then
        raise exception 'Autentikasi diperlukan' using errcode = '42501';
    end if;

    select c.owner_id, c.status
    into v_owner_id, v_status
    from public.classrooms as c
    where c.id = p_classroom_id
    for update;

    if not found then
        raise exception 'Kelas tidak ditemukan';
    end if;

    if v_owner_id <> v_user_id then
        raise exception 'Hanya owner yang dapat menghapus kelas'
            using errcode = '42501';
    end if;

    if v_status = 'active' then
        update public.classrooms as c
        set status = 'deleting'
        where c.id = p_classroom_id;
    end if;

    insert into public.classroom_storage_cleanup_jobs (
        classroom_id,
        folder_path
    )
    values (p_classroom_id, p_classroom_id::text)
    on conflict (classroom_id) do nothing;

    return 'deletion_pending';
end;
$$;


-- Worker hanya menggunakan service_role dari lingkungan server tepercaya.
create function public.claim_classroom_cleanup_jobs(p_limit integer default 5)
returns table (
    job_id uuid,
    classroom_id uuid,
    folder_path text,
    attempt_count integer,
    lease_token uuid
)
language plpgsql
security definer
set search_path = ''
as $$
begin
    if coalesce(auth.role(), '') <> 'service_role' then
        raise exception 'Worker service_role diperlukan'
            using errcode = '42501';
    end if;

    return query
    with candidates as (
        select j.id
        from public.classroom_storage_cleanup_jobs as j
        where j.next_attempt_at <= pg_catalog.now()
            and (
                j.lease_until is null
                or j.lease_until <= pg_catalog.now()
            )
        order by j.created_at
        for update skip locked
        limit least(
            25,
            greatest(coalesce(p_limit, 5), 1)
        )
    ),
    claimed as (
        update public.classroom_storage_cleanup_jobs as j
        set
            attempt_count = j.attempt_count + 1,
            lease_until = pg_catalog.now() + interval '5 minutes',
            lease_token = pg_catalog.gen_random_uuid()
        from candidates as c
        where j.id = c.id
        returning
            j.id,
            j.classroom_id,
            j.folder_path,
            j.attempt_count,
            j.lease_token
    )
    select
        claimed.id,
        claimed.classroom_id,
        claimed.folder_path,
        claimed.attempt_count,
        claimed.lease_token
    from claimed;
end;
$$;


create function public.fail_classroom_cleanup_job(
    p_job_id uuid,
    p_lease_token uuid,
    p_error text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_rows_updated integer;
begin
    if coalesce(auth.role(), '') <> 'service_role' then
        raise exception 'Worker service_role diperlukan'
            using errcode = '42501';
    end if;

    update public.classroom_storage_cleanup_jobs as j
    set
        next_attempt_at = pg_catalog.now()
            + pg_catalog.make_interval(
                secs => least(
                    3600.0,
                    30.0 * pg_catalog.power(
                        2.0,
                        least(j.attempt_count, 7)::double precision
                    )
                )
            ),
        lease_until = null,
        lease_token = null,
        last_error = pg_catalog.left(
            coalesce(p_error, 'Storage cleanup gagal'),
            1000
        )
    where j.id = p_job_id
        and j.lease_token = p_lease_token;

    get diagnostics v_rows_updated = row_count;

    if v_rows_updated = 0 then
        raise exception 'Job tidak ditemukan atau lease sudah kedaluwarsa';
    end if;
end;
$$;


create function public.complete_classroom_deletion(
    p_job_id uuid,
    p_lease_token uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_classroom_id uuid;
    v_rows_deleted integer;
begin
    if coalesce(auth.role(), '') <> 'service_role' then
        raise exception 'Worker service_role diperlukan'
            using errcode = '42501';
    end if;

    select j.classroom_id
    into v_classroom_id
    from public.classroom_storage_cleanup_jobs as j
    where j.id = p_job_id
        and j.lease_token = p_lease_token
    for update;

    if not found then
        raise exception 'Job tidak ditemukan atau lease sudah kedaluwarsa';
    end if;

    delete from public.classrooms as c
    where c.id = v_classroom_id
        and c.status = 'deleting';

    get diagnostics v_rows_deleted = row_count;

    if v_rows_deleted <> 1 then
        raise exception 'Kelas tidak berada dalam status deleting';
    end if;

    -- Membership terhapus oleh FK ON DELETE CASCADE.
    delete from public.classroom_storage_cleanup_jobs as j
    where j.id = p_job_id;
end;
$$;


revoke all on function public.create_classroom(text, text)
    from public, anon, authenticated;
revoke all on function public.join_classroom(uuid, text)
    from public, anon, authenticated, service_role;
revoke all on function public.leave_classroom(uuid)
    from public, anon, authenticated;
revoke all on function public.list_classroom_members(uuid)
    from public, anon, authenticated;
revoke all on function public.remove_classroom_member(uuid, uuid)
    from public, anon, authenticated;
revoke all on function public.set_classroom_member_role(uuid, uuid, text)
    from public, anon, authenticated;
revoke all on function public.transfer_classroom_ownership(uuid, uuid)
    from public, anon, authenticated;
revoke all on function public.rotate_classroom_invite_code(uuid)
    from public, anon, authenticated;
revoke all on function public.delete_classroom(uuid)
    from public, anon, authenticated;
revoke all on function public.claim_classroom_cleanup_jobs(integer)
    from public, anon, authenticated, service_role;
revoke all on function public.fail_classroom_cleanup_job(uuid, uuid, text)
    from public, anon, authenticated, service_role;
revoke all on function public.complete_classroom_deletion(uuid, uuid)
    from public, anon, authenticated, service_role;


grant execute on function public.create_classroom(text, text)
    to authenticated;
grant execute on function public.leave_classroom(uuid)
    to authenticated;
grant execute on function public.list_classroom_members(uuid)
    to authenticated;
grant execute on function public.remove_classroom_member(uuid, uuid)
    to authenticated;
grant execute on function public.set_classroom_member_role(uuid, uuid, text)
    to authenticated;
grant execute on function public.transfer_classroom_ownership(uuid, uuid)
    to authenticated;
grant execute on function public.rotate_classroom_invite_code(uuid)
    to authenticated;
grant execute on function public.delete_classroom(uuid)
    to authenticated;

-- Hanya Edge Function tepercaya yang diberi service_role.
grant execute on function public.join_classroom(uuid, text)
    to service_role;
grant execute on function public.claim_classroom_cleanup_jobs(integer)
    to service_role;
grant execute on function public.fail_classroom_cleanup_job(uuid, uuid, text)
    to service_role;
grant execute on function public.complete_classroom_deletion(uuid, uuid)
    to service_role;


do $$
begin
    if exists (
        select 1
        from storage.buckets as b
        where b.id = 'classroom-images'
            and b.public
    ) then
        raise exception
            'Bucket classroom-images sudah public; periksa konfigurasi sebelum melanjutkan';
    end if;
end;
$$;

insert into storage.buckets (
    id,
    name,
    public,
    file_size_limit,
    allowed_mime_types
)
values (
    'classroom-images',
    'classroom-images',
    false,
    2097152,
    array['image/jpeg', 'image/png', 'image/webp']::text[]
)
on conflict (id) do update
set
    public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;


-- SELECT: hanya anggota pada kelas aktif yang sama.
create policy "Class members can read classroom images"
    on storage.objects
    for select
    to authenticated
    using (
        bucket_id = 'classroom-images'
        and name !~ '[[:cntrl:]]'
        and pg_catalog.lower(name) ~
            '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[a-z0-9][a-z0-9._-]{0,127}[.](jpg|jpeg|png|webp)$'
        and exists (
            select 1
            from public.classroom_members as m
            join public.classrooms as c
                on c.id = m.classroom_id
            where m.classroom_id::text =
                pg_catalog.lower(pg_catalog.split_part(name, '/', 1))
                and m.user_id = (select auth.uid())
                and c.status = 'active'
        )
    );

-- INSERT: teacher kelas aktif saja.
create policy "Teachers can upload classroom images"
    on storage.objects
    for insert
    to authenticated
    with check (
        bucket_id = 'classroom-images'
        and name !~ '[[:cntrl:]]'
        and pg_catalog.lower(name) ~
            '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[a-z0-9][a-z0-9._-]{0,127}[.](jpg|jpeg|png|webp)$'
        and exists (
            select 1
            from public.classroom_members as m
            join public.classrooms as c
                on c.id = m.classroom_id
            where m.classroom_id::text =
                pg_catalog.lower(pg_catalog.split_part(name, '/', 1))
                and m.user_id = (select auth.uid())
                and m.role = 'teacher'
                and c.status = 'active'
        )
    );

-- UPDATE objek bucket ini sengaja tidak diberi policy permissive.
-- Penggantian gambar memakai upload path baru lalu penghapusan objek lama.
-- Restrictive policies di bawah juga memblokir policy UPDATE lain yang mungkin
-- sudah ada, termasuk pemindahan dari/ke bucket classroom-images.

create policy "Teachers can delete classroom images"
    on storage.objects
    for delete
    to authenticated
    using (
        bucket_id = 'classroom-images'
        and name !~ '[[:cntrl:]]'
        and pg_catalog.lower(name) ~
            '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[a-z0-9][a-z0-9._-]{0,127}[.](jpg|jpeg|png|webp)$'
        and exists (
            select 1
            from public.classroom_members as m
            join public.classrooms as c
                on c.id = m.classroom_id
            where m.classroom_id::text =
                pg_catalog.lower(pg_catalog.split_part(name, '/', 1))
                and m.user_id = (select auth.uid())
                and m.role = 'teacher'
                and c.status = 'active'
        )
    );


-- Restrictive policies diberlakukan untuk role public, termasuk anon.
-- Untuk bucket lain ekspresi bernilai true, sehingga policy ini tidak
-- mengubah akses yang sudah diatur policy bucket tersebut.
create policy "Restrict classroom image reads to same-class members"
    on storage.objects
    as restrictive
    for select
    to public
    using (
        bucket_id <> 'classroom-images'
        or (
            name !~ '[[:cntrl:]]'
            and pg_catalog.lower(name) ~
                '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[a-z0-9][a-z0-9._-]{0,127}[.](jpg|jpeg|png|webp)$'
            and exists (
                select 1
                from public.classroom_members as m
                join public.classrooms as c
                    on c.id = m.classroom_id
                where m.classroom_id::text =
                    pg_catalog.lower(pg_catalog.split_part(name, '/', 1))
                    and m.user_id = (select auth.uid())
                    and c.status = 'active'
            )
        )
    );

create policy "Restrict classroom image uploads to same-class teachers"
    on storage.objects
    as restrictive
    for insert
    to public
    with check (
        bucket_id <> 'classroom-images'
        or (
            name !~ '[[:cntrl:]]'
            and pg_catalog.lower(name) ~
                '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[a-z0-9][a-z0-9._-]{0,127}[.](jpg|jpeg|png|webp)$'
            and exists (
                select 1
                from public.classroom_members as m
                join public.classrooms as c
                    on c.id = m.classroom_id
                where m.classroom_id::text =
                    pg_catalog.lower(pg_catalog.split_part(name, '/', 1))
                    and m.user_id = (select auth.uid())
                    and m.role = 'teacher'
                    and c.status = 'active'
            )
        )
    );

create policy "Disable classroom image object updates"
    on storage.objects
    as restrictive
    for update
    to public
    using (bucket_id <> 'classroom-images')
    with check (bucket_id <> 'classroom-images');

create policy "Restrict classroom image deletes to same-class teachers"
    on storage.objects
    as restrictive
    for delete
    to public
    using (
        bucket_id <> 'classroom-images'
        or (
            name !~ '[[:cntrl:]]'
            and pg_catalog.lower(name) ~
                '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[a-z0-9][a-z0-9._-]{0,127}[.](jpg|jpeg|png|webp)$'
            and exists (
                select 1
                from public.classroom_members as m
                join public.classrooms as c
                    on c.id = m.classroom_id
                where m.classroom_id::text =
                    pg_catalog.lower(pg_catalog.split_part(name, '/', 1))
                    and m.user_id = (select auth.uid())
                    and m.role = 'teacher'
                    and c.status = 'active'
            )
        )
    );