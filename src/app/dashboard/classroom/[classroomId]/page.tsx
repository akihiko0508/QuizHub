import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { AuthLoading } from "@/components/auth/auth-loading";
import { BrandMark } from "@/components/brand-mark";
import { ClassroomDetail } from "@/components/classroom-detail";
import { DashboardNavigation } from "@/components/dashboard-navigation";
import { requireAuthenticatedClaims } from "@/lib/auth/guards";

type ClassroomDetailPageProps = {
  params: Promise<{ classroomId: string }>;
};

export default function ClassroomDetailPage({
  params,
}: ClassroomDetailPageProps) {
  return (
    <Suspense fallback={<AuthLoading />}>
      <ClassroomDetailContent params={params} />
    </Suspense>
  );
}

async function ClassroomDetailContent({ params }: ClassroomDetailPageProps) {
  await connection();
  const claims = await requireAuthenticatedClaims();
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
        aria-label="Detail Classroom"
        className="dashboard-content classroom-detail-page"
      >
        <ClassroomDetail classroomId={classroomId} userId={claims.sub} />
      </section>
    </main>
  );
}
