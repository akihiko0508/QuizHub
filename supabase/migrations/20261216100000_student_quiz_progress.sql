begin;

create or replace function public.get_my_quiz_progress()
returns jsonb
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

    return (
        with completed_attempts as (
            select
                attempt.id,
                quiz.title,
                attempt.score,
                attempt.total_questions,
                attempt.submitted_at,
                attempt.assignment_id,
                classroom.name as classroom_name
            from public.quiz_attempts as attempt
            join public.quizzes as quiz
                on quiz.id = attempt.quiz_id
            left join public.classroom_quiz_assignments as assignment
                on assignment.id = attempt.assignment_id
            left join public.classrooms as classroom
                on classroom.id = assignment.classroom_id
            where attempt.user_id = v_user_id
                and attempt.submitted_at is not null
        ),
        summary as (
            select
                pg_catalog.count(*)::integer as completed_count,
                pg_catalog.round(
                    pg_catalog.sum(score)::numeric * 100
                    / nullif(pg_catalog.sum(total_questions), 0),
                    1
                ) as average_percentage,
                pg_catalog.max(
                    pg_catalog.round(
                        score::numeric * 100 / total_questions,
                        1
                    )
                ) as best_percentage
            from completed_attempts
        ),
        recent_attempts as (
            select *
            from completed_attempts
            order by submitted_at desc, id desc
            limit 50
        )
        select pg_catalog.jsonb_build_object(
            'completedCount',
            summary.completed_count,
            'averagePercentage',
            summary.average_percentage,
            'bestPercentage',
            summary.best_percentage,
            'attempts',
            coalesce(
                (
                    select pg_catalog.jsonb_agg(
                        pg_catalog.jsonb_build_object(
                            'attemptId',
                            recent.id,
                            'title',
                            recent.title,
                            'score',
                            recent.score,
                            'totalQuestions',
                            recent.total_questions,
                            'percentage',
                            pg_catalog.round(
                                recent.score::numeric * 100
                                    / recent.total_questions,
                                1
                            ),
                            'submittedAt',
                            recent.submitted_at,
                            'source',
                            case
                                when recent.assignment_id is null
                                    then 'independent'
                                else 'classroom'
                            end,
                            'classroomName',
                            recent.classroom_name
                        )
                        order by recent.submitted_at desc, recent.id desc
                    )
                    from recent_attempts as recent
                ),
                '[]'::jsonb
            )
        )
        from summary
    );
end;
$$;

alter function public.get_my_quiz_progress() owner to postgres;
revoke all on function public.get_my_quiz_progress()
    from public, anon, authenticated;
grant execute on function public.get_my_quiz_progress()
    to authenticated;

notify pgrst, 'reload schema';

commit;
