"use client";


import { LocalizedContent } from "@/lib/app-preferences";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type ReportAnswer = {
  questionId: string;
  position: number;
  prompt: string;
  selectedOption: string | null;
  correctOption: string;
  isCorrect: boolean | null;
};

type ReportStudent = {
  id: string;
  name: string;
  status: "not_started" | "in_progress" | "completed";
  attemptId: string | null;
  startedAt: string | null;
  submittedAt: string | null;
  durationSeconds: number | null;
  score: number | null;
  totalQuestions: number | null;
  percent: number | null;
  timedOut: boolean | null;
  answers: ReportAnswer[];
};

type ReportOption = {
  text: string;
  isCorrect: boolean;
  selectedCount: number;
};

type ReportQuestion = {
  id: string;
  position: number;
  prompt: string;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  options: ReportOption[];
};

type AssignmentReport = {
  assignment: {
    id: string;
    classroomId: string;
    classroomName: string;
    quizId: string;
    title: string;
    description: string;
    durationMinutes: number | null;
    status: "draft" | "active" | "closed";
    createdAt: string;
    startedAt: string | null;
    endedAt: string | null;
  };
  summary: {
    studentCount: number;
    attemptedCount: number;
    completedCount: number;
    inProgressCount: number;
    notStartedCount: number;
    averageScore: number | null;
    averagePercent: number | null;
  };
  students: ReportStudent[];
  questions: ReportQuestion[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isNullableNumber(value: unknown): value is number | null {
  return value === null || typeof value === "number";
}

function isReportAnswer(value: unknown): value is ReportAnswer {
  return (
    isRecord(value) &&
    typeof value.questionId === "string" &&
    typeof value.position === "number" &&
    typeof value.prompt === "string" &&
    isNullableString(value.selectedOption) &&
    typeof value.correctOption === "string" &&
    (value.isCorrect === null || typeof value.isCorrect === "boolean")
  );
}

function isReportStudent(value: unknown): value is ReportStudent {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    (value.status === "not_started" ||
      value.status === "in_progress" ||
      value.status === "completed") &&
    isNullableString(value.attemptId) &&
    isNullableString(value.startedAt) &&
    isNullableString(value.submittedAt) &&
    isNullableNumber(value.durationSeconds) &&
    isNullableNumber(value.score) &&
    isNullableNumber(value.totalQuestions) &&
    isNullableNumber(value.percent) &&
    (value.timedOut === null || typeof value.timedOut === "boolean") &&
    Array.isArray(value.answers) &&
    value.answers.every(isReportAnswer)
  );
}

function isReportQuestion(value: unknown): value is ReportQuestion {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.position === "number" &&
    typeof value.prompt === "string" &&
    typeof value.correctCount === "number" &&
    typeof value.incorrectCount === "number" &&
    typeof value.unansweredCount === "number" &&
    Array.isArray(value.options) &&
    value.options.every(
      (option) =>
        isRecord(option) &&
        typeof option.text === "string" &&
        typeof option.isCorrect === "boolean" &&
        typeof option.selectedCount === "number",
    )
  );
}

function isAssignmentReport(value: unknown): value is AssignmentReport {
  if (!isRecord(value) || !isRecord(value.assignment) || !isRecord(value.summary)) {
    return false;
  }
  const assignment = value.assignment;
  const summary = value.summary;
  return (
    typeof assignment.id === "string" &&
    typeof assignment.classroomId === "string" &&
    typeof assignment.classroomName === "string" &&
    typeof assignment.quizId === "string" &&
    typeof assignment.title === "string" &&
    typeof assignment.description === "string" &&
    isNullableNumber(assignment.durationMinutes) &&
    (assignment.status === "draft" ||
      assignment.status === "active" ||
      assignment.status === "closed") &&
    typeof assignment.createdAt === "string" &&
    isNullableString(assignment.startedAt) &&
    isNullableString(assignment.endedAt) &&
    typeof summary.studentCount === "number" &&
    typeof summary.attemptedCount === "number" &&
    typeof summary.completedCount === "number" &&
    typeof summary.inProgressCount === "number" &&
    typeof summary.notStartedCount === "number" &&
    isNullableNumber(summary.averageScore) &&
    isNullableNumber(summary.averagePercent) &&
    Array.isArray(value.students) &&
    value.students.every(isReportStudent) &&
    Array.isArray(value.questions) &&
    value.questions.every(isReportQuestion)
  );
}

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function formatDuration(seconds: number | null) {
  if (seconds === null) return "—";
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return minutes > 0
    ? `${minutes} m ${remainingSeconds} d`
    : `${remainingSeconds} detik`;
}

const STUDENT_STATUS: Record<ReportStudent["status"], string> = {
  not_started: "Belum mulai",
  in_progress: "Mengerjakan",
  completed: "Selesai",
};

