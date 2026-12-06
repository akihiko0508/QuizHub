begin;

alter table public.quizzes
    add column duration_minutes integer
        check (duration_minutes is null or duration_minutes between 1 and 360);

revoke all on function public.create_manual_quiz(text, text, jsonb)
    from public, anon, authenticated;

create function public.create_manual_quiz(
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
    v_quiz_id uuid;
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

    v_quiz_id := public.create_manual_quiz(
        p_title,
        p_description,
        p_questions
    );

    update public.quizzes
    set duration_minutes = p_duration_minutes
    where id = v_quiz_id
        and owner_id = v_user_id;

    if not found then
        raise exception 'Quiz tidak dapat disimpan'
            using errcode = '42501';
    end if;

    return v_quiz_id;
end;
$$;

alter function public.create_manual_quiz(text, text, jsonb, integer)
    owner to postgres;

revoke all on function public.create_manual_quiz(text, text, jsonb, integer)
    from public, anon, authenticated;
grant execute on function public.create_manual_quiz(text, text, jsonb, integer)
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
    v_duration_minutes integer;
    v_attempt_id uuid;
begin
    if v_user_id is null then
        raise exception 'Pengguna harus login'
            using errcode = '42501';
    end if;

    select q.duration_minutes
    into v_duration_minutes
    from public.quizzes as q
    where q.id = p_quiz_id
        and q.owner_id = v_user_id;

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
        v_duration_minutes,
        case
            when v_duration_minutes is null then null
            else pg_catalog.now()
                + v_duration_minutes * interval '1 minute'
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
