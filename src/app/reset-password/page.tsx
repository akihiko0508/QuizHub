import { Suspense } from "react";
import { connection } from "next/server";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthPanel } from "@/components/auth/auth-panel";
import { AuthLoading } from "@/components/auth/auth-loading";
import { requireAuthenticatedClaims } from "@/lib/auth/guards";

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<AuthLoading />}>
      <ResetPasswordContent />
    </Suspense>
  );
}

async function ResetPasswordContent() {
  await connection();
  await requireAuthenticatedClaims();

  return (
    <AuthPanel
      description="Pilih kata sandi baru untuk melindungi akun QuizHub-mu."
      eyebrow="PENGATURAN AKUN"
      title="Buat kata sandi baru."
    >
      <AuthForm authEnabled mode="reset" />
    </AuthPanel>
  );
}
