begin;

create function public.list_my_manual_quizzes()
returns table (
    id uuid,
    title text,
    description text,
    duration_minutes integer,
    created_at timestamptz,
    has_attempts boolean
)
language sql
security definer
set search_path = ''
as $$
    select
        q.id,
        q.title,
        q.description,
        q.duration_minutes,
        q.created_at,
        exists (
            select 1
            from public.quiz_attempts as attempt
            where attempt.quiz_id = q.id
        )
    from public.quizzes as q
    where q.owner_id = (select auth.uid())
    order by q.created_at desc;
$$;

alter function public.list_my_manual_quizzes() owner to postgres;

revoke all on function public.list_my_manual_quizzes()
    from public, anon, authenticated;
grant execute on function public.list_my_manual_quizzes()
    to authenticated;

create function public.update_manual_quiz(
    p_quiz_id uuid,
    p_title text,
    p_description text,
    p_questions jsonb,
    p_duration_minutes integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_temporary_quiz_id uuid;
begin
    if v_user_id is null then
        raise exception 'Pengguna harus login'
            using errcode = '42501';
    end if;

    if p_duration_minutes is not null
        and p_duration_minutes not between 1 and 360 then
        raise exception 'Durasi harus antara 1 dan 360 menit'
            using errcode = '22023';
    end if;

    perform 1
    from public.quizzes as q
    where q.id = p_quiz_id
        and q.owner_id = v_user_id
    for update;

    if not found then
        raise exception 'Quiz tidak ditemukan atau bukan milik akun ini'
            using errcode = '42501';
    end if;

    if exists (
        select 1
        from public.quiz_attempts as attempt
        where attempt.quiz_id = p_quiz_id
    ) then
        raise exception 'Quiz yang sudah pernah dikerjakan tidak dapat diubah'
            using errcode = '55000';
    end if;

    v_temporary_quiz_id := public.create_manual_quiz(
        p_title,
        p_description,
        p_questions
    );

    update public.quizzes
    set title = pg_catalog.btrim(p_title),
        description = coalesce(p_description, ''),
        duration_minutes = p_duration_minutes
    where id = p_quiz_id
        and owner_id = v_user_id;

    update public.quiz_questions
    set quiz_id = p_quiz_id
    where quiz_id = v_temporary_quiz_id;

    delete from public.quizzes
    where id = v_temporary_quiz_id
        and owner_id = v_user_id;

    return p_quiz_id;
end;
$$;

alter function public.update_manual_quiz(uuid, text, text, jsonb, integer)
    owner to postgres;

revoke all on function public.update_manual_quiz(uuid, text, text, jsonb, integer)
    from public, anon, authenticated;
grant execute on function public.update_manual_quiz(uuid, text, text, jsonb, integer)
    to authenticated;

create function public.delete_manual_quiz(p_quiz_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
begin
    if v_user_id is null then
        raise exception 'Pengguna harus login'
            using errcode = '42501';
    end if;

    perform 1
    from public.quizzes as q
    where q.id = p_quiz_id
        and q.owner_id = v_user_id
    for update;

    if not found then
        raise exception 'Quiz tidak ditemukan atau bukan milik akun ini'
            using errcode = '42501';
    end if;

    if exists (
        select 1
        from public.quiz_attempts as attempt
        where attempt.quiz_id = p_quiz_id
    ) then
        raise exception 'Quiz yang sudah pernah dikerjakan tidak dapat dihapus'
            using errcode = '55000';
    end if;

    delete from public.quizzes as q
    where q.id = p_quiz_id
        and q.owner_id = v_user_id;
end;
$$;

alter function public.delete_manual_quiz(uuid)
    owner to postgres;

revoke all on function public.delete_manual_quiz(uuid)
    from public, anon, authenticated;
grant execute on function public.delete_manual_quiz(uuid)
    to authenticated;

create or replace function public.begin_manual_quiz_attempt(
    p_quiz_id uuid,
    p_duration_minutes integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_question_count integer;
    v_quiz_duration integer;
    v_attempt_id uuid;
begin
    if v_user_id is null then
        raise exception 'Pengguna harus login'
            using errcode = '42501';
    end if;

    select q.duration_minutes
    into v_quiz_duration
    from public.quizzes as q
    where q.id = p_quiz_id
        and q.owner_id = v_user_id
    for update;

    if not found then
        raise exception 'Quiz tidak ditemukan atau bukan milik akun ini'
            using errcode = '42501';
    end if;

    select pg_catalog.count(*)::integer
    into v_question_count
    from public.quiz_questions as question
    where question.quiz_id = p_quiz_id;

    if v_question_count not between 1 and 50 then
        raise exception 'Quiz tidak memiliki soal yang dapat dikerjakan'
            using errcode = '22023';
    end if;

    insert into public.quiz_attempts (
        quiz_id,
        user_id,
        duration_minutes,
        ends_at,
        total_questions
    )
    values (
        p_quiz_id,
        v_user_id,
        v_quiz_duration,
        case
            when v_quiz_duration is null then null
            else pg_catalog.now()
                + v_quiz_duration * interval '1 minute'
        end,
        v_question_count
    )
    returning id into v_attempt_id;

    return public._manual_quiz_attempt_payload(v_attempt_id, false);
end;
$$;

revoke all on function public.begin_manual_quiz_attempt(uuid, integer)
    from public, anon, authenticated;
grant execute on function public.begin_manual_quiz_attempt(uuid, integer)
    to authenticated;

notify pgrst, 'reload schema';

commit;
