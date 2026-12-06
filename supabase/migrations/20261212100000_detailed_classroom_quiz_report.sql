begin;

create function public.get_classroom_assignment_report(p_assignment_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_classroom_id uuid;
    v_quiz_id uuid;
    v_report jsonb;
begin
    if v_user_id is null then
        raise exception 'Pengguna harus login'
            using errcode = '42501';
    end if;

    select assignment.classroom_id, assignment.quiz_id
    into v_classroom_id, v_quiz_id
    from public.classroom_quiz_assignments as assignment
    join public.classroom_members as teacher
        on teacher.classroom_id = assignment.classroom_id
        and teacher.user_id = v_user_id
        and teacher.role = 'teacher'
    join public.classrooms as classroom
        on classroom.id = assignment.classroom_id
        and classroom.status = 'active'
    where assignment.id = p_assignment_id;

    if not found then
        raise exception 'Penugasan tidak ditemukan atau akses guru diperlukan'
            using errcode = '42501';
    end if;

    select pg_catalog.jsonb_build_object(
        'assignment',
        (
            select pg_catalog.jsonb_build_object(
                'id', assignment.id,
                'classroomId', assignment.classroom_id,
                'classroomName', classroom.name,
                'quizId', quiz.id,
                'title', quiz.title,
                'description', quiz.description,
                'durationMinutes', assignment.duration_minutes,
                'status', assignment.status,
                'createdAt', assignment.created_at,
                'startedAt', assignment.started_at,
                'endedAt', assignment.ended_at
            )
            from public.classroom_quiz_assignments as assignment
            join public.classrooms as classroom
                on classroom.id = assignment.classroom_id
            join public.quizzes as quiz
                on quiz.id = assignment.quiz_id
            where assignment.id = p_assignment_id
        ),
        'summary',
        (
            select pg_catalog.jsonb_build_object(
                'studentCount', pg_catalog.count(*),
                'attemptedCount', pg_catalog.count(attempt.id),
                'completedCount', pg_catalog.count(attempt.id)
                    filter (where attempt.submitted_at is not null),
                'inProgressCount', pg_catalog.count(attempt.id)
                    filter (
                        where attempt.id is not null
                            and attempt.submitted_at is null
                    ),
                'notStartedCount', pg_catalog.count(*)
                    filter (where attempt.id is null),
                'averageScore', pg_catalog.round(
                    pg_catalog.avg(attempt.score)
                        filter (where attempt.submitted_at is not null),
                    1
                ),
                'averagePercent', pg_catalog.round(
                    pg_catalog.avg(
                        100.0 * attempt.score
                            / nullif(attempt.total_questions, 0)
                    ) filter (where attempt.submitted_at is not null),
                    1
                )
            )
            from public.classroom_members as student
            left join public.quiz_attempts as attempt
                on attempt.assignment_id = p_assignment_id
                and attempt.user_id = student.user_id
            where student.classroom_id = v_classroom_id
                and student.role = 'student'
        ),
        'students',
        coalesce(
            (
                select pg_catalog.jsonb_agg(
                    pg_catalog.jsonb_build_object(
                        'id', student.user_id,
                        'name', profile.display_name,
                        'status',
                            case
                                when attempt.id is null then 'not_started'
                                when attempt.submitted_at is null then 'in_progress'
                                else 'completed'
                            end,
                        'attemptId', attempt.id,
                        'startedAt', attempt.started_at,
                        'submittedAt', attempt.submitted_at,
                        'durationSeconds',
                            case
                                when attempt.submitted_at is null then null
                                else greatest(
                                    0,
                                    pg_catalog.floor(
                                        extract(
                                            epoch from attempt.submitted_at
                                                - attempt.started_at
                                        )
                                    )::integer
                                )
                            end,
                        'score', attempt.score,
                        'totalQuestions', attempt.total_questions,
                        'percent',
                            case
                                when attempt.score is null
                                    or attempt.total_questions = 0 then null
                                else pg_catalog.round(
                                    100.0 * attempt.score
                                        / attempt.total_questions,
                                    1
                                )
                            end,
                        'timedOut', attempt.timed_out,
                        'answers',
                            coalesce(
                                (
                                    select pg_catalog.jsonb_agg(
                                        pg_catalog.jsonb_build_object(
                                            'questionId', question.id,
                                            'position', question.position,
                                            'prompt', question.prompt,
                                            'selectedOption',
                                                selected.option_text,
                                            'correctOption',
                                                correct.option_text,
                                            'isCorrect',
                                                case
                                                    when attempt.submitted_at
                                                        is null then null
                                                    else coalesce(
                                                        selected.is_correct,
                                                        false
                                                    )
                                                end
                                        )
                                        order by question.position
                                    )
                                    from public.quiz_questions as question
                                    left join public.quiz_attempt_answers as answer
                                        on answer.attempt_id = attempt.id
                                        and answer.question_id = question.id
                                    left join public.quiz_options as selected
                                        on selected.id =
                                            answer.selected_option_id
                                        and selected.question_id = question.id
                                    left join public.quiz_options as correct
                                        on correct.question_id = question.id
                                        and correct.is_correct
                                    where question.quiz_id = v_quiz_id
                                ),
                                '[]'::jsonb
                            )
                    )
                    order by student.joined_at, student.user_id
                )
                from public.classroom_members as student
                join public.profiles as profile
                    on profile.id = student.user_id
                left join public.quiz_attempts as attempt
                    on attempt.assignment_id = p_assignment_id
                    and attempt.user_id = student.user_id
                where student.classroom_id = v_classroom_id
                    and student.role = 'student'
            ),
            '[]'::jsonb
        ),
        'questions',
        coalesce(
            (
                select pg_catalog.jsonb_agg(
                    pg_catalog.jsonb_build_object(
                        'id', question.id,
                        'position', question.position,
                        'prompt', question.prompt,
                        'correctCount',
                            (
                                select pg_catalog.count(*)::integer
                                from public.quiz_attempts as attempt
                                join public.quiz_attempt_answers as answer
                                    on answer.attempt_id = attempt.id
                                    and answer.question_id = question.id
                                join public.quiz_options as selected
                                    on selected.id = answer.selected_option_id
                                    and selected.question_id = question.id
                                    and selected.is_correct
                                where attempt.assignment_id = p_assignment_id
                                    and attempt.submitted_at is not null
                            ),
                        'incorrectCount',
                            (
                                select pg_catalog.count(*)::integer
                                from public.quiz_attempts as attempt
                                join public.quiz_attempt_answers as answer
                                    on answer.attempt_id = attempt.id
                                    and answer.question_id = question.id
                                left join public.quiz_options as selected
                                    on selected.id = answer.selected_option_id
                                    and selected.question_id = question.id
                                where attempt.assignment_id = p_assignment_id
                                    and attempt.submitted_at is not null
                                    and answer.selected_option_id is not null
                                    and not coalesce(selected.is_correct, false)
                            ),
                        'unansweredCount',
                            (
                                select pg_catalog.count(*)::integer
                                from public.quiz_attempts as attempt
                                where attempt.assignment_id = p_assignment_id
                                    and attempt.submitted_at is not null
                                    and not exists (
                                        select 1
                                        from public.quiz_attempt_answers as answer
                                        where answer.attempt_id = attempt.id
                                            and answer.question_id = question.id
                                            and answer.selected_option_id
                                                is not null
                                    )
                            ),
                        'options',
                            (
                                select coalesce(
                                    pg_catalog.jsonb_agg(
                                        pg_catalog.jsonb_build_object(
                                            'text', option.option_text,
                                            'isCorrect', option.is_correct,
                                            'selectedCount',
                                                (
                                                    select pg_catalog.count(*)::integer
                                                    from public.quiz_attempts as attempt
                                                    join public.quiz_attempt_answers as answer
                                                        on answer.attempt_id = attempt.id
                                                        and answer.question_id = question.id
                                                        and answer.selected_option_id =
                                                            option.id
                                                    where attempt.assignment_id =
                                                        p_assignment_id
                                                )
                                        )
                                        order by option.position
                                    ),
                                    '[]'::jsonb
                                )
                                from public.quiz_options as option
                                where option.question_id = question.id
                            )
                    )
                    order by question.position
                )
                from public.quiz_questions as question
                where question.quiz_id = v_quiz_id
            ),
            '[]'::jsonb
        )
    )
    into v_report;

    return v_report;
end;
$$;

alter function public.get_classroom_assignment_report(uuid) owner to postgres;
revoke all on function public.get_classroom_assignment_report(uuid)
    from public, anon, authenticated;
grant execute on function public.get_classroom_assignment_report(uuid)
    to authenticated;

notify pgrst, 'reload schema';

commit;
