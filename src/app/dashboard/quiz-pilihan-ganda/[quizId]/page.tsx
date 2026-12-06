import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { AuthLoading } from "@/components/auth/auth-loading";
import { BrandMark } from "@/components/brand-mark";
import { DashboardNavigation } from "@/components/dashboard-navigation";
import { QuizStartButton } from "@/components/quiz-start-button";
import { requireAuthenticatedClaims } from "@/lib/auth/guards";

type LegacyQuizPageProps = {
  params: Promise<{ quizId: string }>;
};

export default function LegacyQuizPage({ params }: LegacyQuizPageProps) {
  return (
    <Suspense fallback={<AuthLoading />}>
      <LegacyQuizContent params={params} />
    </Suspense>
  );
}

async function LegacyQuizContent({ params }: LegacyQuizPageProps) {
  await connection();
  await requireAuthenticatedClaims();
  const { quizId } = await params;

  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <Link aria-label="QuizHub — beranda" className="auth-brand" href="/dashboard">
          <BrandMark />
        </Link>
        <DashboardNavigation active="independent" />
      </header>

      <section
        aria-labelledby="legacy-quiz-title"
        className="dashboard-content quiz-feature-page"
      >
        <p className="auth-eyebrow">
          <span aria-hidden="true" />
          PERSIAPAN LATIHAN
        </p>
        <h1 className="quiz-setup-page-title" id="legacy-quiz-title">
          Mulai kerjakan quiz
        </h1>
        <p className="quiz-feature-intro">
          Sesi ini langsung memakai durasi yang sudah disimpan pada quiz.
        </p>
        <div className="quiz-builder">
          <QuizStartButton
            className="classroom-submit classroom-submit-primary"
            quizId={quizId}
          />
        </div>
      </section>
    </main>
  );
}
