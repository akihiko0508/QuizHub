import { Suspense } from "react";
import { connection } from "next/server";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthPanel } from "@/components/auth/auth-panel";
import { AuthLoading } from "@/components/auth/auth-loading";
import { redirectIfAuthenticated } from "@/lib/auth/guards";
import { getSupabaseConfig } from "@/lib/supabase/config";

type ForgotPasswordPageProps = {
  searchParams: Promise<{ message?: string }>;
};

export default function ForgotPasswordPage({
  searchParams,
}: ForgotPasswordPageProps) {
  return (
    <Suspense fallback={<AuthLoading />}>
      <ForgotPasswordPageContent searchParams={searchParams} />
    </Suspense>
  );
}

async function ForgotPasswordPageContent({
  searchParams,
}: ForgotPasswordPageProps) {
  await connection();
  await redirectIfAuthenticated();
  const params = await searchParams;

  return (
    <AuthPanel
      description="Masukkan email akunmu. Jika terdaftar, kami akan mengirimkan tautan untuk mengatur ulang kata sandi."
      eyebrow="AKUN QUIZHUB"
      title="Lupa kata sandi?"
    >
      <AuthForm
        authEnabled={Boolean(getSupabaseConfig())}
        initialMessage={params.message}
        mode="forgot"
      />
    </AuthPanel>
  );
}
