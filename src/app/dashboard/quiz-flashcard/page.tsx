import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { AuthLoading } from "@/components/auth/auth-loading";
import { BrandMark } from "@/components/brand-mark";
import { DashboardNavigation } from "@/components/dashboard-navigation";
import { FlashcardSession } from "@/components/flashcard-session";
import { requireAuthenticatedClaims } from "@/lib/auth/guards";

export default function FlashcardPage() {
  return (
    <Suspense fallback={<AuthLoading />}>
      <FlashcardContent />
    </Suspense>
  );
}

async function FlashcardContent() {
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
        aria-labelledby="flashcard-title"
        className="dashboard-content quiz-feature-page"
      >
        <p className="auth-eyebrow">
          <span aria-hidden="true" />FITUR BELAJAR
        </p>
        <h1 id="flashcard-title">Flashcard</h1>
        <p className="quiz-feature-intro">
          Pelajari materi melalui kartu tanya-jawab. Balik kartu untuk melihat
          jawaban dan nilai pemahamanmu.
        </p>
        <FlashcardSession />
      </section>
    </main>
  );
}
