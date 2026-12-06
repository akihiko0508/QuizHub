begin;

alter table public.quizzes
    add column quiz_type text not null default 'multiple_choice'
        check (quiz_type in ('multiple_choice', 'puzzle'));

alter table public.quiz_questions
    add column puzzle_image_path text;

insert into storage.buckets (
    id,
    name,
    public,
    file_size_limit,
    allowed_mime_types
)
values (
    'puzzle-illustrations',
    'puzzle-illustrations',
    false,
    5242880,
    array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create function public.can_read_puzzle_illustration(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from public.quiz_questions as question
        join public.quizzes as quiz
            on quiz.id = question.quiz_id
        where question.puzzle_image_path = p_path
            and (
                quiz.owner_id = (select auth.uid())
                or exists (
                    select 1
                    from public.quiz_attempts as attempt
                    where attempt.quiz_id = quiz.id
                        and attempt.user_id = (select auth.uid())
                )
            )
    );
$$;

alter function public.can_read_puzzle_illustration(text) owner to postgres;
revoke all on function public.can_read_puzzle_illustration(text)
    from public, anon, authenticated;
grant execute on function public.can_read_puzzle_illustration(text)
    to authenticated;

create function public.can_delete_puzzle_illustration(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select
        split_part(p_path, '/', 1) = (select auth.uid())::text
        and not exists (
            select 1
            from public.quiz_questions as question
            where question.puzzle_image_path = p_path
        );
$$;

alter function public.can_delete_puzzle_illustration(text) owner to postgres;
revoke all on function public.can_delete_puzzle_illustration(text)
    from public, anon, authenticated;
grant execute on function public.can_delete_puzzle_illustration(text)
    to authenticated;

create policy "Puzzle illustrations are visible to quiz participants"
on storage.objects
for select
to authenticated
using (
    bucket_id = 'puzzle-illustrations'
    and (
        split_part(name, '/', 1) = (select auth.uid())::text
        or public.can_read_puzzle_illustration(name)
    )
);

create policy "Users upload their own puzzle illustrations"
on storage.objects
for insert
to authenticated
with check (
    bucket_id = 'puzzle-illustrations'
    and split_part(name, '/', 1) = (select auth.uid())::text
    and lower(name) ~
        '^[0-9a-f-]{36}/puzzles/[0-9a-f-]{36}[.](png|jpg|webp)$'
);

create policy "Users delete their own puzzle illustrations"
on storage.objects
for delete
to authenticated
using (
    bucket_id = 'puzzle-illustrations'
    and public.can_delete_puzzle_illustration(name)
);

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
        and quiz.quiz_type = 'multiple_choice'
    order by quiz.created_at desc;
$$;

create function public.list_my_puzzle_quizzes()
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
        and quiz.quiz_type = 'puzzle'
    order by quiz.created_at desc;
$$;

alter function public.list_my_manual_quizzes() owner to postgres;
revoke all on function public.list_my_manual_quizzes()
    from public, anon, authenticated;
grant execute on function public.list_my_manual_quizzes()
    to authenticated;
alter function public.list_my_puzzle_quizzes() owner to postgres;
revoke all on function public.list_my_puzzle_quizzes()
    from public, anon, authenticated;
grant execute on function public.list_my_puzzle_quizzes()
    to authenticated;

drop function public.list_classroom_quiz_sources(uuid);

create function public.list_classroom_quiz_sources(p_classroom_id uuid)
returns table (id uuid, title text, source text, quiz_type text)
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
        end,
        quiz.quiz_type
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

create function public.create_puzzle_quiz(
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

    if p_questions is null
        or pg_catalog.jsonb_typeof(p_questions) <> 'array' then
        raise exception 'Quiz harus memiliki daftar soal yang valid'
            using errcode = '22023';
    end if;

    if pg_catalog.jsonb_array_length(p_questions) not between 1 and 50 then
        raise exception 'Quiz harus memiliki 1 sampai 50 soal'
            using errcode = '22023';
    end if;

    if exists (
        select 1
        from pg_catalog.jsonb_array_elements(p_questions) as item(value)
        where pg_catalog.jsonb_typeof(item.value -> 'puzzleImagePath')
                <> 'string'
            or item.value ->> 'puzzleImagePath' !~
                ('^' || v_user_id::text
                    || '/puzzles/[0-9a-f-]{36}[.](png|jpg|webp)$')
            or not exists (
                select 1
                from storage.objects as stored_object
                where stored_object.bucket_id = 'puzzle-illustrations'
                    and stored_object.name = item.value ->> 'puzzleImagePath'
            )
    ) then
        raise exception 'Setiap soal harus memiliki ilustrasi yang diunggah'
            using errcode = '22023';
    end if;

    v_quiz_id := public.create_manual_quiz(
        p_title,
        p_description,
        p_questions,
        p_duration_minutes
    );

    update public.quizzes
    set quiz_type = 'puzzle'
    where id = v_quiz_id
        and owner_id = v_user_id;

    update public.quiz_questions as question
    set puzzle_image_path = item.value ->> 'puzzleImagePath'
    from pg_catalog.jsonb_array_elements(p_questions)
        with ordinality as item(value, position)
    where question.quiz_id = v_quiz_id
        and question.position = item.position;

    return v_quiz_id;
end;
$$;

alter function public.create_puzzle_quiz(text, text, jsonb, integer)
    owner to postgres;
revoke all on function public.create_puzzle_quiz(text, text, jsonb, integer)
    from public, anon, authenticated;
grant execute on function public.create_puzzle_quiz(text, text, jsonb, integer)
    to authenticated;

create function public.create_classroom_puzzle_quiz(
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

    v_quiz_id := public.create_puzzle_quiz(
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

alter function public.create_classroom_puzzle_quiz(uuid, text, text, jsonb, integer)
    owner to postgres;
revoke all on function public.create_classroom_puzzle_quiz(uuid, text, text, jsonb, integer)
    from public, anon, authenticated;
grant execute on function public.create_classroom_puzzle_quiz(uuid, text, text, jsonb, integer)
    to authenticated;

create function public.update_puzzle_quiz(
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

    perform 1
    from public.quizzes as quiz
    where quiz.id = p_quiz_id
        and quiz.owner_id = v_user_id
        and quiz.quiz_type = 'puzzle'
    for update;

    if not found then
        raise exception 'Quiz puzzle tidak ditemukan atau bukan milik akun ini'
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

    v_temporary_quiz_id := public.create_puzzle_quiz(
        p_title,
        p_description,
        p_questions,
        p_duration_minutes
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

alter function public.update_puzzle_quiz(uuid, text, text, jsonb, integer)
    owner to postgres;
revoke all on function public.update_puzzle_quiz(uuid, text, text, jsonb, integer)
    from public, anon, authenticated;
grant execute on function public.update_puzzle_quiz(uuid, text, text, jsonb, integer)
    to authenticated;

create or replace function public._manual_quiz_attempt_payload(
    p_attempt_id uuid,
    p_include_review boolean
)
returns jsonb
language sql
security definer
set search_path = ''
as $$
    select pg_catalog.jsonb_build_object(
        'attemptId', attempt.id,
        'quizId', quiz.id,
        'quizType', quiz.quiz_type,
        'title', quiz.title,
        'description', quiz.description,
        'startedAt', attempt.started_at,
        'endsAt', attempt.ends_at,
        'submittedAt', attempt.submitted_at,
        'score', attempt.score,
        'totalQuestions', attempt.total_questions,
        'timedOut', attempt.timed_out,
        'questions',
        coalesce(
            (
                select pg_catalog.jsonb_agg(
                    pg_catalog.jsonb_build_object(
                        'id', question.id,
                        'prompt', question.prompt,
                        'puzzleImagePath', question.puzzle_image_path,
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
                                on answer.attempt_id = attempt.id
                                and answer.question_id = question.id
                            where option.question_id = question.id
                        )
                    )
                    order by question.position
                )
                from public.quiz_questions as question
                where question.quiz_id = quiz.id
            ),
            '[]'::jsonb
        )
    )
    from public.quiz_attempts as attempt
    join public.quizzes as quiz
        on quiz.id = attempt.quiz_id
    where attempt.id = p_attempt_id;
$$;

alter function public._manual_quiz_attempt_payload(uuid, boolean)
    owner to postgres;
revoke all on function public._manual_quiz_attempt_payload(uuid, boolean)
    from public, anon, authenticated;

notify pgrst, 'reload schema';

commit;
