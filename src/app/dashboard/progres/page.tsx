import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { AuthLoading } from "@/components/auth/auth-loading";
import { BrandMark } from "@/components/brand-mark";
import { DashboardNavigation } from "@/components/dashboard-navigation";
import { requireAuthenticatedClaims } from "@/lib/auth/guards";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type ProgressAttempt = {
  attemptId: string;
  title: string;
  score: number;
  totalQuestions: number;
  percentage: number;
  submittedAt: string;
  source: "independent" | "classroom" | "arcade";
  classroomName: string | null;
};

type QuizProgress = {
  completedCount: number;
  averagePercentage: number | null;
  bestPercentage: number | null;
  attempts: ProgressAttempt[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isProgressAttempt(value: unknown): value is ProgressAttempt {
  return (
    isRecord(value) &&
    typeof value.attemptId === "string" &&
    typeof value.title === "string" &&
    typeof value.score === "number" &&
    typeof value.totalQuestions === "number" &&
    typeof value.percentage === "number" &&
    typeof value.submittedAt === "string" &&
    (value.source === "independent" ||
      value.source === "classroom" ||
      value.source === "arcade") &&
    (value.classroomName === null || typeof value.classroomName === "string")
  );
}

function readQuizProgress(value: unknown): QuizProgress | null {
  if (
    !isRecord(value) ||
    typeof value.completedCount !== "number" ||
    (value.averagePercentage !== null &&
      typeof value.averagePercentage !== "number") ||
    (value.bestPercentage !== null &&
      typeof value.bestPercentage !== "number") ||
    !Array.isArray(value.attempts) ||
    !value.attempts.every(isProgressAttempt)
  ) {
    return null;
  }

  return {
    completedCount: value.completedCount,
    averagePercentage: value.averagePercentage,
    bestPercentage: value.bestPercentage,
    attempts: value.attempts,
  };
}

function formatPercentage(value: number | null) {
  if (value === null) return "—";
  return `${new Intl.NumberFormat("id-ID", {
    maximumFractionDigits: 1,
  }).format(value)}%`;
}

function formatSubmittedAt(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export default function StudentProgressPage() {
  return (
    <Suspense fallback={<AuthLoading />}>
      <StudentProgressContent />
    </Suspense>
  );
}

async function StudentProgressContent() {
  await connection();
  await requireAuthenticatedClaims();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("get_my_quiz_progress");

  if (error) {
    throw error;
  }

  const progress = readQuizProgress(data);
  if (!progress) {
    throw new Error("Respons progres quiz tidak sesuai.");
  }

  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <Link aria-label="QuizHub — beranda" className="auth-brand" href="/dashboard">
          <BrandMark />
        </Link>
        <DashboardNavigation active="progress" />
      </header>

      <section
        aria-labelledby="student-progress-title"
        className="dashboard-content"
      >
        <p className="auth-eyebrow">
          <span aria-hidden="true" />
          PERKEMBANGAN BELAJAR
        </p>
        <h1 id="student-progress-title">Progres Saya</h1>
        <p className="dashboard-page-intro">
          Lihat hasil quiz mandiri, Classroom, dan Arcade yang sudah kamu
          selesaikan.
        </p>

        <dl aria-label="Ringkasan progres quiz" className="progress-summary">
          <div className="progress-summary-card">
            <dt>Quiz selesai</dt>
            <dd>{progress.completedCount}</dd>
          </div>
          <div className="progress-summary-card">
            <dt>Rata-rata nilai</dt>
            <dd>{formatPercentage(progress.averagePercentage)}</dd>
          </div>
          <div className="progress-summary-card">
            <dt>Nilai terbaik</dt>
            <dd>{formatPercentage(progress.bestPercentage)}</dd>
          </div>
        </dl>

        <section aria-labelledby="progress-history-title">
          <div className="progress-history-heading">
            <h2 id="progress-history-title">Riwayat pengerjaan</h2>
            <p>Menampilkan hingga 50 quiz terakhir yang sudah selesai.</p>
          </div>

          {progress.attempts.length === 0 ? (
            <div className="progress-empty">
              <h3>Belum ada hasil quiz</h3>
              <p>
                Hasil akan muncul di sini setelah kamu menyelesaikan quiz.
              </p>
              <Link href="/dashboard">Mulai belajar mandiri</Link>
            </div>
          ) : (
            <ol className="progress-attempt-list">
              {progress.attempts.map((attempt) => (
                <li className="progress-attempt-card" key={attempt.attemptId}>
                  <div className="progress-attempt-info">
                    <p className="progress-attempt-source">
                      {attempt.source === "classroom"
                        ? attempt.classroomName ?? "Classroom"
                        : attempt.source === "arcade"
                          ? "Arcade"
                          : "Belajar Mandiri"}
                    </p>
                    <h3>{attempt.title}</h3>
                    <time dateTime={attempt.submittedAt}>
                      {formatSubmittedAt(attempt.submittedAt)}
                    </time>
                  </div>
                  <div className="progress-attempt-result">
                    <strong>
                      {attempt.score}/{attempt.totalQuestions}
                    </strong>
                    <span>{formatPercentage(attempt.percentage)}</span>
                    <Link
                      href={
                        attempt.source === "arcade"
                          ? `/dashboard/arcade-quiz/hasil/${encodeURIComponent(attempt.attemptId)}`
                          : `/dashboard/quiz-pilihan-ganda/sesi/${encodeURIComponent(attempt.attemptId)}`
                      }
                    >
                      Lihat hasil
                    </Link>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </section>
    </main>
  );
}
