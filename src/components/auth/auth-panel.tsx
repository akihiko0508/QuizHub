import Link from "next/link";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/brand-mark";

type AuthPanelProps = {
  children: ReactNode;
  eyebrow: string;
  title: string;
  description: string;
};

export function AuthPanel({
  children,
  eyebrow,
  title,
  description,
}: AuthPanelProps) {
  return (
    <main className="auth-page">
      <header className="auth-header">
        <Link aria-label="QuizHub — beranda" className="auth-brand" href="/">
          <BrandMark />
        </Link>
        <Link className="auth-home-link" href="/">
          Kembali ke beranda <span aria-hidden="true">↗</span>
        </Link>
      </header>

      <section aria-labelledby="auth-title" className="auth-card">
        <p className="auth-eyebrow">
          <span aria-hidden="true" />
          {eyebrow}
        </p>
        <h1 id="auth-title">{title}</h1>
        <p className="auth-description">{description}</p>
        {children}
      </section>

      <footer className="auth-footer">
        <span>© 2026 QuizHub</span>
        <span>Ruang kecil untuk rasa ingin tahu yang besar.</span>
      </footer>
    </main>
  );
}
