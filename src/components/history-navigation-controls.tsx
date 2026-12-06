"use client";


import { LocalizedContent } from "@/lib/app-preferences";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTryHandleHistoryBack } from "@/components/history-navigation-provider";

export function HistoryBackButton({
  fallbackHref,
}: {
  fallbackHref: string;
}) {
  const router = useRouter();
  const tryHandleBack = useTryHandleHistoryBack();

  function handleBack() {
    if (tryHandleBack()) return;
    if (window.history.length > 1) {
      router.back();
      return;
    }
    router.replace(fallbackHref);
  }

  return (
    <LocalizedContent>{<button
      aria-label="Kembali ke halaman sebelumnya"
      className="history-back-button"
      onClick={handleBack}
      type="button"
    >
      <span aria-hidden="true">←</span> Kembali
    </button>}</LocalizedContent>
  );
}

export function HistoryNavigationControls({
  fallbackHref,
  homeHref,
  homeLabel,
  showHome = true,
  showBack = true,
}: {
  fallbackHref: string;
  homeHref: string;
  homeLabel: string;
  showHome?: boolean;
  showBack?: boolean;
}) {
  return (
    <LocalizedContent>{<div className="history-navigation-controls">
      {showBack && <HistoryBackButton fallbackHref={fallbackHref} />}
      {showHome && (
        <Link className="history-home-link" href={homeHref}>
          {homeLabel}
        </Link>
      )}
    </div>}</LocalizedContent>
  );
}
