import type { Metadata } from "next";
import { AppPreferencesProvider } from "@/lib/app-preferences";
import "./globals.css";

export const metadata: Metadata = {
  title: "QuizHub — Belajar jadi lebih hidup",
  description:
    "QuizHub adalah ruang belajar interaktif untuk rasa ingin tahu yang besar.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <AppPreferencesProvider>{children}</AppPreferencesProvider>
      </body>
    </html>
  );
}
