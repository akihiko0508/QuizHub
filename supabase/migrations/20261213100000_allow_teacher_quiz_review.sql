begin;

create or replace function public.get_manual_quiz_attempt(p_attempt_id uuid)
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
        and (
            attempt.user_id = v_user_id
            or (
                attempt.submitted_at is not null
                and exists (
                    select 1
                    from public.classroom_quiz_assignments as assignment
                    join public.classroom_members as teacher
                        on teacher.classroom_id = assignment.classroom_id
                        and teacher.user_id = v_user_id
                        and teacher.role = 'teacher'
                    join public.classrooms as classroom
                        on classroom.id = assignment.classroom_id
                        and classroom.status = 'active'
                    where assignment.id = attempt.assignment_id
                )
            )
        );

    if not found then
        raise exception 'Sesi quiz tidak ditemukan atau akses review tidak tersedia'
            using errcode = 'P0002';
    end if;

    return public._manual_quiz_attempt_payload(
        p_attempt_id,
        v_submitted_at is not null
    );
end;
$$;

alter function public.get_manual_quiz_attempt(uuid) owner to postgres;
revoke all on function public.get_manual_quiz_attempt(uuid)
    from public, anon, authenticated;
grant execute on function public.get_manual_quiz_attempt(uuid)
    to authenticated;

notify pgrst, 'reload schema';

commit;
