begin;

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
    from public.quizzes as q
    where q.id = p_quiz_id
        and q.owner_id = v_user_id
    for update;

    if not found then
        raise exception 'Quiz tidak ditemukan atau bukan milik akun ini'
            using errcode = '42501';
    end if;

    if exists (
        select 1
        from public.quiz_attempts as attempt
        where attempt.quiz_id = p_quiz_id
    ) then
        raise exception 'Quiz yang sudah pernah dikerjakan tidak dapat diubah'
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

notify pgrst, 'reload schema';

commit;