export function ClassroomAssignmentReport({
  classroomId,
  assignmentId,
}: {
  classroomId: string;
  assignmentId: string;
}) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [report, setReport] = useState<AssignmentReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    const { data, error: rpcError } = await supabase.rpc(
      "get_classroom_assignment_report",
      { p_assignment_id: assignmentId },
    );
    if (rpcError) throw new Error(rpcError.message);
    if (!isAssignmentReport(data)) {
      throw new Error("Data laporan tidak sesuai. Periksa migrasi hasil terbaru.");
    }
    if (data.assignment.classroomId !== classroomId) {
      throw new Error("Laporan ini bukan bagian dari classroom tersebut.");
    }
    return data;
  }, [assignmentId, classroomId, supabase]);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      setReport(await loadReport());
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Laporan hasil belum dapat dimuat.",
      );
    } finally {
      setLoading(false);
    }
  }, [loadReport]);

  useEffect(() => {
    let active = true;

    async function initialize() {
      try {
        const nextReport = await loadReport();
        if (active) setReport(nextReport);
      } catch (loadError) {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Laporan hasil belum dapat dimuat.",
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
  }, [loadReport]);

  useEffect(() => {
    if (report?.assignment.status !== "active") return;

    const intervalId = window.setInterval(() => {
      void loadReport()
        .then(setReport)
        .catch((loadError: unknown) => {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Laporan belum dapat diperbarui.",
          );
        });
    }, 10000);

    return () => window.clearInterval(intervalId);
  }, [loadReport, report?.assignment.status]);

  if (loading) {
    return <LocalizedContent>{<p className="classroom-empty">Memuat laporan hasil...</p>}</LocalizedContent>;
  }

  if (!report) {
    return (
      <LocalizedContent>{<div className="report-load-error">
        <p className="classroom-feedback classroom-feedback-error" role="alert">
          {error ?? "Laporan hasil tidak ditemukan."}
        </p>
        <button className="quiz-secondary-button" onClick={() => void refresh()} type="button">
          Coba lagi
        </button>
      </div>}</LocalizedContent>
    );
  }

  const { assignment, summary } = report;
  const statusText = {
    draft: "Draft",
    active: "Sedang berlangsung",
    closed: "Berakhir",
  }[assignment.status];

  return (
    <LocalizedContent>{<div className="assignment-report">
      <div className="assignment-report-toolbar">
        <button
          className="classroom-refresh"
          disabled={loading}
          onClick={() => void refresh()}
          type="button"
        >
          Muat ulang
        </button>
      </div>

      <header className="assignment-report-header">
        <div>
          <p className="classroom-panel-label">LAPORAN CLASSROOM</p>
          <h1>{assignment.title}</h1>
          {assignment.description && <p>{assignment.description}</p>}
        </div>
        <span className={`classroom-assignment-status status-${assignment.status}`}>
          {statusText}
        </span>
      </header>

      {error && (
        <p className="classroom-feedback classroom-feedback-error" role="alert">
          {error}
        </p>
      )}

      <section aria-label="Informasi sesi" className="report-session-meta">
        <div>
          <span>Classroom</span>
          <strong>{assignment.classroomName}</strong>
        </div>
        <div>
          <span>Durasi</span>
          <strong>
            {assignment.durationMinutes === null
              ? "Tanpa batas waktu"
              : `${assignment.durationMinutes} menit`}
          </strong>
        </div>
        <div>
          <span>Mulai sesi</span>
          <strong>{formatDate(assignment.startedAt)}</strong>
        </div>
        <div>
          <span>Sesi berakhir</span>
          <strong>{formatDate(assignment.endedAt)}</strong>
        </div>
      </section>

      <section aria-label="Ringkasan kelas" className="report-metric-grid">
        <article className="report-metric report-metric-highlight">
          <span>Rata-rata kelas</span>
          <strong>
            {summary.averagePercent === null
              ? "—"
              : `${summary.averagePercent}%`}
          </strong>
          <small>
            {summary.averageScore === null
              ? "Belum ada hasil selesai"
              : `${summary.averageScore} benar rata-rata`}
          </small>
        </article>
        <article className="report-metric">
          <span>Sudah selesai</span>
          <strong>
            {summary.completedCount}/{summary.studentCount}
          </strong>
          <small>{summary.attemptedCount} murid sudah mulai</small>
        </article>
        <article className="report-metric">
          <span>Sedang mengerjakan</span>
          <strong>{summary.inProgressCount}</strong>
          <small>Attempt masih aktif</small>
        </article>
        <article className="report-metric">
          <span>Belum mulai</span>
          <strong>{summary.notStartedCount}</strong>
          <small>Murid belum membuka quiz</small>
        </article>
      </section>

      <section aria-labelledby="report-students-title" className="report-section">
        <div className="report-section-heading">
          <div>
            <p className="classroom-panel-label">PER MURID</p>
            <h2 id="report-students-title">Progres dan nilai</h2>
          </div>
          <span>{report.students.length} murid</span>
        </div>
        {report.students.length === 0 ? (
          <p className="classroom-empty">Belum ada murid di classroom ini.</p>
        ) : (
          <div className="report-student-list">
            {report.students.map((student) => (
              <details className="report-student" key={student.id}>
                <summary>
                  <span className="report-student-name">
                    <strong>
                      {student.name.trim() ||
                        `Pengguna ${student.id.slice(0, 8)}`}
                    </strong>
                    <small>
                      {student.status === "completed" &&
                      student.percent !== null
                        ? `${student.percent}%`
                        : STUDENT_STATUS[student.status]}
                    </small>
                  </span>
                  <span
                    className={`report-student-status status-${student.status}`}
                  >
                    {STUDENT_STATUS[student.status]}
                  </span>
                  <strong className="report-student-score">
                    {student.score !== null &&
                    student.totalQuestions !== null
                      ? `${student.score}/${student.totalQuestions}`
                      : "—"}
                  </strong>
                  <span className="report-student-expand" aria-hidden="true">
                    +
                  </span>
                </summary>
                <div className="report-student-details">
                  <div className="report-student-meta">
                    <span>Mulai: {formatDate(student.startedAt)}</span>
                    <span>Selesai: {formatDate(student.submittedAt)}</span>
                    <span>
                      Durasi: {formatDuration(student.durationSeconds)}
                    </span>
                    {student.timedOut && <strong>Waktu habis</strong>}
                  </div>
                  {student.answers.length > 0 ? (
                    <ol className="report-answer-list">
                      {student.answers.map((answer) => (
                        <li key={answer.questionId}>
                          <strong>
                            {answer.position}. {answer.prompt}
                          </strong>
                          <span>
                            Jawaban murid: {answer.selectedOption ?? "Tidak dijawab"}
                          </span>
                          {student.status === "completed" && (
                            <span
                              className={
                                answer.isCorrect
                                  ? "report-answer-correct"
                                  : "report-answer-incorrect"
                              }
                            >
                              {answer.isCorrect ? "Benar" : "Salah"} · Jawaban
                              benar: {answer.correctOption}
                            </span>
                          )}
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="classroom-empty">
                      Murid belum memiliki jawaban tersimpan.
                    </p>
                  )}
                  {student.attemptId && student.status === "completed" && (
                    <Link
                      className="classroom-text-button"
                      href={`/dashboard/quiz-pilihan-ganda/sesi/${encodeURIComponent(student.attemptId)}?teacherReview=1`}
                    >
                      Buka review jawaban murid
                    </Link>
                  )}
                </div>
              </details>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="report-questions-title" className="report-section">
        <div className="report-section-heading">
          <div>
            <p className="classroom-panel-label">ANALISIS SOAL</p>
            <h2 id="report-questions-title">Materi yang perlu diperhatikan</h2>
          </div>
          <span>{summary.completedCount} hasil selesai</span>
        </div>
        {report.questions.length === 0 ? (
          <p className="classroom-empty">Belum ada soal dalam laporan ini.</p>
        ) : (
          <div className="report-question-list">
            {report.questions.map((question) => {
              const answerCount =
                question.correctCount + question.incorrectCount;
              const accuracy =
                summary.completedCount === 0
                  ? null
                  : Math.round(
                      (question.correctCount / summary.completedCount) * 100,
                    );
              return (
                <article className="report-question" key={question.id}>
                  <div className="report-question-heading">
                    <div>
                      <span>SOAL {question.position}</span>
                      <h3>{question.prompt}</h3>
                    </div>
                    <strong>
                      {accuracy === null ? "—" : `${accuracy}% benar`}
                    </strong>
                  </div>
                  <div className="report-question-bar" aria-hidden="true">
                    <span
                      style={{
                        width: `${Math.min(100, Math.max(0, accuracy ?? 0))}%`,
                      }}
                    />
                  </div>
                  <div className="report-question-counts">
                    <span>{question.correctCount} benar</span>
                    <span>{question.incorrectCount} salah</span>
                    <span>{question.unansweredCount} kosong</span>
                    <span>{answerCount} jawaban terpilih</span>
                  </div>
                  <ul className="report-option-breakdown">
                    {question.options.map((option) => (
                      <li
                        className={
                          option.isCorrect ? "report-option-correct" : ""
                        }
                        key={option.text}
                      >
                        <span>
                          {option.text}
                          {option.isCorrect && <strong> · Benar</strong>}
                        </span>
                        <span>{option.selectedCount} murid</span>
                      </li>
                    ))}
                  </ul>
                  {accuracy !== null && accuracy < 60 && (
                    <p className="report-question-insight">
                      Banyak murid belum menguasai soal ini. Pertimbangkan
                      mengulas kembali materi terkait.
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>}</LocalizedContent>
  );
}
