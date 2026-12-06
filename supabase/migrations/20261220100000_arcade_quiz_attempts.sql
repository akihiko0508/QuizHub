begin;

create table public.arcade_quiz_attempts (
    id uuid primary key,
    quiz_id uuid not null
        references public.arcade_quizzes (id) on delete restrict,
    user_id uuid not null
        references auth.users (id) on delete cascade,
    quiz_title text not null,
    character text not null check (character in ('male', 'female')),
    score integer not null,
    total_questions integer not null,
    answers jsonb not null,
    submitted_at timestamptz not null default pg_catalog.now(),
    constraint arcade_quiz_attempts_result_check check (
        total_questions between 1 and 50
        and score between 0 and total_questions
        and case
            when pg_catalog.jsonb_typeof(answers) = 'array'
                then pg_catalog.jsonb_array_length(answers) = total_questions
            else false
        end
    )
);

create index arcade_quiz_attempts_user_submitted_idx
    on public.arcade_quiz_attempts (user_id, submitted_at desc, id desc);

alter table public.arcade_quiz_attempts enable row level security;
revoke all on table public.arcade_quiz_attempts
    from public, anon, authenticated;

create function public._arcade_attempt_payload(p_attempt_id uuid)
returns jsonb
language sql
security definer
set search_path = ''
as $$
    select pg_catalog.jsonb_build_object(
        'attemptId', attempt.id,
        'quizId', attempt.quiz_id,
        'title', attempt.quiz_title,
        'score', attempt.score,
        'totalQuestions', attempt.total_questions,
        'percentage',
            pg_catalog.round(
                attempt.score::numeric * 100 / attempt.total_questions,
                1
            ),
        'submittedAt', attempt.submitted_at,
        'character', attempt.character,
        'questions', attempt.answers
    )
    from public.arcade_quiz_attempts as attempt
    where attempt.id = p_attempt_id;
$$;

alter function public._arcade_attempt_payload(uuid) owner to postgres;
revoke all on function public._arcade_attempt_payload(uuid)
    from public, anon, authenticated;

