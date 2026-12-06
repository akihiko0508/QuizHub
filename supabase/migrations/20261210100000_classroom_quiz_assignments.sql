begin;

create table public.classroom_quiz_assignments (
    id uuid primary key default pg_catalog.gen_random_uuid(),
    classroom_id uuid not null
        references public.classrooms (id) on delete cascade,
    quiz_id uuid not null
        references public.quizzes (id) on delete cascade,
    assigned_by uuid not null
        references public.profiles (id) on delete restrict,
    duration_minutes integer
        check (duration_minutes is null or duration_minutes between 1 and 360),
    status text not null default 'draft'
        check (status in ('draft', 'active', 'closed')),
    created_at timestamptz not null default pg_catalog.now(),
    started_at timestamptz,
    ended_at timestamptz,
    constraint classroom_quiz_assignments_status_dates_check check (
        (status = 'draft' and started_at is null and ended_at is null)
        or (status = 'active' and started_at is not null and ended_at is null)
        or (status = 'closed' and ended_at is not null)
    )
);

create index classroom_quiz_assignments_classroom_created_idx
    on public.classroom_quiz_assignments (classroom_id, created_at desc);
create index classroom_quiz_assignments_quiz_idx
    on public.classroom_quiz_assignments (quiz_id);

alter table public.classroom_quiz_assignments enable row level security;
revoke all on table public.classroom_quiz_assignments
    from public, anon, authenticated;

alter table public.quiz_attempts
    add column assignment_id uuid
        references public.classroom_quiz_assignments (id) on delete set null;

create unique index quiz_attempts_assignment_user_key
    on public.quiz_attempts (assignment_id, user_id)
    where assignment_id is not null;

drop function public.list_my_manual_quizzes();

create function public.list_my_manual_quizzes()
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
    order by q.created_at desc;
$$;

alter function public.list_my_manual_quizzes() owner to postgres;
revoke all on function public.list_my_manual_quizzes()
    from public, anon, authenticated;
grant execute on function public.list_my_manual_quizzes()
    to authenticated;

create function public.list_classroom_quiz_assignments(p_classroom_id uuid)
returns table (
    assignment_id uuid,
    quiz_id uuid,
    title text,
    description text,
    duration_minutes integer,
    status text,
    created_at timestamptz,
    started_at timestamptz,
    ended_at timestamptz,
    attempt_id uuid,
    attempt_submitted_at timestamptz,
    score integer,
    total_questions integer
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
        from public.classroom_members as member
        where member.classroom_id = p_classroom_id
            and member.user_id = v_user_id
    ) then
        raise exception 'Classroom tidak ditemukan atau kamu bukan anggotanya'
            using errcode = '42501';
    end if;

    return query
    select
        assignment.id,
        quiz.id,
        quiz.title,
        quiz.description,
        assignment.duration_minutes,
        assignment.status,
        assignment.created_at,
        assignment.started_at,
        assignment.ended_at,
        attempt.id,
        attempt.submitted_at,
        attempt.score,
        attempt.total_questions
    from public.classroom_quiz_assignments as assignment
    join public.quizzes as quiz on quiz.id = assignment.quiz_id
    left join public.quiz_attempts as attempt
        on attempt.assignment_id = assignment.id
        and attempt.user_id = v_user_id
    where assignment.classroom_id = p_classroom_id
    order by assignment.created_at desc;
end;
$$;

alter function public.list_classroom_quiz_assignments(uuid) owner to postgres;
revoke all on function public.list_classroom_quiz_assignments(uuid)
    from public, anon, authenticated;
grant execute on function public.list_classroom_quiz_assignments(uuid)
    to authenticated;

