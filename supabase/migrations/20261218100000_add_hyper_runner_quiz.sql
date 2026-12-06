begin;

alter table public.quizzes
    drop constraint quizzes_quiz_type_check;

alter table public.quizzes
    add constraint quizzes_quiz_type_check
    check (quiz_type in ('multiple_choice', 'puzzle', 'hyper_runner'));

create function public.list_my_hyper_runner_quizzes()
returns table (
    id uuid,
    title text,
    description text,
    duration_minutes integer,
    created_at timestamptz,
    has_attempts boolean,
    has_open_assignments boolean
)
language sql
security definer
set search_path = ''
as $$
    select
        quiz.id,
        quiz.title,
        quiz.description,
        quiz.duration_minutes,
        quiz.created_at,
        exists (
            select 1
            from public.quiz_attempts as attempt
            where attempt.quiz_id = quiz.id
        ),
        exists (
            select 1
            from public.classroom_quiz_assignments as assignment
            where assignment.quiz_id = quiz.id
                and assignment.status in ('draft', 'active')
        )
    from public.quizzes as quiz
    where quiz.owner_id = (select auth.uid())
        and quiz.classroom_id is null
        and quiz.quiz_type = 'hyper_runner'
    order by quiz.created_at desc;
$$;

alter function public.list_my_hyper_runner_quizzes() owner to postgres;
revoke all on function public.list_my_hyper_runner_quizzes()
    from public, anon, authenticated;
grant execute on function public.list_my_hyper_runner_quizzes()
    to authenticated;

create function public.create_hyper_runner_quiz(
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

create function public.create_classroom_hyper_runner_quiz(
    p_classroom_id uuid,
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
    if v_user_id is null or not exists (
        select 1
        from public.classroom_members as member
        join public.classrooms as classroom
            on classroom.id = member.classroom_id
        where member.classroom_id = p_classroom_id
            and member.user_id = v_user_id
            and member.role = 'teacher'
            and classroom.status = 'active'
    ) then
        raise exception 'Hanya guru classroom aktif yang dapat membuat quiz'
            using errcode = '42501';
    end if;

    v_quiz_id := public.create_hyper_runner_quiz(
        p_title,
        p_description,
        p_questions,
        p_duration_minutes
    );

    update public.quizzes
    set classroom_id = p_classroom_id
    where id = v_quiz_id
        and owner_id = v_user_id
        and classroom_id is null;

    if not found then
        raise exception 'Quiz classroom tidak dapat disimpan'
            using errcode = '42501';
    end if;

    return v_quiz_id;
end;
$$;

alter function public.create_classroom_hyper_runner_quiz(uuid, text, text, jsonb, integer)
    owner to postgres;
revoke all on function public.create_classroom_hyper_runner_quiz(uuid, text, text, jsonb, integer)
    from public, anon, authenticated;
grant execute on function public.create_classroom_hyper_runner_quiz(uuid, text, text, jsonb, integer)
    to authenticated;

create function public.update_hyper_runner_quiz(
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
