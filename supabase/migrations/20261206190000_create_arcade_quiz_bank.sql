begin;

create table public.arcade_quizzes (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null references auth.users (id) on delete cascade,
    title text not null,
    questions jsonb not null,
    created_at timestamptz not null default now(),
    constraint arcade_quizzes_title_length
        check (char_length(btrim(title)) between 1 and 120),
    constraint arcade_quizzes_question_count
        check (
            case
                when jsonb_typeof(questions) = 'array'
                    then jsonb_array_length(questions) between 1 and 50
                else false
            end
        )
);

create index arcade_quizzes_owner_created_idx
    on public.arcade_quizzes (owner_id, created_at desc);

alter table public.arcade_quizzes enable row level security;
revoke all on table public.arcade_quizzes from public, anon, authenticated;

create function public._validate_arcade_questions(p_questions jsonb)
returns void
language plpgsql
immutable
security definer
set search_path = ''
as $$
declare
    v_question jsonb;
    v_option jsonb;
    v_correct_count integer;
begin
    if p_questions is null
        or pg_catalog.jsonb_typeof(p_questions) is distinct from 'array' then
        raise exception 'Soal Arcade harus berupa daftar soal yang valid'
            using errcode = '22023';
    end if;

    if pg_catalog.jsonb_array_length(p_questions) not between 1 and 50 then
        raise exception 'Arcade harus memiliki antara 1 dan 50 soal'
            using errcode = '22023';
    end if;

    for v_question in
        select item.value
        from pg_catalog.jsonb_array_elements(p_questions) as item(value)
    loop
        if pg_catalog.jsonb_typeof(v_question) is distinct from 'object'
            or pg_catalog.jsonb_typeof(v_question -> 'id')
                is distinct from 'string'
            or pg_catalog.jsonb_typeof(v_question -> 'prompt')
                is distinct from 'string'
            or pg_catalog.char_length(
                pg_catalog.btrim(v_question ->> 'prompt')
            ) not between 1 and 500
            or pg_catalog.jsonb_typeof(v_question -> 'options')
                is distinct from 'array' then
            raise exception 'Setiap soal Arcade harus memiliki pertanyaan dan tepat dua pilihan'
                using errcode = '22023';
        end if;

        if pg_catalog.jsonb_array_length(v_question -> 'options') <> 2 then
            raise exception 'Setiap soal Arcade harus memiliki tepat dua pilihan'
                using errcode = '22023';
        end if;

        v_correct_count := 0;
        for v_option in
            select item.value
            from pg_catalog.jsonb_array_elements(v_question -> 'options')
                as item(value)
        loop
            if pg_catalog.jsonb_typeof(v_option) is distinct from 'object'
                or pg_catalog.jsonb_typeof(v_option -> 'id')
                    is distinct from 'string'
                or pg_catalog.jsonb_typeof(v_option -> 'text')
                    is distinct from 'string'
                or pg_catalog.char_length(
                    pg_catalog.btrim(v_option ->> 'text')
                ) not between 1 and 250
                or pg_catalog.jsonb_typeof(v_option -> 'correct')
                    is distinct from 'boolean' then
                raise exception 'Pilihan jawaban Arcade tidak valid'
                    using errcode = '22023';
            end if;

            if v_option -> 'correct' = 'true'::jsonb then
                v_correct_count := v_correct_count + 1;
            end if;
        end loop;

        if v_correct_count <> 1 then
            raise exception 'Setiap soal Arcade harus memiliki tepat satu jawaban benar'
                using errcode = '22023';
        end if;
    end loop;
end;
$$;

alter function public._validate_arcade_questions(jsonb) owner to postgres;
revoke all on function public._validate_arcade_questions(jsonb)
    from public, anon, authenticated;

create function public.list_my_arcade_quizzes()
returns table (
    id uuid,
    title text,
    question_count integer,
    created_at timestamptz
)
language sql
security definer
set search_path = ''
as $$
    select
        quiz.id,
        quiz.title,
        pg_catalog.jsonb_array_length(quiz.questions)::integer,
        quiz.created_at
    from public.arcade_quizzes as quiz
    where quiz.owner_id = (select auth.uid())
    order by quiz.created_at desc;
$$;

alter function public.list_my_arcade_quizzes() owner to postgres;
revoke all on function public.list_my_arcade_quizzes()
    from public, anon, authenticated;
grant execute on function public.list_my_arcade_quizzes()
    to authenticated;

create function public.get_arcade_quiz_questions(p_quiz_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_questions jsonb;
begin
    if auth.uid() is null then
        raise exception 'Pengguna harus login'
            using errcode = '42501';
    end if;

    select quiz.questions
    into v_questions
    from public.arcade_quizzes as quiz
    where quiz.id = p_quiz_id
        and quiz.owner_id = auth.uid();

    if not found then
        raise exception 'Quiz Arcade tidak ditemukan atau bukan milik akun ini'
            using errcode = '42501';
    end if;

    return v_questions;
end;
$$;

alter function public.get_arcade_quiz_questions(uuid) owner to postgres;
revoke all on function public.get_arcade_quiz_questions(uuid)
    from public, anon, authenticated;
grant execute on function public.get_arcade_quiz_questions(uuid)
    to authenticated;

create function public.create_arcade_quiz(
    p_title text,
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
begin
    if v_user_id is null then
        raise exception 'Pengguna harus login'
            using errcode = '42501';
    end if;

    if p_title is null
        or pg_catalog.char_length(pg_catalog.btrim(p_title)) not between 1 and 120 then
        raise exception 'Judul quiz Arcade harus berisi 1 sampai 120 karakter'
            using errcode = '22023';
    end if;

    perform public._validate_arcade_questions(p_questions);

    insert into public.arcade_quizzes (owner_id, title, questions)
    values (v_user_id, pg_catalog.btrim(p_title), p_questions)
    returning id into v_quiz_id;

    return v_quiz_id;
end;
$$;

alter function public.create_arcade_quiz(text, jsonb) owner to postgres;
revoke all on function public.create_arcade_quiz(text, jsonb)
    from public, anon, authenticated;
grant execute on function public.create_arcade_quiz(text, jsonb)
    to authenticated;

notify pgrst, 'reload schema';
commit;
