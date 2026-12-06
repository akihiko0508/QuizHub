begin;

alter table public.quizzes
    add column classroom_id uuid
        references public.classrooms (id) on delete cascade;

create index quizzes_classroom_owner_created_idx
    on public.quizzes (classroom_id, owner_id, created_at desc);

create or replace function public.list_my_manual_quizzes()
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
        q.id,
        q.title,
        q.description,
        q.duration_minutes,
        q.created_at,
        exists (
            select 1
            from public.quiz_attempts as attempt
            where attempt.quiz_id = q.id
        ),
        exists (
            select 1
            from public.classroom_quiz_assignments as assignment
            where assignment.quiz_id = q.id
                and assignment.status in ('draft', 'active')
        )
    from public.quizzes as q
    where q.owner_id = (select auth.uid())
        and q.classroom_id is null
    order by q.created_at desc;
$$;

create function public.list_classroom_quiz_sources(p_classroom_id uuid)
returns table (id uuid, title text, source text)
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
begin
    if v_user_id is null or not exists (
        select 1
        from public.classroom_members as member
        where member.classroom_id = p_classroom_id
            and member.user_id = v_user_id
            and member.role = 'teacher'
    ) then
        raise exception 'Hanya guru classroom yang dapat melihat sumber quiz'
            using errcode = '42501';
    end if;

    return query
    select
        quiz.id,
        quiz.title,
        case
            when quiz.classroom_id = p_classroom_id then 'classroom'
            else 'independent'
        end
    from public.quizzes as quiz
    where quiz.owner_id = v_user_id
        and (
            quiz.classroom_id is null
            or quiz.classroom_id = p_classroom_id
        )
    order by quiz.created_at desc;
end;
$$;

alter function public.list_classroom_quiz_sources(uuid) owner to postgres;
revoke all on function public.list_classroom_quiz_sources(uuid)
    from public, anon, authenticated;
grant execute on function public.list_classroom_quiz_sources(uuid)
    to authenticated;

create function public.create_classroom_manual_quiz(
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

    v_quiz_id := public.create_manual_quiz(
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

alter function public.create_classroom_manual_quiz(uuid, text, text, jsonb, integer)
    owner to postgres;
revoke all on function public.create_classroom_manual_quiz(uuid, text, text, jsonb, integer)
    from public, anon, authenticated;
grant execute on function public.create_classroom_manual_quiz(uuid, text, text, jsonb, integer)
    to authenticated;

create function public.enforce_classroom_quiz_assignment_scope()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_quiz_classroom_id uuid;
begin
    select quiz.classroom_id
    into v_quiz_classroom_id
    from public.quizzes as quiz
    where quiz.id = new.quiz_id;

    if v_quiz_classroom_id is not null
        and v_quiz_classroom_id is distinct from new.classroom_id then
        raise exception 'Quiz khusus Classroom hanya dapat dibagikan ke Classroom asal'
            using errcode = '42501';
    end if;

    return new;
end;
$$;

alter function public.enforce_classroom_quiz_assignment_scope() owner to postgres;

create trigger classroom_quiz_assignment_scope
before insert or update of classroom_id, quiz_id
on public.classroom_quiz_assignments
for each row
execute function public.enforce_classroom_quiz_assignment_scope();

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

    select quiz.duration_minutes
    into v_duration_minutes
    from public.quizzes as quiz
    where quiz.id = p_quiz_id
        and quiz.owner_id = v_user_id
        and quiz.classroom_id is null;

    if not found then
        raise exception 'Quiz tidak ditemukan atau bukan quiz Belajar Mandiri'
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
