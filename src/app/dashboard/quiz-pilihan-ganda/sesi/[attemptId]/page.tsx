import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { AuthLoading } from "@/components/auth/auth-loading";
import { BrandMark } from "@/components/brand-mark";
import { DashboardNavigation } from "@/components/dashboard-navigation";
import { QuizAttempt } from "@/components/quiz-attempt";
import { requireAuthenticatedClaims } from "@/lib/auth/guards";

type QuizSessionPageProps = {
  params: Promise<{ attemptId: string }>;
  searchParams: Promise<{ teacherReview?: string | string[] }>;
};

export default function QuizSessionPage({
  params,
  searchParams,
}: QuizSessionPageProps) {
  return (
    <Suspense fallback={<AuthLoading />}>
      <QuizSessionContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function QuizSessionContent({
  params,
  searchParams,
}: QuizSessionPageProps) {
  await connection();
  await requireAuthenticatedClaims();
  const [{ attemptId }, query] = await Promise.all([params, searchParams]);
  const showAiAnalysis = query.teacherReview !== "1";

  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <Link aria-label="QuizHub — beranda" className="auth-brand" href="/dashboard">
          <BrandMark />
        </Link>
        <DashboardNavigation />
      </header>

      <section
        aria-label="Sesi pengerjaan quiz"
        className="dashboard-content quiz-feature-page"
      >
        <QuizAttempt
          attemptId={attemptId}
          showAiAnalysis={showAiAnalysis}
        />
      </section>
    </main>
  );
}
