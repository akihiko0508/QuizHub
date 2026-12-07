begin;

create function public.save_manual_quiz_runner_answer_feedback(
    p_attempt_id uuid,
    p_question_id uuid,
    p_option_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_is_correct boolean;
begin
    if p_option_id is null then
        raise exception 'Pilihan jawaban tidak ditemukan'
            using errcode = '22023';
    end if;

    perform public.save_manual_quiz_attempt_answer(
        p_attempt_id,
        p_question_id,
        p_option_id
    );

    select option.is_correct
    into v_is_correct
    from public.quiz_options as option
    where option.id = p_option_id
        and option.question_id = p_question_id;

    if not found then
        raise exception 'Pilihan jawaban bukan bagian dari soal ini'
            using errcode = '22023';
    end if;

    return v_is_correct;
end;
$$;

alter function public.save_manual_quiz_runner_answer_feedback(uuid, uuid, uuid)
    owner to postgres;
revoke all on function public.save_manual_quiz_runner_answer_feedback(uuid, uuid, uuid)
    from public, anon, authenticated;
grant execute on function public.save_manual_quiz_runner_answer_feedback(uuid, uuid, uuid)
    to authenticated;

commit;
