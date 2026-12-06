begin;

create function public.get_manual_quiz_ai_evidence(p_attempt_id uuid)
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

    select attempt.submitted_at
    into v_submitted_at
    from public.quiz_attempts as attempt
    where attempt.id = p_attempt_id
        and attempt.user_id = v_user_id;

    if not found then
        raise exception 'Sesi quiz tidak ditemukan atau bukan milik akun ini'
            using errcode = '42501';
    end if;

    if v_submitted_at is null then
        raise exception 'Analisis tersedia setelah quiz selesai'
            using errcode = '55000';
    end if;

    return public._manual_quiz_attempt_payload(p_attempt_id, true);
end;
$$;

alter function public.get_manual_quiz_ai_evidence(uuid) owner to postgres;
revoke all on function public.get_manual_quiz_ai_evidence(uuid)
    from public, anon, authenticated;
grant execute on function public.get_manual_quiz_ai_evidence(uuid)
    to authenticated;

notify pgrst, 'reload schema';

commit;
