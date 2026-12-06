begin;

alter table public.quiz_options
    add constraint quiz_options_id_question_id_key unique (id, question_id);

create table public.quiz_attempts (
    id uuid primary key default pg_catalog.gen_random_uuid(),
    quiz_id uuid not null
        references public.quizzes (id) on delete cascade,
    user_id uuid not null
        references public.profiles (id) on delete cascade,
    duration_minutes integer
        check (duration_minutes is null or duration_minutes between 1 and 360),
    started_at timestamptz not null default pg_catalog.now(),
    ends_at timestamptz,
    submitted_at timestamptz,
    score integer,
    total_questions integer not null check (total_questions between 1 and 50),
    timed_out boolean not null default false,
    constraint quiz_attempts_timer_check check (
        (duration_minutes is null and ends_at is null)
        or (
            duration_minutes is not null
            and ends_at is not null
            and ends_at = started_at + duration_minutes * interval '1 minute'
        )
    ),
    constraint quiz_attempts_result_check check (
        (submitted_at is null and score is null and timed_out = false)
        or (
            submitted_at is not null
            and score is not null
            and score between 0 and total_questions
        )
    )
);

create index quiz_attempts_user_quiz_started_idx
    on public.quiz_attempts (user_id, quiz_id, started_at desc);

create table public.quiz_attempt_answers (
    attempt_id uuid not null
        references public.quiz_attempts (id) on delete cascade,
    question_id uuid not null
        references public.quiz_questions (id) on delete cascade,
    selected_option_id uuid,
    primary key (attempt_id, question_id),
    constraint quiz_attempt_answers_selected_option_fk
        foreign key (selected_option_id, question_id)
        references public.quiz_options (id, question_id)
);

alter table public.quiz_attempts enable row level security;
alter table public.quiz_attempt_answers enable row level security;

revoke all on table public.quiz_attempts
    from public, anon, authenticated;
revoke all on table public.quiz_attempt_answers
    from public, anon, authenticated;

create function public._manual_quiz_attempt_payload(
    p_attempt_id uuid,
    p_include_review boolean
)
returns jsonb
language sql
security definer
set search_path = ''
as $$
    select pg_catalog.jsonb_build_object(
        'attemptId', a.id,
        'quizId', q.id,
        'title', q.title,
        'description', q.description,
        'startedAt', a.started_at,
        'endsAt', a.ends_at,
        'submittedAt', a.submitted_at,
        'score', a.score,
        'totalQuestions', a.total_questions,
        'timedOut', a.timed_out,
        'questions',
        coalesce(
            (
                select pg_catalog.jsonb_agg(
                    pg_catalog.jsonb_build_object(
                        'id', question.id,
                        'prompt', question.prompt,
                        'options',
                        (
                            select pg_catalog.jsonb_agg(
                                pg_catalog.jsonb_build_object(
                                    'id', option.id,
                                    'text', option.option_text,
                                    'isCorrect',
                                        case
                                            when p_include_review
                                                then option.is_correct
                                        end,
                                    'selected',
                                        answer.selected_option_id = option.id
                                )
                                order by option.position
                            )
                            from public.quiz_options as option
                            left join public.quiz_attempt_answers as answer
                                on answer.attempt_id = a.id
                                and answer.question_id = question.id
                            where option.question_id = question.id
                        )
                    )
                    order by question.position
                )
                from public.quiz_questions as question
                where question.quiz_id = q.id
            ),
            '[]'::jsonb
        )
    )
    from public.quiz_attempts as a
    join public.quizzes as q
        on q.id = a.quiz_id
    where a.id = p_attempt_id;
$$;

revoke all on function public._manual_quiz_attempt_payload(uuid, boolean)
    from public, anon, authenticated;

create function public.begin_manual_quiz_attempt(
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
    v_attempt_id uuid;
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
        from public.quizzes as q
        where q.id = p_quiz_id
            and q.owner_id = v_user_id
    ) then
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
        p_duration_minutes,
        case
            when p_duration_minutes is null then null
            else pg_catalog.now()
                + p_duration_minutes * interval '1 minute'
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

