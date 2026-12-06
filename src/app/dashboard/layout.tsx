import type { ReactNode } from "react";
import { HistoryNavigationProvider } from "@/components/history-navigation-provider";

export default function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <HistoryNavigationProvider>
      {children}
    </HistoryNavigationProvider>
  );
}
