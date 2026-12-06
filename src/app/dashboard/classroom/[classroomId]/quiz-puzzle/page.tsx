import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { AuthLoading } from "@/components/auth/auth-loading";
import { BrandMark } from "@/components/brand-mark";
import { DashboardNavigation } from "@/components/dashboard-navigation";
import { QuizWorkspace } from "@/components/quiz-workspace";
import { requireAuthenticatedClaims } from "@/lib/auth/guards";

type ClassroomPuzzleBuilderPageProps = {
  params: Promise<{ classroomId: string }>;
};

export default function ClassroomPuzzleBuilderPage({
  params,
}: ClassroomPuzzleBuilderPageProps) {
  return (
    <Suspense fallback={<AuthLoading />}>
      <ClassroomPuzzleBuilderContent params={params} />
    </Suspense>
  );
}

async function ClassroomPuzzleBuilderContent({
  params,
}: ClassroomPuzzleBuilderPageProps) {
  await connection();
  await requireAuthenticatedClaims();
  const { classroomId } = await params;

  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <Link aria-label="QuizHub — beranda" className="auth-brand" href="/dashboard">
          <BrandMark />
        </Link>
        <DashboardNavigation active="classroom" />
      </header>

      <section
        aria-labelledby="classroom-puzzle-builder-title"
        className="dashboard-content quiz-feature-page"
      >
        <p className="auth-eyebrow">
          <span aria-hidden="true" />
          QUIZ PUZZLE KHUSUS CLASSROOM
        </p>
        <h1 id="classroom-puzzle-builder-title">Buat quiz Puzzle</h1>
        <p className="quiz-feature-intro">
          Quiz ini hanya tersedia untuk Classroom ini dan tidak masuk ke
          koleksi Belajar Mandiri.
        </p>
        <QuizWorkspace classroomId={classroomId} mode="puzzle" />
      </section>
    </main>
  );
}
