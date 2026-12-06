"use client";


import { LocalizedContent } from "@/lib/app-preferences";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { getAuthRedirectUrl } from "@/lib/supabase/site-url";

export type AuthFormMode = "login" | "register" | "forgot" | "reset";

type AuthFormProps = {
  mode: AuthFormMode;
  authEnabled: boolean;
  initialMessage?: string;
  nextPath?: string;
};

function getErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message.toLowerCase() : "";

  if (message.includes("invalid login credentials")) {
    return "Email atau kata sandi tidak sesuai.";
  }
  if (message.includes("user already registered")) {
    return "Email ini sudah terdaftar. Silakan masuk.";
  }
  if (message.includes("password should be at least")) {
    return "Kata sandi terlalu pendek. Gunakan kata sandi yang lebih panjang.";
  }
  if (message.includes("email not confirmed")) {
    return "Email belum dikonfirmasi. Periksa kotak masuk untuk tautan konfirmasi.";
  }
  if (message.includes("rate limit") || message.includes("too many requests")) {
    return "Terlalu banyak percobaan. Silakan tunggu sebentar lalu coba lagi.";
  }
  if (message.includes("weak_password")) {
    return "Kata sandi belum cukup kuat. Gunakan kombinasi yang lebih aman.";
  }
  if (message.includes("same_password")) {
    return "Kata sandi baru harus berbeda dari kata sandi sebelumnya.";
  }

  return "Permintaan belum berhasil. Periksa data dan koneksi, lalu coba lagi.";
}

function getInitialNotice(mode: AuthFormMode, message?: string) {
  if (!message) {
    return null;
  }

  if (message === "setup") {
    return {
      kind: "error" as const,
      text: "Autentikasi belum dikonfigurasi. Periksa pengaturan Supabase proyek.",
    };
  }
  if (message === "callback" || message === "oauth") {
    return {
      kind: "error" as const,
      text: "Proses autentikasi tidak berhasil. Silakan coba kembali.",
    };
  }
  if (message === "signed-out") {
    return {
      kind: "success" as const,
      text: "Kamu telah keluar dari akun.",
    };
  }
  if (message === "password-updated") {
    return {
      kind: "success" as const,
      text: "Kata sandi berhasil diperbarui. Silakan masuk.",
    };
  }
  if (message === "email-sent" && mode === "forgot") {
    return {
      kind: "success" as const,
      text: "Jika email terdaftar, tautan untuk mengatur ulang kata sandi akan dikirim.",
    };
  }

  return null;
}

