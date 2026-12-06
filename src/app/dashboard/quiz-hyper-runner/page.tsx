import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { AuthLoading } from "@/components/auth/auth-loading";
import { BrandMark } from "@/components/brand-mark";
import { DashboardNavigation } from "@/components/dashboard-navigation";
import { QuizWorkspace } from "@/components/quiz-workspace";
import { requireAuthenticatedClaims } from "@/lib/auth/guards";

export default function HyperRunnerQuizPage() {
  return (
    <Suspense fallback={<AuthLoading />}>
      <HyperRunnerQuizContent />
    </Suspense>
  );
}

async function HyperRunnerQuizContent() {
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
        aria-labelledby="hyper-runner-title"
        className="dashboard-content quiz-feature-page"
      >
        <p className="auth-eyebrow">
          <span aria-hidden="true" />
          MODE PERMAINAN
        </p>
        <h1 id="hyper-runner-title">Hyper Runner Quiz</h1>
        <p className="quiz-feature-intro">
          Buat kuis lari pilihan ganda yang menyenangkan dan mudah dibaca pada handphone.
        </p>
        <QuizWorkspace mode="hyper_runner" />
      </section>
    </main>
  );
}
