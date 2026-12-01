import { Suspense } from "react";
import { connection } from "next/server";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthPanel } from "@/components/auth/auth-panel";
import { AuthLoading } from "@/components/auth/auth-loading";
import { redirectIfAuthenticated } from "@/lib/auth/guards";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { getAllowedAuthDestination } from "@/lib/supabase/site-url";

type LoginPageProps = {
  searchParams: Promise<{
    error?: string;
    message?: string;
    next?: string;
  }>;
};

export default function LoginPage({ searchParams }: LoginPageProps) {
  return (
    <Suspense fallback={<AuthLoading />}>
      <LoginPageContent searchParams={searchParams} />
    </Suspense>
  );
}

async function LoginPageContent({ searchParams }: LoginPageProps) {
  await connection();
  await redirectIfAuthenticated();
  const params = await searchParams;

  return (
    <AuthPanel
      description="Masuk lagi dan lanjutkan perjalanan belajarmu."
      eyebrow="SENANG MELIHATMU KEMBALI"
      title="Selamat datang."
    >
      <AuthForm
        authEnabled={Boolean(getSupabaseConfig())}
        initialMessage={params.error ?? params.message}
        mode="login"
        nextPath={getAllowedAuthDestination(params.next)}
      />
    </AuthPanel>
  );
}
