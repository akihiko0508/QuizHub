import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { AuthLoading } from "@/components/auth/auth-loading";
import { BrandMark } from "@/components/brand-mark";
import { DashboardNavigation } from "@/components/dashboard-navigation";
import { ClassroomAssignmentReport } from "@/components/classroom-assignment-report";
import { requireAuthenticatedClaims } from "@/lib/auth/guards";

type ClassroomReportPageProps = {
  params: Promise<{ classroomId: string; assignmentId: string }>;
};

export default function ClassroomReportPage({
  params,
}: ClassroomReportPageProps) {
  return (
    <Suspense fallback={<AuthLoading />}>
      <ClassroomReportContent params={params} />
    </Suspense>
  );
}

async function ClassroomReportContent({ params }: ClassroomReportPageProps) {
  await connection();
  await requireAuthenticatedClaims();
  const { classroomId, assignmentId } = await params;

  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <Link aria-label="QuizHub — beranda" className="auth-brand" href="/dashboard">
          <BrandMark />
        </Link>
        <DashboardNavigation active="classroom" />
      </header>

      <section
        aria-label="Laporan hasil quiz classroom"
        className="dashboard-content report-page"
      >
        <ClassroomAssignmentReport
          assignmentId={assignmentId}
          classroomId={classroomId}
        />
      </section>
    </main>
  );
}
