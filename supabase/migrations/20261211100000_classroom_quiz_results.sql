begin;

create or replace function public.list_classroom_quiz_assignments(
    p_classroom_id uuid
)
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
    v_role text;
begin
    if v_user_id is null then
        raise exception 'Pengguna harus login'
            using errcode = '42501';
    end if;

    select member.role
    into v_role
    from public.classroom_members as member
    join public.classrooms as classroom
        on classroom.id = member.classroom_id
    where member.classroom_id = p_classroom_id
        and member.user_id = v_user_id
        and classroom.status = 'active';

    if not found then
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
        and (v_role = 'teacher' or assignment.status <> 'draft')
    order by assignment.created_at desc;
end;
$$;

alter function public.list_classroom_quiz_assignments(uuid) owner to postgres;
revoke all on function public.list_classroom_quiz_assignments(uuid)
    from public, anon, authenticated;
grant execute on function public.list_classroom_quiz_assignments(uuid)
    to authenticated;

create function public.list_classroom_assignment_results(
    p_assignment_id uuid
)
returns table (
    student_id uuid,
    display_name text,
    attempt_id uuid,
    attempt_started_at timestamptz,
    submitted_at timestamptz,
    score integer,
    total_questions integer,
    timed_out boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_classroom_id uuid;
begin
    if v_user_id is null then
        raise exception 'Pengguna harus login'
            using errcode = '42501';
    end if;

    select assignment.classroom_id
    into v_classroom_id
    from public.classroom_quiz_assignments as assignment
    join public.classroom_members as teacher
        on teacher.classroom_id = assignment.classroom_id
        and teacher.user_id = v_user_id
        and teacher.role = 'teacher'
    where assignment.id = p_assignment_id;

    if not found then
        raise exception 'Penugasan tidak ditemukan atau akses guru diperlukan'
            using errcode = '42501';
    end if;

    return query
    select
        student.user_id,
        profile.display_name,
        attempt.id,
        attempt.started_at,
        attempt.submitted_at,
        attempt.score,
        attempt.total_questions,
        attempt.timed_out
    from public.classroom_members as student
    join public.profiles as profile
        on profile.id = student.user_id
    left join public.quiz_attempts as attempt
        on attempt.assignment_id = p_assignment_id
        and attempt.user_id = student.user_id
    where student.classroom_id = v_classroom_id
        and student.role = 'student'
    order by student.joined_at, student.user_id;
end;
$$;

alter function public.list_classroom_assignment_results(uuid) owner to postgres;
revoke all on function public.list_classroom_assignment_results(uuid)
    from public, anon, authenticated;
grant execute on function public.list_classroom_assignment_results(uuid)
    to authenticated;

notify pgrst, 'reload schema';

commit;
