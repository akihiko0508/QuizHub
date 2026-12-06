import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { AuthLoading } from "@/components/auth/auth-loading";
import { BrandMark } from "@/components/brand-mark";
import { DashboardNavigation } from "@/components/dashboard-navigation";
import { QuizWorkspace } from "@/components/quiz-workspace";
import { requireAuthenticatedClaims } from "@/lib/auth/guards";

export default function MultipleChoiceQuizPage() {
  return (
    <Suspense fallback={<AuthLoading />}>
      <MultipleChoiceQuizContent />
    </Suspense>
  );
}

async function MultipleChoiceQuizContent() {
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
        aria-labelledby="multiple-choice-title"
        className="dashboard-content quiz-feature-page"
      >
        <p className="auth-eyebrow">
          <span aria-hidden="true" />
          FITUR BELAJAR
        </p>
        <h1 id="multiple-choice-title">Quiz Pilihan Ganda</h1>
        <p className="quiz-feature-intro">
          Buat quiz sendiri dan simpan soal untuk digunakan nanti.
        </p>
        <QuizWorkspace />
      </section>
    </main>
  );
}