create function public.create_classroom_quiz_assignment(
    p_classroom_id uuid,
    p_quiz_id uuid,
    p_duration_minutes integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_question_count integer;
    v_assignment_id uuid;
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

    if not exists (
        select 1
        from public.classroom_members as member
        join public.classrooms as classroom
            on classroom.id = member.classroom_id
        where member.classroom_id = p_classroom_id
            and member.user_id = v_user_id
            and member.role = 'teacher'
            and classroom.status = 'active'
    ) then
        raise exception 'Hanya guru classroom yang dapat membagikan quiz'
            using errcode = '42501';
    end if;

    perform 1
    from public.quizzes as quiz
    where quiz.id = p_quiz_id
        and quiz.owner_id = v_user_id
    for update;

    if not found then
        raise exception 'Quiz tidak ditemukan atau bukan milik akun ini'
            using errcode = '42501';
    end if;

    if exists (
        select 1
        from public.classroom_quiz_assignments as existing
        where existing.classroom_id = p_classroom_id
            and existing.quiz_id = p_quiz_id
            and existing.status in ('draft', 'active')
    ) then
        raise exception 'Quiz ini sudah memiliki penugasan yang belum berakhir di classroom tersebut'
            using errcode = '23505';
    end if;

    select pg_catalog.count(*)::integer
    into v_question_count
    from public.quiz_questions as question
    where question.quiz_id = p_quiz_id;

    if v_question_count not between 1 and 50 then
        raise exception 'Quiz tidak memiliki soal yang dapat dikerjakan'
            using errcode = '22023';
    end if;

    insert into public.classroom_quiz_assignments (
        classroom_id,
        quiz_id,
        assigned_by,
        duration_minutes
    )
    values (
        p_classroom_id,
        p_quiz_id,
        v_user_id,
        p_duration_minutes
    )
    returning id into v_assignment_id;

    return v_assignment_id;
end;
$$;

alter function public.create_classroom_quiz_assignment(uuid, uuid, integer)
    owner to postgres;
revoke all on function public.create_classroom_quiz_assignment(uuid, uuid, integer)
    from public, anon, authenticated;
grant execute on function public.create_classroom_quiz_assignment(uuid, uuid, integer)
    to authenticated;

create function public.start_classroom_quiz_assignment(p_assignment_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_assignment public.classroom_quiz_assignments%rowtype;
    v_question_count integer;
    v_attempt_id uuid;
begin
    if v_user_id is null then
        raise exception 'Pengguna harus login'
            using errcode = '42501';
    end if;

    select assignment.*
    into v_assignment
    from public.classroom_quiz_assignments as assignment
    where assignment.id = p_assignment_id
    for update;

    if not found then
        raise exception 'Penugasan quiz tidak ditemukan'
            using errcode = 'P0002';
    end if;

    if not exists (
        select 1
        from public.classroom_members as member
        where member.classroom_id = v_assignment.classroom_id
            and member.user_id = v_user_id
            and member.role = 'student'
    ) then
        raise exception 'Hanya murid classroom yang dapat mengerjakan quiz'
            using errcode = '42501';
    end if;

    select attempt.id
    into v_attempt_id
    from public.quiz_attempts as attempt
    where attempt.assignment_id = p_assignment_id
        and attempt.user_id = v_user_id;

    if found then
        return v_attempt_id;
    end if;

    if v_assignment.status <> 'active' then
        raise exception 'Sesi pengerjaan belum dimulai atau telah berakhir'
            using errcode = '55000';
    end if;

    select pg_catalog.count(*)::integer
    into v_question_count
    from public.quiz_questions as question
    where question.quiz_id = v_assignment.quiz_id;

    if v_question_count not between 1 and 50 then
        raise exception 'Quiz tidak memiliki soal yang dapat dikerjakan'
            using errcode = '22023';
    end if;

    insert into public.quiz_attempts (
        quiz_id,
        assignment_id,
        user_id,
        duration_minutes,
        ends_at,
        total_questions
    )
    values (
        v_assignment.quiz_id,
        v_assignment.id,
        v_user_id,
        v_assignment.duration_minutes,
        case
            when v_assignment.duration_minutes is null then null
            else pg_catalog.now()
                + v_assignment.duration_minutes * interval '1 minute'
        end,
        v_question_count
    )
    returning id into v_attempt_id;

    return v_attempt_id;
end;
$$;

alter function public.start_classroom_quiz_assignment(uuid) owner to postgres;
revoke all on function public.start_classroom_quiz_assignment(uuid)
    from public, anon, authenticated;
grant execute on function public.start_classroom_quiz_assignment(uuid)
    to authenticated;

create function public.start_classroom_quiz_assignment_session(
    p_assignment_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_classroom_id uuid;
    v_status text;
begin
    if v_user_id is null then
        raise exception 'Pengguna harus login'
            using errcode = '42501';
    end if;

    select assignment.classroom_id, assignment.status
    into v_classroom_id, v_status
    from public.classroom_quiz_assignments as assignment
    where assignment.id = p_assignment_id
    for update;

    if not found then
        raise exception 'Penugasan quiz tidak ditemukan'
            using errcode = 'P0002';
    end if;

    if not exists (
        select 1
        from public.classroom_members as member
        where member.classroom_id = v_classroom_id
            and member.user_id = v_user_id
            and member.role = 'teacher'
    ) then
        raise exception 'Hanya guru classroom yang dapat memulai sesi'
            using errcode = '42501';
    end if;

    if v_status <> 'draft' then
        raise exception 'Hanya penugasan draft yang dapat dimulai'
            using errcode = '55000';
    end if;

    update public.classroom_quiz_assignments
    set status = 'active',
        started_at = pg_catalog.now()
    where id = p_assignment_id;
end;
$$;

alter function public.start_classroom_quiz_assignment_session(uuid)
    owner to postgres;
revoke all on function public.start_classroom_quiz_assignment_session(uuid)
    from public, anon, authenticated;
grant execute on function public.start_classroom_quiz_assignment_session(uuid)
    to authenticated;

create function public.end_classroom_quiz_assignment_session(
    p_assignment_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_classroom_id uuid;
    v_status text;
    v_ended_at timestamptz := pg_catalog.now();
begin
    if v_user_id is null then
        raise exception 'Pengguna harus login'
            using errcode = '42501';
    end if;

    select assignment.classroom_id, assignment.status
    into v_classroom_id, v_status
    from public.classroom_quiz_assignments as assignment
    where assignment.id = p_assignment_id
    for update;

    if not found then
        raise exception 'Penugasan quiz tidak ditemukan'
            using errcode = 'P0002';
    end if;

    if not exists (
        select 1
        from public.classroom_members as member
        where member.classroom_id = v_classroom_id
            and member.user_id = v_user_id
            and member.role = 'teacher'
    ) then
        raise exception 'Hanya guru classroom yang dapat mengakhiri sesi'
            using errcode = '42501';
    end if;

    if v_status <> 'active' then
        raise exception 'Hanya sesi aktif yang dapat diakhiri'
            using errcode = '55000';
    end if;

    perform attempt.id
    from public.quiz_attempts as attempt
    where attempt.assignment_id = p_assignment_id
        and attempt.submitted_at is null
    for update;

    insert into public.quiz_attempt_answers (
        attempt_id,
        question_id,
        selected_option_id
    )
    select attempt.id, question.id, null
    from public.quiz_attempts as attempt
    join public.quiz_questions as question
        on question.quiz_id = attempt.quiz_id
    where attempt.assignment_id = p_assignment_id
        and attempt.submitted_at is null
        and not exists (
            select 1
            from public.quiz_attempt_answers as answer
            where answer.attempt_id = attempt.id
                and answer.question_id = question.id
        );

    update public.quiz_attempts as attempt
    set submitted_at = v_ended_at,
        score = (
            select pg_catalog.count(*)::integer
            from public.quiz_attempt_answers as answer
            join public.quiz_options as option
                on option.id = answer.selected_option_id
                and option.question_id = answer.question_id
                and option.is_correct
            where answer.attempt_id = attempt.id
        ),
        timed_out = attempt.timed_out
            or (
                attempt.ends_at is not null
                and v_ended_at >= attempt.ends_at
            )
    where attempt.assignment_id = p_assignment_id
        and attempt.submitted_at is null;

    update public.classroom_quiz_assignments
    set status = 'closed',
        ended_at = v_ended_at
    where id = p_assignment_id;
end;
$$;

alter function public.end_classroom_quiz_assignment_session(uuid)
    owner to postgres;
revoke all on function public.end_classroom_quiz_assignment_session(uuid)
    from public, anon, authenticated;
grant execute on function public.end_classroom_quiz_assignment_session(uuid)
    to authenticated;

create function public.delete_draft_classroom_quiz_assignment(
    p_assignment_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_classroom_id uuid;
    v_status text;
begin
    if v_user_id is null then
        raise exception 'Pengguna harus login'
            using errcode = '42501';
    end if;

    select assignment.classroom_id, assignment.status
    into v_classroom_id, v_status
    from public.classroom_quiz_assignments as assignment
    where assignment.id = p_assignment_id
    for update;

    if not found or v_status <> 'draft' then
        raise exception 'Hanya penugasan draft yang dapat dihapus'
            using errcode = '55000';
    end if;

    if not exists (
        select 1
        from public.classroom_members as member
        where member.classroom_id = v_classroom_id
            and member.user_id = v_user_id
            and member.role = 'teacher'
    ) then
        raise exception 'Hanya guru classroom yang dapat menghapus draft'
            using errcode = '42501';
    end if;

    delete from public.classroom_quiz_assignments
    where id = p_assignment_id;
end;
$$;

alter function public.delete_draft_classroom_quiz_assignment(uuid)
    owner to postgres;
revoke all on function public.delete_draft_classroom_quiz_assignment(uuid)
    from public, anon, authenticated;
grant execute on function public.delete_draft_classroom_quiz_assignment(uuid)
    to authenticated;

create or replace function public.update_manual_quiz(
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
    from public.quizzes as quiz
    where quiz.id = p_quiz_id
        and quiz.owner_id = v_user_id
    for update;

    if not found then
        raise exception 'Quiz tidak ditemukan atau bukan milik akun ini'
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
        raise exception 'Quiz yang sudah dikerjakan atau masih ditugaskan tidak dapat diubah'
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

    delete from public.quiz_questions
    where quiz_id = p_quiz_id;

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

create or replace function public.delete_manual_quiz(p_quiz_id uuid)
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
    from public.quizzes as quiz
    where quiz.id = p_quiz_id
        and quiz.owner_id = v_user_id
    for update;

    if not found then
        raise exception 'Quiz tidak ditemukan atau bukan milik akun ini'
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
        raise exception 'Quiz yang sudah dikerjakan atau masih ditugaskan tidak dapat dihapus'
            using errcode = '55000';
    end if;

    delete from public.quizzes as quiz
    where quiz.id = p_quiz_id
        and quiz.owner_id = v_user_id;
end;
$$;

alter function public.delete_manual_quiz(uuid) owner to postgres;
revoke all on function public.delete_manual_quiz(uuid)
    from public, anon, authenticated;
grant execute on function public.delete_manual_quiz(uuid)
    to authenticated;

notify pgrst, 'reload schema';

commit;
