import { Suspense } from "react";
import { connection } from "next/server";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthPanel } from "@/components/auth/auth-panel";
import { AuthLoading } from "@/components/auth/auth-loading";
import { redirectIfAuthenticated } from "@/lib/auth/guards";
import { getSupabaseConfig } from "@/lib/supabase/config";

type RegisterPageProps = {
  searchParams: Promise<{ error?: string }>;
};

export default function RegisterPage({
  searchParams,
}: RegisterPageProps) {
  return (
    <Suspense fallback={<AuthLoading />}>
      <RegisterPageContent searchParams={searchParams} />
    </Suspense>
  );
}

async function RegisterPageContent({
  searchParams,
}: RegisterPageProps) {
  await connection();
  await redirectIfAuthenticated();
  const params = await searchParams;

  return (
    <AuthPanel
      description="Buat akun dan mulai belajar dengan cara yang lebih hidup."
      eyebrow="LANGKAH PERTAMA"
      title="Mulai dari sini."
    >
      <AuthForm
        authEnabled={Boolean(getSupabaseConfig())}
        initialMessage={params.error}
        mode="register"
      />
    </AuthPanel>
  );
}
