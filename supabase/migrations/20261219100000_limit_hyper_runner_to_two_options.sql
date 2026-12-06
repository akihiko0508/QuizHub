begin;

create function public._validate_hyper_runner_options(p_questions jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_question jsonb;
    v_options jsonb;
begin
    if p_questions is null
        or pg_catalog.jsonb_typeof(p_questions) is distinct from 'array' then
        raise exception 'Soal Hyper Runner harus berupa array'
            using errcode = '22023';
    end if;

    for v_question in
        select item.value
        from pg_catalog.jsonb_array_elements(p_questions) as item(value)
    loop
        v_options := v_question -> 'options';
        if v_options is null
            or pg_catalog.jsonb_typeof(v_options) is distinct from 'array'
            or pg_catalog.jsonb_array_length(v_options) <> 2 then
            raise exception 'Setiap soal Hyper Runner harus memiliki tepat dua pilihan jawaban'
                using errcode = '22023';
        end if;
    end loop;
end;
$$;

alter function public._validate_hyper_runner_options(jsonb) owner to postgres;
revoke all on function public._validate_hyper_runner_options(jsonb)
    from public, anon, authenticated;

create or replace function public.create_hyper_runner_quiz(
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

    perform public._validate_hyper_runner_options(p_questions);
    v_quiz_id := public.create_manual_quiz(
        p_title,
        p_description,
        p_questions,
        p_duration_minutes
    );

    update public.quizzes
    set quiz_type = 'hyper_runner'
    where id = v_quiz_id
        and owner_id = v_user_id;

    if not found then
        raise exception 'Quiz Hyper Runner tidak dapat disimpan'
            using errcode = '42501';
    end if;

    return v_quiz_id;
end;
$$;

alter function public.create_hyper_runner_quiz(text, text, jsonb, integer)
    owner to postgres;
revoke all on function public.create_hyper_runner_quiz(text, text, jsonb, integer)
    from public, anon, authenticated;
grant execute on function public.create_hyper_runner_quiz(text, text, jsonb, integer)
    to authenticated;

create or replace function public.update_hyper_runner_quiz(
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
begin
    if v_user_id is null then
        raise exception 'Pengguna harus login'
            using errcode = '42501';
    end if;

    perform public._validate_hyper_runner_options(p_questions);

    perform 1
    from public.quizzes as quiz
    where quiz.id = p_quiz_id
        and quiz.owner_id = v_user_id
        and quiz.quiz_type = 'hyper_runner'
    for update;

    if not found then
        raise exception 'Quiz Hyper Runner tidak ditemukan atau bukan milik akun ini'
            using errcode = '42501';
    end if;

    if exists (
        select 1
        from public.quiz_attempts as attempt
        where attempt.quiz_id = p_quiz_id
    ) or exists (
        select 1
        from public.classroom_quiz_assignments as assignment
        where assignment.quiz_id = p_quiz_id
            and assignment.status in ('draft', 'active')
    ) then
        raise exception 'Quiz yang sudah dikerjakan atau masih ditugaskan tidak dapat diubah';
    end if;

    perform public.update_manual_quiz(
        p_quiz_id,
        p_title,
        p_description,
        p_questions,
        p_duration_minutes
    );

    update public.quizzes
    set quiz_type = 'hyper_runner'
    where id = p_quiz_id
        and owner_id = v_user_id;

    return p_quiz_id;
end;
$$;

alter function public.update_hyper_runner_quiz(uuid, text, text, jsonb, integer)
    owner to postgres;
revoke all on function public.update_hyper_runner_quiz(uuid, text, text, jsonb, integer)
    from public, anon, authenticated;
grant execute on function public.update_hyper_runner_quiz(uuid, text, text, jsonb, integer)
    to authenticated;

notify pgrst, 'reload schema';
commit;
