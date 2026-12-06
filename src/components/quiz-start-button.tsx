"use client";


import { LocalizedContent } from "@/lib/app-preferences";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

function isAttemptStartResult(
  value: unknown,
): value is { attemptId: string } {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    typeof (value as Record<string, unknown>).attemptId === "string"
  );
}

export function QuizStartButton({
  quizId,
  className = "quiz-play-link",
}: {
  quizId: string;
  className?: string;
}) {
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function startQuiz() {
    setStarting(true);
    setError(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error: rpcError } = await supabase.rpc(
        "begin_manual_quiz_attempt",
        { p_quiz_id: quizId },
      );
      if (rpcError) {
        throw new Error(rpcError.message);
      }
      if (!isAttemptStartResult(data)) {
        throw new Error("Respons sesi quiz tidak sesuai.");
      }

      router.push(
        `/dashboard/quiz-pilihan-ganda/sesi/${encodeURIComponent(data.attemptId)}`,
      );
    } catch (startError) {
      setError(
        startError instanceof Error
          ? startError.message
          : "Quiz belum dapat dimulai. Coba lagi.",
      );
      setStarting(false);
    }
  }

  return (
    <LocalizedContent>{<div className="quiz-start-action">
      <button
        className={className}
        disabled={starting}
        onClick={() => void startQuiz()}
        type="button"
      >
        {starting ? "Menyiapkan..." : "Kerjakan quiz"}
        <span aria-hidden="true">→</span>
      </button>
      {error && (
        <p className="quiz-start-error" role="alert">
          {error}
        </p>
      )}
    </div>}</LocalizedContent>
  );
}
