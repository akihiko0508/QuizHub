"use client";


import { LocalizedContent } from "@/lib/app-preferences";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type QuizOption = {
  id: string;
  title: string;
  source: "independent" | "classroom";
  quiz_type: "multiple_choice" | "puzzle" | "hyper_runner";
};

type Assignment = {
  assignment_id: string;
  quiz_id: string;
  title: string;
  description: string;
  duration_minutes: number | null;
  status: "draft" | "active" | "closed";
  created_at: string;
  started_at: string | null;
  ended_at: string | null;
  attempt_id: string | null;
  attempt_submitted_at: string | null;
  score: number | null;
  total_questions: number | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAssignment(value: unknown): value is Assignment {
  return (
    isRecord(value) &&
    typeof value.assignment_id === "string" &&
    typeof value.quiz_id === "string" &&
    typeof value.title === "string" &&
    typeof value.description === "string" &&
    (value.duration_minutes === null ||
      typeof value.duration_minutes === "number") &&
    (value.status === "draft" ||
      value.status === "active" ||
      value.status === "closed") &&
    typeof value.created_at === "string" &&
    (value.started_at === null || typeof value.started_at === "string") &&
    (value.ended_at === null || typeof value.ended_at === "string") &&
    (value.attempt_id === null || typeof value.attempt_id === "string") &&
    (value.attempt_submitted_at === null ||
      typeof value.attempt_submitted_at === "string") &&
    (value.score === null || typeof value.score === "number") &&
    (value.total_questions === null ||
      typeof value.total_questions === "number")
  );
}

export function ClassroomQuizAssignments({
  classroomId,
  role,
}: {
  classroomId: string;
  role: "teacher" | "student";
}) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const router = useRouter();
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [quizzes, setQuizzes] = useState<QuizOption[]>([]);
  const [selectedQuizId, setSelectedQuizId] = useState("");
  const [useTimeLimit, setUseTimeLimit] = useState(false);
  const [durationMinutes, setDurationMinutes] = useState("30");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const loadAssignments = useCallback(async () => {
    const { data, error: rpcError } = await supabase.rpc(
      "list_classroom_quiz_assignments",
      { p_classroom_id: classroomId },
    );
    if (rpcError || !Array.isArray(data)) {
      throw new Error(rpcError?.message ?? "Daftar quiz classroom tidak sesuai.");
    }

    const validAssignments = data.filter(isAssignment);
    if (validAssignments.length !== data.length) {
      throw new Error("Respons daftar quiz classroom tidak sesuai.");
    }
    return validAssignments;
  }, [classroomId, supabase]);

  const loadTeacherQuizzes = useCallback(async () => {
    if (role !== "teacher") return [];
    const { data, error: rpcError } = await supabase.rpc(
      "list_classroom_quiz_sources",
      { p_classroom_id: classroomId },
    );
    if (rpcError || !Array.isArray(data)) {
      throw new Error(
        rpcError?.message ?? "Sumber quiz classroom belum dapat dimuat.",
      );
    }

    const options: QuizOption[] = [];
    for (const quiz of data) {
      if (
        !isRecord(quiz) ||
        typeof quiz.id !== "string" ||
        typeof quiz.title !== "string" ||
        (quiz.quiz_type !== "multiple_choice" &&
          quiz.quiz_type !== "puzzle" &&
          quiz.quiz_type !== "hyper_runner") ||
        (quiz.source !== "independent" && quiz.source !== "classroom")
      ) {
        throw new Error("Respons sumber quiz classroom tidak sesuai.");
      }
      options.push({
        id: quiz.id,
        title: quiz.title,
        source: quiz.source,
        quiz_type: quiz.quiz_type,
      });
    }
    return options;
  }, [classroomId, role, supabase]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [nextAssignments, nextQuizzes] = await Promise.all([
        loadAssignments(),
        loadTeacherQuizzes(),
      ]);
      setAssignments(nextAssignments);
      setQuizzes(nextQuizzes);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Daftar quiz classroom belum dapat dimuat.",
      );
    } finally {
      setLoading(false);
    }
  }, [loadAssignments, loadTeacherQuizzes]);

  useEffect(() => {
    let active = true;

    async function initialize() {
      try {
        const [nextAssignments, nextQuizzes] = await Promise.all([
          loadAssignments(),
          loadTeacherQuizzes(),
        ]);
        if (active) {
          setAssignments(nextAssignments);
          setQuizzes(nextQuizzes);
        }
      } catch (loadError) {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Daftar quiz classroom belum dapat dimuat.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void initialize();
    return () => {
      active = false;
    };
  }, [loadAssignments, loadTeacherQuizzes]);

  useEffect(() => {
    if (role !== "student") return;

    const intervalId = window.setInterval(() => {
      void loadAssignments()
        .then(setAssignments)
        .catch((loadError: unknown) => {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Status quiz classroom belum dapat diperbarui.",
          );
        });
    }, 10000);

    return () => window.clearInterval(intervalId);
  }, [loadAssignments, role]);

  async function handleCreateAssignment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedDuration = Number(durationMinutes);
    if (
      useTimeLimit &&
      (!Number.isInteger(parsedDuration) ||
        parsedDuration < 1 ||
        parsedDuration > 360)
    ) {
      setError("Durasi harus antara 1 sampai 360 menit.");
      return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { error: rpcError } = await supabase.rpc(
        "create_classroom_quiz_assignment",
        {
          p_classroom_id: classroomId,
          p_quiz_id: selectedQuizId,
          p_duration_minutes: useTimeLimit ? parsedDuration : null,
        },
      );
      if (rpcError) throw new Error(rpcError.message);

      setSelectedQuizId("");
      setUseTimeLimit(false);
      setDurationMinutes("30");
      setNotice("Quiz disimpan sebagai draft. Mulai sesi saat kelas siap.");
      const [nextAssignments, nextQuizzes] = await Promise.all([
        loadAssignments(),
        loadTeacherQuizzes(),
      ]);
      setAssignments(nextAssignments);
      setQuizzes(nextQuizzes);
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : "Quiz belum dapat dibagikan ke classroom.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function runAssignmentAction(
    assignment: Assignment,
    action: "start" | "end" | "delete",
  ) {
    if (action === "end") {
      const confirmed = window.confirm(
        `Akhiri sesi "${assignment.title}" untuk semua murid? Jawaban yang sudah tersimpan akan langsung dinilai.`,
      );
      if (!confirmed) return;
    }
    if (
      action === "delete" &&
      !window.confirm(`Hapus draft "${assignment.title}"?`)
    ) {
      return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const rpcName = {
        start: "start_classroom_quiz_assignment_session",
        end: "end_classroom_quiz_assignment_session",
        delete: "delete_draft_classroom_quiz_assignment",
      }[action];
      const { error: rpcError } = await supabase.rpc(rpcName, {
        p_assignment_id: assignment.assignment_id,
      });
      if (rpcError) throw new Error(rpcError.message);

      setNotice(
        action === "start"
          ? `Sesi "${assignment.title}" sudah dimulai.`
          : action === "end"
            ? `Sesi "${assignment.title}" telah berakhir.`
            : `Draft "${assignment.title}" dihapus.`,
      );
      const [nextAssignments, nextQuizzes] = await Promise.all([
        loadAssignments(),
        loadTeacherQuizzes(),
      ]);
      setAssignments(nextAssignments);
      if (action === "delete") setQuizzes(nextQuizzes);
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "Perubahan sesi belum dapat disimpan.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function startStudentAttempt(assignment: Assignment) {
    setBusy(true);
    setError(null);
    try {
      const { data, error: rpcError } = await supabase.rpc(
        "start_classroom_quiz_assignment",
        { p_assignment_id: assignment.assignment_id },
      );
      if (rpcError) throw new Error(rpcError.message);
      if (typeof data !== "string") {
        throw new Error("Respons sesi quiz classroom tidak sesuai.");
      }
      router.push(
        `/dashboard/quiz-pilihan-ganda/sesi/${encodeURIComponent(data)}`,
      );
    } catch (startError) {
      setError(
        startError instanceof Error
          ? startError.message
          : "Sesi quiz belum dapat dimulai.",
      );
    } finally {
      setBusy(false);
    }
  }

  function openAttempt(attemptId: string) {
    router.push(
      `/dashboard/quiz-pilihan-ganda/sesi/${encodeURIComponent(attemptId)}`,
    );
  }

  return (
    <LocalizedContent>{<div
      className="classroom-quiz-assignments"
      id={`classroom-quiz-assignments-${classroomId}`}
    >
      {role === "teacher" && (
        <form
          className="classroom-assignment-form"
          onSubmit={handleCreateAssignment}
        >
          <label htmlFor={`quiz-assignment-${classroomId}`}>
            Bagikan quiz
          </label>
          <Link
            className="classroom-create-quiz-link"
            href={`/dashboard/classroom/${encodeURIComponent(classroomId)}/quiz-baru`}
          >
            + Buat quiz baru khusus Classroom
          </Link>
          <Link
            className="classroom-create-quiz-link"
            href={`/dashboard/classroom/${encodeURIComponent(classroomId)}/quiz-puzzle`}
          >
            + Buat quiz Puzzle khusus Classroom
          </Link>
          <Link
            className="classroom-create-quiz-link"
            href={`/dashboard/classroom/${encodeURIComponent(classroomId)}/quiz-hyper-runner`}
          >
            + Buat Hyper Runner khusus Classroom
          </Link>
          <select
            id={`quiz-assignment-${classroomId}`}
            onChange={(event) => setSelectedQuizId(event.target.value)}
            required
            value={selectedQuizId}
          >
            <option value="">Pilih quiz</option>
            <optgroup label="Quiz Belajar Mandiri">
              {quizzes
                .filter((quiz) => quiz.source === "independent")
                .map((quiz) => (
                  <option key={quiz.id} value={quiz.id}>
                    {quiz.quiz_type === "puzzle"
                      ? `[Puzzle] ${quiz.title}`
                      : quiz.quiz_type === "hyper_runner"
                        ? `[Hyper Runner] ${quiz.title}`
                        : `[Pilihan ganda] ${quiz.title}`}
                  </option>
                ))}
            </optgroup>
            <optgroup label="Khusus Classroom ini">
              {quizzes
                .filter((quiz) => quiz.source === "classroom")
                .map((quiz) => (
                  <option key={quiz.id} value={quiz.id}>
                    {quiz.quiz_type === "puzzle"
                      ? `[Puzzle] ${quiz.title}`
                      : quiz.quiz_type === "hyper_runner"
                        ? `[Hyper Runner] ${quiz.title}`
                        : `[Pilihan ganda] ${quiz.title}`}
                  </option>
                ))}
            </optgroup>
          </select>
          <fieldset className="classroom-assignment-time">
            <legend>Durasi untuk classroom ini</legend>
            <label>
              <input
                checked={!useTimeLimit}
                name={`assignment-time-${classroomId}`}
                onChange={() => setUseTimeLimit(false)}
                type="radio"
              />
              Tanpa batas waktu
            </label>
            <label>
              <input
                checked={useTimeLimit}
                name={`assignment-time-${classroomId}`}
                onChange={() => setUseTimeLimit(true)}
                type="radio"
              />
              Ada batas waktu
            </label>
            {useTimeLimit && (
              <input
                aria-label="Durasi dalam menit"
                max={360}
                min={1}
                onChange={(event) => setDurationMinutes(event.target.value)}
                required
                type="number"
                value={durationMinutes}
              />
            )}
          </fieldset>
          <button
            className="quiz-secondary-button"
            disabled={busy || quizzes.length === 0 || !selectedQuizId}
            type="submit"
          >
            {busy ? "Menyimpan..." : "Simpan sebagai draft"}
          </button>
          {quizzes.length === 0 && (
            <p className="classroom-assignment-note">
              Buat quiz baru khusus Classroom atau pilih quiz dari Belajar
              Mandiri.
            </p>
          )}
        </form>
      )}

      <div className="classroom-assignment-heading">
        <h4>Quiz Classroom</h4>
        <button
          className="classroom-text-button"
          disabled={loading || busy}
          onClick={() => void refresh()}
          type="button"
        >
          Muat ulang
        </button>
      </div>

      {error && (
        <p className="classroom-feedback classroom-feedback-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="classroom-feedback classroom-feedback-success" role="status">
          {notice}
        </p>
      )}
      {loading ? (
        <p className="classroom-empty">Memuat daftar quiz...</p>
      ) : assignments.length === 0 ? (
        <p className="classroom-empty">Belum ada quiz di classroom ini.</p>
      ) : (
        <ul className="classroom-assignment-list">
          {assignments.map((assignment) => {
            const attemptId = assignment.attempt_id;
            const statusLabel = {
              draft: "Draft",
              active: "Sedang berlangsung",
              closed: "Berakhir",
            }[assignment.status];
            return (
              <li
                className="classroom-assignment-item"
                key={assignment.assignment_id}
              >
                <div>
                  <strong>{assignment.title}</strong>
                  {assignment.description && <p>{assignment.description}</p>}
                  <span
                    className={`classroom-assignment-status status-${assignment.status}`}
                  >
                    {statusLabel}
                  </span>
                  <span className="classroom-assignment-duration">
                    {assignment.duration_minutes === null
                      ? "Tanpa batas waktu"
                      : `${assignment.duration_minutes} menit`}
                  </span>
                  {assignment.score !== null &&
                    assignment.total_questions !== null && (
                      <p className="classroom-assignment-result">
                        Nilai: {assignment.score} dari {assignment.total_questions}
                      </p>
                    )}
                </div>
                <div className="classroom-assignment-actions">
                  {role === "teacher" && assignment.status === "draft" && (
                    <>
                      <button
                        className="classroom-text-button"
                        disabled={busy}
                        onClick={() =>
                          void runAssignmentAction(assignment, "start")
                        }
                        type="button"
                      >
                        Mulai sesi
                      </button>
                      <button
                        className="quiz-manage-button quiz-manage-delete"
                        disabled={busy}
                        onClick={() =>
                          void runAssignmentAction(assignment, "delete")
                        }
                        type="button"
                      >
                        Hapus draft
                      </button>
                    </>
                  )}
                  {role === "teacher" && assignment.status === "active" && (
                    <>
                      <Link
                        className="classroom-text-button"
                        href={`/dashboard/classroom/${encodeURIComponent(classroomId)}/hasil/${encodeURIComponent(assignment.assignment_id)}`}
                      >
                        Lihat hasil
                      </Link>
                      <button
                        className="quiz-manage-button quiz-manage-delete"
                        disabled={busy}
                        onClick={() => void runAssignmentAction(assignment, "end")}
                        type="button"
                      >
                        Akhiri sesi
                      </button>
                    </>
                  )}
                  {role === "teacher" &&
                    assignment.status === "closed" && (
                      <Link
                        className="classroom-text-button"
                        href={`/dashboard/classroom/${encodeURIComponent(classroomId)}/hasil/${encodeURIComponent(assignment.assignment_id)}`}
                      >
                        Lihat hasil
                      </Link>
                    )}
                  {role === "student" &&
                    assignment.status === "active" &&
                    assignment.attempt_submitted_at === null && (
                      <button
                        className="classroom-submit classroom-submit-primary"
                        disabled={busy}
                        onClick={() => void startStudentAttempt(assignment)}
                        type="button"
                      >
                        {assignment.attempt_id
                          ? "Lanjutkan quiz"
                          : "Kerjakan quiz"}
                      </button>
                    )}
                  {role === "student" &&
                    attemptId &&
                    assignment.attempt_submitted_at !== null && (
                      <button
                        className="classroom-text-button"
                        disabled={busy}
                        onClick={() => openAttempt(attemptId)}
                        type="button"
                      >
                        Lihat hasil
                      </button>
                    )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>}</LocalizedContent>
  );
}
