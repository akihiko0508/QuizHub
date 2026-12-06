"use client";

import Link from "next/link";
import { HistoryNavigationControls } from "@/components/history-navigation-controls";
import {
  LocalizedContent,
  useAppPreferences,
} from "@/lib/app-preferences";

export function DashboardNavigation({
  active,
  hideHomeButton = false,
  hideBackButton = false,
}: {
  active?: "independent" | "classroom" | "progress";
  hideHomeButton?: boolean;
  hideBackButton?: boolean;
}) {
  const { t } = useAppPreferences();

  return (
    <LocalizedContent>{<div className="dashboard-navigation-group">
      <HistoryNavigationControls
        fallbackHref="/dashboard"
        homeHref="/dashboard"
        homeLabel="Home"
        showHome={!hideHomeButton}
        showBack={!hideBackButton}
      />
      <nav aria-label="Area belajar" className="dashboard-navigation">
        <Link
          aria-current={active === "independent" ? "page" : undefined}
          className={active === "independent" ? "is-active" : ""}
          href="/dashboard"
        >
          {t("Belajar Mandiri")}
        </Link>
        <Link
          aria-current={active === "classroom" ? "page" : undefined}
          className={active === "classroom" ? "is-active" : ""}
          href="/dashboard/classroom"
        >
          {t("Classroom")}
        </Link>
        <Link
          aria-current={active === "progress" ? "page" : undefined}
          className={active === "progress" ? "is-active" : ""}
          href="/dashboard/progres"
        >
          {t("Progres Saya")}
        </Link>
      </nav>
    </div>}</LocalizedContent>
  );
}
