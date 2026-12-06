import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { AuthLoading } from "@/components/auth/auth-loading";
import { BrandMark } from "@/components/brand-mark";
import { DashboardNavigation } from "@/components/dashboard-navigation";
import { QuizWorkspace } from "@/components/quiz-workspace";
import { requireAuthenticatedClaims } from "@/lib/auth/guards";

type ClassroomHyperRunnerBuilderPageProps = {
  params: Promise<{ classroomId: string }>;
};

export default function ClassroomHyperRunnerBuilderPage({
  params,
}: ClassroomHyperRunnerBuilderPageProps) {
  return (
    <Suspense fallback={<AuthLoading />}>
      <ClassroomHyperRunnerBuilderContent params={params} />
    </Suspense>
  );
}

async function ClassroomHyperRunnerBuilderContent({
  params,
}: ClassroomHyperRunnerBuilderPageProps) {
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
        aria-labelledby="classroom-hyper-runner-title"
        className="dashboard-content quiz-feature-page"
      >
        <p className="auth-eyebrow">
          <span aria-hidden="true" />
          HYPER RUNNER KHUSUS CLASSROOM
        </p>
        <h1 id="classroom-hyper-runner-title">Buat Hyper Runner untuk kelas</h1>
        <p className="quiz-feature-intro">
          Quiz ini hanya tersedia untuk Classroom ini dan tidak masuk ke koleksi Belajar Mandiri.
        </p>
        <QuizWorkspace classroomId={classroomId} mode="hyper_runner" />
      </section>
    </main>
  );
}
