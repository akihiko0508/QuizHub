import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AuthLoading } from "@/components/auth/auth-loading";
import { ArcadeQuizResult } from "@/components/arcade-quiz-result";
import { BrandMark } from "@/components/brand-mark";
import { DashboardNavigation } from "@/components/dashboard-navigation";
import { requireAuthenticatedClaims } from "@/lib/auth/guards";
import {
  isArcadeAttemptResult,
} from "@/lib/arcade-quiz-result";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type ArcadeQuizResultPageProps = {
  params: Promise<{ attemptId: string }>;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default function ArcadeQuizResultPage({
  params,
}: ArcadeQuizResultPageProps) {
  return (
    <Suspense fallback={<AuthLoading />}>
      <ArcadeQuizResultContent params={params} />
    </Suspense>
  );
}

async function ArcadeQuizResultContent({
  params,
}: ArcadeQuizResultPageProps) {
  await connection();
  await requireAuthenticatedClaims();
  const { attemptId } = await params;
  if (!UUID_PATTERN.test(attemptId)) notFound();

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc(
    "get_my_arcade_quiz_attempt",
    { p_attempt_id: attemptId },
  );
  if (error?.code === "42501") notFound();
  if (error) throw error;

  if (!isArcadeAttemptResult(data) || data.attemptId !== attemptId) {
    throw new Error("Respons hasil Arcade tidak sesuai format.");
  }

  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <Link aria-label="QuizHub — beranda" className="auth-brand" href="/dashboard">
          <BrandMark />
        </Link>
        <DashboardNavigation />
      </header>

      <section
        aria-label="Hasil Arcade Quiz"
        className="dashboard-content quiz-feature-page"
      >
        <ArcadeQuizResult attempt={data} />
      </section>
    </main>
  );
}
