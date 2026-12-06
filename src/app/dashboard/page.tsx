import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { AuthLoading } from "@/components/auth/auth-loading";
import { BrandMark } from "@/components/brand-mark";
import { DashboardNavigation } from "@/components/dashboard-navigation";
import { QuizMenu } from "@/components/quiz-menu";
import { signOutAction } from "@/app/auth/actions";
import { requireAuthenticatedClaims } from "@/lib/auth/guards";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function metadataName(value: unknown) {
  if (!value || typeof value !== "object") {
    return null;
  }

  const metadata = value as Record<string, unknown>;

  for (const key of ["display_name", "full_name", "name"]) {
    if (typeof metadata[key] === "string" && metadata[key].trim()) {
      return metadata[key].trim();
    }
  }

  return null;
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<AuthLoading />}>
      <DashboardContent />
    </Suspense>
  );
}

async function DashboardContent() {
  await connection();
  const claims = await requireAuthenticatedClaims();
  const email = claims.email ?? "";
  const supabase = await createSupabaseServerClient();
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("id", claims.sub)
    .maybeSingle();

  if (error) {
    throw error;
  }

  const displayName =
    profile?.display_name || metadataName(claims.user_metadata) || email;

  if (!displayName || !email) {
    redirect("/login?error=callback");
  }

  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <Link aria-label="QuizHub — beranda" className="auth-brand" href="/dashboard">
          <BrandMark />
        </Link>
        <DashboardNavigation
          active="independent"
          hideBackButton
          hideHomeButton
        />
        <form action={signOutAction}>
          <button className="dashboard-logout" type="submit">
            Keluar <span aria-hidden="true">↗</span>
          </button>
        </form>
      </header>

      <section aria-labelledby="dashboard-title" className="dashboard-content">
        <p className="auth-eyebrow">
          <span aria-hidden="true" />
          BELAJAR MANDIRI
        </p>
        <h1 id="dashboard-title">Belajar Mandiri</h1>
        <p className="dashboard-welcome">Halo, {displayName}.</p>
        <p className="dashboard-email">{email}</p>
        <div className="dashboard-sections">
          <QuizMenu />
        </div>
      </section>
    </main>
  );
}
