import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { AuthLoading } from "@/components/auth/auth-loading";
import { BrandMark } from "@/components/brand-mark";
import { DashboardNavigation } from "@/components/dashboard-navigation";
import { ArcadeQuizRunner } from "@/components/arcade-quiz-runner";
import { requireAuthenticatedClaims } from "@/lib/auth/guards";

export default function ArcadeQuizPage() {
  return (
    <Suspense fallback={<AuthLoading />}>
      <ArcadeQuizContent />
    </Suspense>
  );
}

async function ArcadeQuizContent() {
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
      <section aria-labelledby="arcade-quiz-title" className="dashboard-content quiz-feature-page">
        <h1 id="arcade-quiz-title">Arcade Quiz</h1>
        <ArcadeQuizRunner />
      </section>
    </main>
  );
}
