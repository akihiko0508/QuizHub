import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { AuthLoading } from "@/components/auth/auth-loading";
import { BrandMark } from "@/components/brand-mark";
import { DashboardNavigation } from "@/components/dashboard-navigation";
import { QuizWorkspace } from "@/components/quiz-workspace";
import { requireAuthenticatedClaims } from "@/lib/auth/guards";

export default function PuzzleQuizPage() {
  return (
    <Suspense fallback={<AuthLoading />}>
      <PuzzleQuizContent />
    </Suspense>
  );
}

async function PuzzleQuizContent() {
  await connection();
  await requireAuthenticatedClaims();

  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <Link aria-label="QuizHub — beranda" className="auth-brand" href="/dashboard">
          <BrandMark />
        </Link>
        <DashboardNavigation active="independent" />
      </header>

      <section
        aria-labelledby="puzzle-quiz-title"
        className="dashboard-content quiz-feature-page"
      >
        <p className="auth-eyebrow">
          <span aria-hidden="true" />
          FITUR BELAJAR
        </p>
        <h1 id="puzzle-quiz-title">Quiz Puzzle</h1>
        <p className="quiz-feature-intro">
          Susun ilustrasi untuk membuka soal pilihan ganda. Setiap soal memiliki
          puzzle tersendiri.
        </p>
        <QuizWorkspace mode="puzzle" />
      </section>
    </main>
  );
}