export function AuthForm({
  mode,
  authEnabled,
  initialMessage,
  nextPath = "/dashboard",
}: AuthFormProps) {
  const router = useRouter();
  const initialNotice = getInitialNotice(mode, initialMessage);
  const [notice, setNotice] = useState(initialNotice);
  const [busy, setBusy] = useState(false);

  const isRegister = mode === "register";
  const isForgot = mode === "forgot";
  const isReset = mode === "reset";
  const isLogin = mode === "login";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);

    if (!authEnabled) {
      setNotice({
        kind: "error",
        text: "Autentikasi belum dikonfigurasi. Periksa variabel Supabase.",
      });
      return;
    }

    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") ?? "").trim();
    const password = String(formData.get("password") ?? "");
    const passwordConfirmation = String(
      formData.get("passwordConfirmation") ?? "",
    );
    const displayName = String(formData.get("displayName") ?? "").trim();

    if (!isReset && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setNotice({ kind: "error", text: "Masukkan alamat email yang valid." });
      return;
    }

    if ((isRegister || isReset) && password.length < 8) {
      setNotice({
        kind: "error",
        text: "Kata sandi harus terdiri dari minimal 8 karakter.",
      });
      return;
    }

    if ((isRegister || isReset) && password !== passwordConfirmation) {
      setNotice({ kind: "error", text: "Konfirmasi kata sandi tidak cocok." });
      return;
    }

    if (isRegister && displayName.length < 2) {
      setNotice({
        kind: "error",
        text: "Nama harus terdiri dari minimal 2 karakter.",
      });
      return;
    }

    setBusy(true);

    try {
      const supabase = createSupabaseBrowserClient();

      if (isRegister) {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: getAuthRedirectUrl(
              "/auth/callback?next=%2Fdashboard",
            ),
            data: { display_name: displayName },
          },
        });

        if (error) {
          throw error;
        }

        if (!data.session) {
          setNotice({
            kind: "success",
            text: "Pendaftaran berhasil. Periksa email untuk mengonfirmasi akun sebelum masuk.",
          });
          return;
        }

        router.replace("/dashboard");
        router.refresh();
        return;
      }

      if (isLogin) {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (error) {
          throw error;
        }

        router.replace(nextPath);
        router.refresh();
        return;
      }

      if (isForgot) {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: getAuthRedirectUrl(
            "/auth/callback?next=%2Freset-password",
          ),
        });

        if (error) {
          throw error;
        }

        setNotice({
          kind: "success",
          text: "Jika email terdaftar, tautan untuk mengatur ulang kata sandi akan dikirim.",
        });
        return;
      }

      if (isReset) {
        const { error } = await supabase.auth.updateUser({ password });

        if (error) {
          throw error;
        }

        router.replace("/login?message=password-updated");
        router.refresh();
      }
    } catch (error) {
      setNotice({ kind: "error", text: getErrorMessage(error) });
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogleSignIn() {
    setNotice(null);

    if (!authEnabled) {
      setNotice({
        kind: "error",
        text: "Autentikasi belum dikonfigurasi. Periksa variabel Supabase.",
      });
      return;
    }

    setBusy(true);

    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: getAuthRedirectUrl(
            "/auth/callback?next=%2Fdashboard",
          ),
        },
      });

      if (error) {
        throw error;
      }
    } catch (error) {
      setNotice({ kind: "error", text: getErrorMessage(error) });
      setBusy(false);
    }
  }

  return (
    <LocalizedContent>{<div className="auth-form-wrap">
      {notice && (
        <p
          aria-live="polite"
          className={`auth-notice auth-notice-${notice.kind}`}
          role={notice.kind === "error" ? "alert" : "status"}
        >
          {notice.text}
        </p>
      )}

      {(isLogin || isRegister) && (
        <>
          <button
            className="auth-google-button"
            disabled={busy}
            onClick={handleGoogleSignIn}
            type="button"
          >
            <GoogleIcon />
            Lanjutkan dengan Google
          </button>
          <div aria-hidden="true" className="auth-divider">
            <span />
            <span>atau dengan email</span>
            <span />
          </div>
        </>
      )}

      <form className="auth-form" onSubmit={handleSubmit}>
        {isRegister && (
          <label className="auth-field">
            <span>Nama</span>
            <input
              autoComplete="name"
              maxLength={80}
              name="displayName"
              placeholder="Nama yang ingin ditampilkan"
              required
            />
          </label>
        )}

        {!isReset && (
          <label className="auth-field">
            <span>Email</span>
            <input
              autoComplete="email"
              maxLength={254}
              name="email"
              placeholder="nama@email.com"
              required
              type="email"
            />
          </label>
        )}

        {!isForgot && (
          <label className="auth-field">
            <span>{isReset ? "Kata sandi baru" : "Kata sandi"}</span>
            <input
              autoComplete={
                isRegister
                  ? "new-password"
                  : isReset
                    ? "new-password"
                    : "current-password"
              }
              minLength={isRegister || isReset ? 8 : undefined}
              name="password"
              placeholder="Minimal 8 karakter"
              required
              type="password"
            />
          </label>
        )}

        {(isRegister || isReset) && (
          <label className="auth-field">
            <span>Ulangi kata sandi</span>
            <input
              autoComplete="new-password"
              minLength={8}
              name="passwordConfirmation"
              placeholder="Masukkan kembali kata sandi"
              required
              type="password"
            />
          </label>
        )}

        {isLogin && (
          <div className="auth-form-meta">
            <Link href="/forgot-password">Lupa kata sandi?</Link>
          </div>
        )}

        <button
          className="auth-submit-button"
          disabled={busy}
          type="submit"
        >
          {busy ? "Memproses..." : getSubmitLabel(mode)}
          {!busy && <span aria-hidden="true">↗</span>}
        </button>
      </form>

      <p className="auth-switch">
        {isLogin ? (
          <>
            Belum punya akun? <Link href="/register">Daftar</Link>
          </>
        ) : isRegister ? (
          <>
            Sudah punya akun? <Link href="/login">Masuk</Link>
          </>
        ) : isForgot || isReset ? (
          <>
            Ingat kata sandi? <Link href="/login">Masuk</Link>
          </>
        ) : null}
      </p>
    </div>}</LocalizedContent>
  );
}

function getSubmitLabel(mode: AuthFormMode) {
  switch (mode) {
    case "login":
      return "Masuk ke QuizHub";
    case "register":
      return "Buat akun";
    case "forgot":
      return "Kirim tautan reset";
    case "reset":
      return "Simpan kata sandi baru";
  }
}

function GoogleIcon() {
  return (
    <LocalizedContent>{<svg aria-hidden="true" className="auth-google-icon" viewBox="0 0 24 24">
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1Z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.99 7.28-2.65l-3.57-2.77c-.99.66-2.25 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.15v2.84A11 11 0 0 0 12 23Z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.15a11 11 0 0 0 0 9.9l3.69-2.84Z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.36c1.62 0 3.08.56 4.23 1.67l3.17-3.17C17.45 2.09 14.97 1 12 1a11 11 0 0 0-9.85 6.05l3.69 2.84C6.71 7.29 9.14 5.36 12 5.36Z"
        fill="#EA4335"
      />
    </svg>}</LocalizedContent>
  );
}