create function public.get_manual_quiz_attempt(p_attempt_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_submitted_at timestamptz;
begin
    if v_user_id is null then
        raise exception 'Pengguna harus login'
            using errcode = '42501';
    end if;

    select a.submitted_at
    into v_submitted_at
    from public.quiz_attempts as a
    where a.id = p_attempt_id
        and a.user_id = v_user_id;

    if not found then
        raise exception 'Sesi quiz tidak ditemukan'
            using errcode = 'P0002';
    end if;

    return public._manual_quiz_attempt_payload(
        p_attempt_id,
        v_submitted_at is not null
    );
end;
$$;

revoke all on function public.get_manual_quiz_attempt(uuid)
    from public, anon, authenticated;
grant execute on function public.get_manual_quiz_attempt(uuid)
    to authenticated;

create function public.save_manual_quiz_attempt_answer(
    p_attempt_id uuid,
    p_question_id uuid,
    p_option_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_attempt public.quiz_attempts%rowtype;
begin
    if v_user_id is null then
        raise exception 'Pengguna harus login'
            using errcode = '42501';
    end if;

    select a.*
    into v_attempt
    from public.quiz_attempts as a
    where a.id = p_attempt_id
        and a.user_id = v_user_id
    for update;

    if not found or v_attempt.submitted_at is not null then
        raise exception 'Sesi quiz tidak ditemukan atau sudah selesai'
            using errcode = '55000';
    end if;

    if v_attempt.ends_at is not null
        and pg_catalog.now() >= v_attempt.ends_at then
        raise exception 'Waktu pengerjaan sudah berakhir'
            using errcode = '55000';
    end if;

    if not exists (
        select 1
        from public.quiz_questions as question
        where question.id = p_question_id
            and question.quiz_id = v_attempt.quiz_id
    ) then
        raise exception 'Soal bukan bagian dari quiz ini'
            using errcode = '22023';
    end if;

    if p_option_id is not null and not exists (
        select 1
        from public.quiz_options as option
        where option.id = p_option_id
            and option.question_id = p_question_id
    ) then
        raise exception 'Pilihan jawaban bukan bagian dari soal ini'
            using errcode = '22023';
    end if;

    insert into public.quiz_attempt_answers (
        attempt_id,
        question_id,
        selected_option_id
    )
    values (
        p_attempt_id,
        p_question_id,
        p_option_id
    )
    on conflict (attempt_id, question_id)
    do update set selected_option_id = excluded.selected_option_id;
end;
$$;

revoke all on function public.save_manual_quiz_attempt_answer(uuid, uuid, uuid)
    from public, anon, authenticated;
grant execute on function public.save_manual_quiz_attempt_answer(uuid, uuid, uuid)
    to authenticated;

create function public.submit_manual_quiz_attempt(
    p_attempt_id uuid,
    p_answers jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_attempt public.quiz_attempts%rowtype;
    v_answer jsonb;
    v_question_id uuid;
    v_option_id uuid;
    v_questions_answered integer := 0;
begin
    if v_user_id is null then
        raise exception 'Pengguna harus login'
            using errcode = '42501';
    end if;

    if p_answers is null
        or pg_catalog.jsonb_typeof(p_answers) is distinct from 'array' then
        raise exception 'Jawaban harus berupa array'
            using errcode = '22023';
    end if;

    if pg_catalog.jsonb_array_length(p_answers) > 50 then
        raise exception 'Jumlah jawaban melebihi batas'
            using errcode = '22023';
    end if;

    select a.*
    into v_attempt
    from public.quiz_attempts as a
    where a.id = p_attempt_id
        and a.user_id = v_user_id
    for update;

    if not found then
        raise exception 'Sesi quiz tidak ditemukan'
            using errcode = 'P0002';
    end if;

    if v_attempt.submitted_at is not null then
        raise exception 'Sesi quiz ini sudah selesai'
            using errcode = '55000';
    end if;

    if v_attempt.ends_at is null
        or pg_catalog.now() < v_attempt.ends_at then
        for v_answer in
            select item.value
            from pg_catalog.jsonb_array_elements(p_answers) as item(value)
        loop
            if pg_catalog.jsonb_typeof(v_answer) is distinct from 'object'
                or pg_catalog.jsonb_typeof(v_answer -> 'questionId')
                    is distinct from 'string' then
                raise exception 'Format jawaban tidak valid'
                    using errcode = '22023';
            end if;

            if (v_answer ->> 'questionId') !~* (
                '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-'
                || '[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
            ) then
                raise exception 'ID soal tidak valid'
                    using errcode = '22023';
            end if;

            v_question_id := (v_answer ->> 'questionId')::uuid;
            v_option_id := null;

            if v_answer ? 'optionId' and v_answer -> 'optionId' <> 'null'::jsonb then
                if pg_catalog.jsonb_typeof(v_answer -> 'optionId')
                    is distinct from 'string'
                    or (v_answer ->> 'optionId') !~* (
                        '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-'
                        || '[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
                    ) then
                    raise exception 'ID pilihan jawaban tidak valid'
                        using errcode = '22023';
                end if;

                v_option_id := (v_answer ->> 'optionId')::uuid;
            end if;

            if (
                select pg_catalog.count(*)
                from pg_catalog.jsonb_array_elements(p_answers) as item(value)
                where pg_catalog.lower(item.value ->> 'questionId')
                    = v_question_id::text
            ) > 1 then
                raise exception 'Soal yang sama dikirim lebih dari sekali'
                    using errcode = '22023';
            end if;

            if not exists (
                select 1
                from public.quiz_questions as question
                where question.id = v_question_id
                    and question.quiz_id = v_attempt.quiz_id
            ) then
                raise exception 'Soal bukan bagian dari quiz ini'
                    using errcode = '22023';
            end if;

            if v_option_id is not null and not exists (
                select 1
                from public.quiz_options as option
                where option.id = v_option_id
                    and option.question_id = v_question_id
            ) then
                raise exception 'Pilihan jawaban bukan bagian dari soal ini'
                    using errcode = '22023';
            end if;

            insert into public.quiz_attempt_answers (
                attempt_id,
                question_id,
                selected_option_id
            )
            values (
                p_attempt_id,
                v_question_id,
                v_option_id
            )
            on conflict (attempt_id, question_id)
            do update set selected_option_id = excluded.selected_option_id;
        end loop;
    end if;

    insert into public.quiz_attempt_answers (
        attempt_id,
        question_id,
        selected_option_id
    )
    select
        p_attempt_id,
        question.id,
        null
    from public.quiz_questions as question
    where question.quiz_id = v_attempt.quiz_id
        and not exists (
            select 1
            from public.quiz_attempt_answers as saved
            where saved.attempt_id = p_attempt_id
                and saved.question_id = question.id
        );

    select pg_catalog.count(*)::integer
    into v_questions_answered
    from public.quiz_attempt_answers as answer
    join public.quiz_options as option
        on option.id = answer.selected_option_id
        and option.question_id = answer.question_id
        and option.is_correct
    where answer.attempt_id = p_attempt_id;

    update public.quiz_attempts
    set submitted_at = pg_catalog.now(),
        score = v_questions_answered,
        timed_out = timed_out or (
            ends_at is not null and pg_catalog.now() >= ends_at
        )
    where id = p_attempt_id;

    return public._manual_quiz_attempt_payload(p_attempt_id, true);
end;
$$;

revoke all on function public.submit_manual_quiz_attempt(uuid, jsonb)
    from public, anon, authenticated;
grant execute on function public.submit_manual_quiz_attempt(uuid, jsonb)
    to authenticated;

commit;
