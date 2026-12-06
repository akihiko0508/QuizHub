begin;

create table public.quizzes (
    id uuid primary key default pg_catalog.gen_random_uuid(),
    owner_id uuid not null
        references public.profiles (id) on delete cascade,
    title text not null
        check (pg_catalog.char_length(pg_catalog.btrim(title)) between 1 and 120),
    description text not null default ''
        check (pg_catalog.char_length(description) <= 1000),
    created_at timestamptz not null default pg_catalog.now()
);

create table public.quiz_questions (
    id uuid primary key default pg_catalog.gen_random_uuid(),
    quiz_id uuid not null
        references public.quizzes (id) on delete cascade,
    position integer not null check (position between 1 and 50),
    prompt text not null
        check (pg_catalog.char_length(pg_catalog.btrim(prompt)) between 1 and 1000),
    unique (quiz_id, position)
);

create table public.quiz_options (
    id uuid primary key default pg_catalog.gen_random_uuid(),
    question_id uuid not null
        references public.quiz_questions (id) on delete cascade,
    position integer not null check (position between 1 and 6),
    option_text text not null
        check (pg_catalog.char_length(pg_catalog.btrim(option_text)) between 1 and 500),
    is_correct boolean not null default false,
    unique (question_id, position)
);

create index quiz_questions_quiz_position_idx
    on public.quiz_questions (quiz_id, position);

create index quiz_options_question_position_idx
    on public.quiz_options (question_id, position);

alter table public.quizzes enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.quiz_options enable row level security;

revoke all on table public.quizzes
    from public, anon, authenticated;
revoke all on table public.quiz_questions
    from public, anon, authenticated;
revoke all on table public.quiz_options
    from public, anon, authenticated;

grant select on public.quizzes to authenticated;
grant select on public.quiz_questions to authenticated;
grant select on public.quiz_options to authenticated;

create policy "Owners can read their quizzes"
    on public.quizzes
    for select
    to authenticated
    using (owner_id = (select auth.uid()));

create policy "Owners can read their quiz questions"
    on public.quiz_questions
    for select
    to authenticated
    using (
        exists (
            select 1
            from public.quizzes as q
            where q.id = quiz_questions.quiz_id
                and q.owner_id = (select auth.uid())
        )
    );

create policy "Owners can read their quiz options"
    on public.quiz_options
    for select
    to authenticated
    using (
        exists (
            select 1
            from public.quiz_questions as question
            join public.quizzes as q
                on q.id = question.quiz_id
            where question.id = quiz_options.question_id
                and q.owner_id = (select auth.uid())
        )
    );

create function public.create_manual_quiz(
    p_title text,
    p_description text,
    p_questions jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_quiz_id uuid;
    v_question_id uuid;
    v_question jsonb;
    v_options jsonb;
    v_option jsonb;
    v_question_index integer;
    v_option_index integer;
    v_correct_count integer;
begin
    if v_user_id is null then
        raise exception 'Pengguna harus login'
            using errcode = '42501';
    end if;

    if p_title is null
        or pg_catalog.char_length(pg_catalog.btrim(p_title)) not between 1 and 120 then
        raise exception 'Judul quiz harus terdiri dari 1 sampai 120 karakter'
            using errcode = '22023';
    end if;

    if pg_catalog.char_length(coalesce(p_description, '')) > 1000 then
        raise exception 'Deskripsi quiz maksimal 1000 karakter'
            using errcode = '22023';
    end if;

    if p_questions is null
        or pg_catalog.jsonb_typeof(p_questions) is distinct from 'array' then
        raise exception 'Soal quiz harus berupa array'
            using errcode = '22023';
    end if;

    if pg_catalog.jsonb_array_length(p_questions) not between 1 and 50 then
        raise exception 'Quiz harus memiliki 1 sampai 50 soal'
            using errcode = '22023';
    end if;

    insert into public.quizzes (owner_id, title, description)
    values (
        v_user_id,
        pg_catalog.btrim(p_title),
        coalesce(p_description, '')
    )
    returning id into v_quiz_id;

    for v_question, v_question_index in
        select item.value, item.ordinality::integer
        from pg_catalog.jsonb_array_elements(p_questions)
            with ordinality as item(value, ordinality)
    loop
        if pg_catalog.jsonb_typeof(v_question) is distinct from 'object'
            or pg_catalog.jsonb_typeof(v_question -> 'prompt') is distinct from 'string'
            or pg_catalog.char_length(
                pg_catalog.btrim(v_question ->> 'prompt')
            ) not between 1 and 1000 then
            raise exception 'Setiap soal harus memiliki teks sepanjang 1 sampai 1000 karakter'
                using errcode = '22023';
        end if;

        v_options := v_question -> 'options';
        if v_options is null
            or pg_catalog.jsonb_typeof(v_options) is distinct from 'array' then
            raise exception 'Pilihan jawaban harus berupa array'
                using errcode = '22023';
        end if;

        if pg_catalog.jsonb_array_length(v_options) not between 2 and 6 then
            raise exception 'Setiap soal harus memiliki 2 sampai 6 pilihan jawaban'
                using errcode = '22023';
        end if;

        if exists (
            select 1
            from pg_catalog.jsonb_array_elements(v_options) as item(value)
            where pg_catalog.jsonb_typeof(item.value) is distinct from 'object'
                or pg_catalog.jsonb_typeof(item.value -> 'text') is distinct from 'string'
                or pg_catalog.char_length(
                    pg_catalog.btrim(item.value ->> 'text')
                ) not between 1 and 500
                or pg_catalog.jsonb_typeof(item.value -> 'isCorrect')
                    is distinct from 'boolean'
        ) then
            raise exception 'Setiap pilihan harus memiliki teks dan status jawaban benar'
                using errcode = '22023';
        end if;

        select pg_catalog.count(*)::integer
        into v_correct_count
        from pg_catalog.jsonb_array_elements(v_options) as item(value)
        where item.value -> 'isCorrect' = 'true'::jsonb;

        if v_correct_count <> 1 then
            raise exception 'Setiap soal harus memiliki tepat satu jawaban benar'
                using errcode = '22023';
        end if;

        insert into public.quiz_questions (quiz_id, position, prompt)
        values (
            v_quiz_id,
            v_question_index,
            pg_catalog.btrim(v_question ->> 'prompt')
        )
        returning id into v_question_id;

        for v_option, v_option_index in
            select item.value, item.ordinality::integer
            from pg_catalog.jsonb_array_elements(v_options)
                with ordinality as item(value, ordinality)
        loop
            insert into public.quiz_options (
                question_id,
                position,
                option_text,
                is_correct
            )
            values (
                v_question_id,
                v_option_index,
                pg_catalog.btrim(v_option ->> 'text'),
                (v_option -> 'isCorrect') = 'true'::jsonb
            );
        end loop;
    end loop;

    return v_quiz_id;
end;
$$;

alter function public.create_manual_quiz(text, text, jsonb)
    owner to postgres;

revoke all on function public.create_manual_quiz(text, text, jsonb)
    from public, anon, authenticated;

grant execute on function public.create_manual_quiz(text, text, jsonb)
    to authenticated;

commit;