create function public.submit_arcade_quiz_attempt(
    p_attempt_id uuid,
    p_quiz_id uuid,
    p_character text,
    p_answers jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_quiz public.arcade_quizzes%rowtype;
    v_existing public.arcade_quiz_attempts%rowtype;
    v_question jsonb;
    v_answer jsonb;
    v_option jsonb;
    v_selected_option_id text;
    v_question_id text;
    v_options jsonb;
    v_result_questions jsonb := '[]'::jsonb;
    v_correct_count integer := 0;
    v_match_count integer;
    v_correct_option_count integer;
    v_question_ids text[] := array[]::text[];
    v_submitted_at timestamptz;
    v_inserted_id uuid;
begin
    if v_user_id is null then
        raise exception 'Pengguna harus login'
            using errcode = '42501';
    end if;

    if p_attempt_id is null or p_quiz_id is null then
        raise exception 'ID pengerjaan atau quiz tidak valid'
            using errcode = '22023';
    end if;

    if p_character is null or p_character not in ('male', 'female') then
        raise exception 'Karakter Arcade tidak valid'
            using errcode = '22023';
    end if;

    if p_answers is null
        or pg_catalog.jsonb_typeof(p_answers) is distinct from 'array' then
        raise exception 'Jawaban harus berupa array'
            using errcode = '22023';
    end if;

    select quiz.*
    into v_quiz
    from public.arcade_quizzes as quiz
    where quiz.id = p_quiz_id
        and quiz.owner_id = v_user_id;

    if not found then
        raise exception 'Quiz Arcade tidak ditemukan atau bukan milik akun ini'
            using errcode = '42501';
    end if;

    if pg_catalog.jsonb_array_length(p_answers)
        <> pg_catalog.jsonb_array_length(v_quiz.questions) then
        raise exception 'Semua soal harus dijawab sebelum hasil disimpan'
            using errcode = '22023';
    end if;

    for v_question in
        select item.value
        from pg_catalog.jsonb_array_elements(v_quiz.questions) as item(value)
    loop
        v_question_id := v_question ->> 'id';
        if v_question_id = any(v_question_ids) then
            raise exception 'ID soal pada quiz tidak unik'
                using errcode = '22023';
        end if;
        v_question_ids := pg_catalog.array_append(
            v_question_ids,
            v_question_id
        );

        select pg_catalog.count(*)::integer
        into v_match_count
        from pg_catalog.jsonb_array_elements(p_answers) as item(value)
        where pg_catalog.jsonb_typeof(item.value) = 'object'
            and pg_catalog.jsonb_typeof(item.value -> 'questionId')
                = 'string'
            and item.value ->> 'questionId' = v_question_id;

        if v_match_count <> 1 then
            raise exception 'Setiap soal harus memiliki tepat satu jawaban'
                using errcode = '22023';
        end if;

        select item.value
        into v_answer
        from pg_catalog.jsonb_array_elements(p_answers) as item(value)
        where item.value ->> 'questionId' = v_question_id;

        if pg_catalog.jsonb_typeof(v_answer -> 'optionId')
            is distinct from 'string' then
            raise exception 'Pilihan jawaban tidak valid'
                using errcode = '22023';
        end if;
        v_selected_option_id := v_answer ->> 'optionId';

        select pg_catalog.count(*)::integer
        into v_match_count
        from pg_catalog.jsonb_array_elements(v_question -> 'options')
            as item(value)
        where item.value ->> 'id' = v_selected_option_id;

        if v_match_count <> 1 then
            raise exception 'Pilihan jawaban bukan bagian dari soal ini'
                using errcode = '22023';
        end if;

        select pg_catalog.count(*)::integer
        into v_correct_option_count
        from pg_catalog.jsonb_array_elements(v_question -> 'options')
            as item(value)
        where item.value -> 'correct' = 'true'::jsonb;

        if v_correct_option_count <> 1 then
            raise exception 'Kunci jawaban soal Arcade tidak valid'
                using errcode = '22023';
        end if;

        v_options := '[]'::jsonb;
        for v_option in
            select item.value
            from pg_catalog.jsonb_array_elements(v_question -> 'options')
                as item(value)
        loop
            if v_option -> 'correct' = 'true'::jsonb
                and v_option ->> 'id' = v_selected_option_id then
                v_correct_count := v_correct_count + 1;
            end if;

            v_options := v_options || pg_catalog.jsonb_build_array(
                pg_catalog.jsonb_build_object(
                    'id', v_option ->> 'id',
                    'text', v_option ->> 'text',
                    'isCorrect', v_option -> 'correct' = 'true'::jsonb,
                    'selected', v_option ->> 'id' = v_selected_option_id
                )
            );
        end loop;

        v_result_questions := v_result_questions
            || pg_catalog.jsonb_build_array(
                pg_catalog.jsonb_build_object(
                    'id', v_question_id,
                    'prompt', v_question ->> 'prompt',
                    'options', v_options
                )
            );
    end loop;

    v_submitted_at := pg_catalog.now();

    insert into public.arcade_quiz_attempts (
        id,
        quiz_id,
        user_id,
        quiz_title,
        character,
        score,
        total_questions,
        answers,
        submitted_at
    )
    values (
        p_attempt_id,
        p_quiz_id,
        v_user_id,
        v_quiz.title,
        p_character,
        v_correct_count,
        pg_catalog.jsonb_array_length(v_result_questions),
        v_result_questions,
        v_submitted_at
    )
    on conflict (id) do nothing
    returning id into v_inserted_id;

    if v_inserted_id is null then
        select attempt.*
        into v_existing
        from public.arcade_quiz_attempts as attempt
        where attempt.id = p_attempt_id
            and attempt.user_id = v_user_id;

        if not found
            or v_existing.quiz_id <> p_quiz_id
            or v_existing.character <> p_character
            or v_existing.answers is distinct from v_result_questions then
            raise exception 'ID pengerjaan sudah digunakan'
                using errcode = '23505';
        end if;
    end if;

    return public._arcade_attempt_payload(p_attempt_id);
end;
$$;

alter function public.submit_arcade_quiz_attempt(uuid, uuid, text, jsonb)
    owner to postgres;
revoke all on function public.submit_arcade_quiz_attempt(uuid, uuid, text, jsonb)
    from public, anon, authenticated;
grant execute on function public.submit_arcade_quiz_attempt(uuid, uuid, text, jsonb)
    to authenticated;

create function public.get_my_arcade_quiz_attempt(p_attempt_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
    if auth.uid() is null then
        raise exception 'Pengguna harus login'
            using errcode = '42501';
    end if;

    if not exists (
        select 1
        from public.arcade_quiz_attempts as attempt
        where attempt.id = p_attempt_id
            and attempt.user_id = auth.uid()
    ) then
        raise exception 'Hasil Arcade tidak ditemukan atau bukan milik akun ini'
            using errcode = '42501';
    end if;

    return public._arcade_attempt_payload(p_attempt_id);
end;
$$;

alter function public.get_my_arcade_quiz_attempt(uuid) owner to postgres;
revoke all on function public.get_my_arcade_quiz_attempt(uuid)
    from public, anon, authenticated;
grant execute on function public.get_my_arcade_quiz_attempt(uuid)
    to authenticated;

create function public.get_arcade_quiz_ai_evidence(p_attempt_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
    if auth.uid() is null then
        raise exception 'Pengguna harus login'
            using errcode = '42501';
    end if;

    if not exists (
        select 1
        from public.arcade_quiz_attempts as attempt
        where attempt.id = p_attempt_id
            and attempt.user_id = auth.uid()
    ) then
        raise exception 'Hasil Arcade tidak ditemukan atau bukan milik akun ini'
            using errcode = '42501';
    end if;

    return public._arcade_attempt_payload(p_attempt_id);
end;
$$;

alter function public.get_arcade_quiz_ai_evidence(uuid) owner to postgres;
revoke all on function public.get_arcade_quiz_ai_evidence(uuid)
    from public, anon, authenticated;
grant execute on function public.get_arcade_quiz_ai_evidence(uuid)
    to authenticated;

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
                classroom.name as classroom_name,
                case
                    when attempt.assignment_id is null then 'independent'
                    else 'classroom'
                end as source
            from public.quiz_attempts as attempt
            join public.quizzes as quiz
                on quiz.id = attempt.quiz_id
            left join public.classroom_quiz_assignments as assignment
                on assignment.id = attempt.assignment_id
            left join public.classrooms as classroom
                on classroom.id = assignment.classroom_id
            where attempt.user_id = v_user_id
                and attempt.submitted_at is not null

            union all

            select
                attempt.id,
                attempt.quiz_title as title,
                attempt.score,
                attempt.total_questions,
                attempt.submitted_at,
                null::uuid as assignment_id,
                null::text as classroom_name,
                'arcade'::text as source
            from public.arcade_quiz_attempts as attempt
            where attempt.user_id = v_user_id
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
                            recent.source,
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
