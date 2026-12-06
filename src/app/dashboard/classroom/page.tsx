import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { AuthLoading } from "@/components/auth/auth-loading";
import { BrandMark } from "@/components/brand-mark";
import { ClassroomWorkspace } from "@/components/classroom-workspace";
import { DashboardNavigation } from "@/components/dashboard-navigation";
import { requireAuthenticatedClaims } from "@/lib/auth/guards";

export default function ClassroomPage() {
  return (
    <Suspense fallback={<AuthLoading />}>
      <ClassroomContent />
    </Suspense>
  );
}

async function ClassroomContent() {
  await connection();
  const claims = await requireAuthenticatedClaims();

  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <Link aria-label="QuizHub — beranda" className="auth-brand" href="/dashboard">
          <BrandMark />
        </Link>
        <DashboardNavigation active="classroom" />
      </header>

      <section
        aria-labelledby="classroom-page-title"
        className="dashboard-content"
      >
        <p className="auth-eyebrow">
          <span aria-hidden="true" />
          BELAJAR BERSAMA
        </p>
        <h1 id="classroom-page-title">Classroom</h1>
        <p className="dashboard-page-intro">
          Kelola ruang kelas, bagikan quiz, atau gabung dengan kode dari guru.
        </p>
        <ClassroomWorkspace userId={claims.sub} />
      </section>
    </main>
  );
}
