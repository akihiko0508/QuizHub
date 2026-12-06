"use client";


import { LocalizedContent } from "@/lib/app-preferences";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { ArcadeAttemptResult } from "@/lib/arcade-quiz-result";

type LearningAnalysis = {
  ringkasan: string;
  kekuatan: string[];
  materiPerluDipelajari: Array<{
    nomorSoal: number;
    temuan: string;
    penjelasan: string;
    saran: string;
  }>;
  langkahLanjut: string[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isLearningAnalysis(value: unknown): value is LearningAnalysis {
  return (
    isRecord(value) &&
    typeof value.ringkasan === "string" &&
    Array.isArray(value.kekuatan) &&
    value.kekuatan.every((item) => typeof item === "string") &&
    Array.isArray(value.materiPerluDipelajari) &&
    value.materiPerluDipelajari.every(
      (item) =>
        isRecord(item) &&
        typeof item.nomorSoal === "number" &&
        typeof item.temuan === "string" &&
        typeof item.penjelasan === "string" &&
        typeof item.saran === "string",
    ) &&
    Array.isArray(value.langkahLanjut) &&
    value.langkahLanjut.every((item) => typeof item === "string")
  );
}

export function ArcadeQuizResult({
  attempt,
  autoAnalyze = false,
}: {
  attempt: ArcadeAttemptResult;
  autoAnalyze?: boolean;
}) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [aiConsent, setAiConsent] = useState(false);
  const [analysis, setAnalysis] = useState<LearningAnalysis | null>(null);
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const requestInFlight = useRef(false);
  const autoRequestStarted = useRef(false);

  const generateAnalysis = useCallback(
    async (retry = false) => {
      if (!attempt.attemptId || requestInFlight.current) return;
      if (!retry && (analysis || generatedAt)) return;

      requestInFlight.current = true;
      setAnalysisLoading(true);
      setAnalysisError(null);
      try {
        const { data, error } = await supabase.functions.invoke(
          "analyze-classroom-results",
          {
            body: {
              attemptId: attempt.attemptId,
              attemptType: "arcade",
            },
          },
        );
        if (error) {
          let message = error.message;
          if (
            error instanceof FunctionsHttpError &&
            error.context instanceof Response
          ) {
            try {
              const responseBody: unknown = await error.context.json();
              if (
                isRecord(responseBody) &&
                typeof responseBody.error === "string"
              ) {
                message = responseBody.error;
              }
            } catch {
              // Keep the Functions client message when the response is not JSON.
            }
          }
          throw new Error(message);
        }

        if (
          !isRecord(data) ||
          !isLearningAnalysis(data.analysis) ||
          typeof data.generatedAt !== "string"
        ) {
          throw new Error("Respons analisis belajar tidak sesuai.");
        }
        setAnalysis(data.analysis);
        setGeneratedAt(data.generatedAt);
      } catch (error) {
        setAnalysisError(
          error instanceof Error
            ? error.message
            : "Analisis belajar belum dapat dibuat. Silakan coba lagi.",
        );
      } finally {
        requestInFlight.current = false;
        setAnalysisLoading(false);
      }
    },
    [analysis, attempt.attemptId, generatedAt, supabase],
  );

  useEffect(() => {
    if (!autoAnalyze || !attempt.attemptId || autoRequestStarted.current) {
      return;
    }
    autoRequestStarted.current = true;
    setAiConsent(true);
    void generateAnalysis(true);
  }, [attempt.attemptId, autoAnalyze, generateAnalysis]);

  const percentage = Math.round(
    (attempt.score / attempt.totalQuestions) * 100,
  );

  return (
    <LocalizedContent>{<div className="arcade-container arcade-result">
      <div className="quiz-result-summary">
        <p className="classroom-panel-label">HASIL ARCADE QUIZ</p>
        <h2>{attempt.title}</h2>
        <p className="quiz-result-score">
          {attempt.score} dari {attempt.totalQuestions} benar
        </p>
        <p className="quiz-result-percentage">{percentage}% akurasi</p>
        <p className="quiz-section-description">
          Skor: {attempt.score * 100} · Karakter:{" "}
          {attempt.character === "male" ? "Laki-laki" : "Perempuan"}
        </p>
        <p className="quiz-section-description">
          Setiap jawaban, kunci, dan status benar/salah tersimpan di hasil ini.
        </p>
      </div>

      {attempt.attemptId ? (
        <section aria-labelledby="arcade-ai-title" className="quiz-ai-section">
          <div className="quiz-ai-heading">
            <div>
              <p className="classroom-panel-label">ANALISIS HASIL BELAJAR</p>
              <h3 id="arcade-ai-title">Yuk pahami hasil Arcade-mu</h3>
            </div>
            {(!analysis || analysisError) && (
              <button
                className="classroom-submit classroom-submit-primary"
                disabled={!aiConsent || analysisLoading}
                onClick={() => void generateAnalysis(true)}
                type="button"
              >
                {analysisLoading && (
                  <span aria-hidden="true" className="quiz-ai-spinner" />
                )}
                {analysisLoading
                  ? "Menganalisis..."
                  : analysisError
                    ? "Coba analisis lagi"
                    : "Buat analisis AI"}
              </button>
            )}
          </div>
          <label className="quiz-ai-consent">
            <input
              checked={aiConsent || autoAnalyze}
              disabled={autoAnalyze || analysisLoading || analysis !== null}
              onChange={(event) => setAiConsent(event.target.checked)}
              type="checkbox"
            />
            <span>
              Saya setuju soal, jawaban yang dipilih, kunci jawaban, dan skor
              diproses Google Gemini untuk membuat analisis. Nama dan akun
              tidak dikirim.
            </span>
          </label>
          {analysisLoading && (
            <div
              aria-live="polite"
              className="quiz-ai-loading quiz-analysis-loading"
              role="status"
            >
              <p>AI sedang menyiapkan ringkasan dan saran belajar untukmu...</p>
              <div aria-hidden="true" className="quiz-ai-loading-track">
                <span />
              </div>
            </div>
          )}
          {analysisError && (
            <p
              className="classroom-feedback classroom-feedback-error"
              role="alert"
            >
              {analysisError}
            </p>
          )}
          {analysis && (
            <div className="quiz-ai-result">
              <p className="quiz-ai-summary">{analysis.ringkasan}</p>
              {generatedAt && (
                <p className="quiz-ai-timestamp">
                  Dibuat{" "}
                  {new Intl.DateTimeFormat("id-ID", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }).format(new Date(generatedAt))}
                </p>
              )}
              {analysis.kekuatan.length > 0 && (
                <section aria-labelledby="arcade-ai-strength-title">
                  <h4 id="arcade-ai-strength-title">Yang sudah kamu kuasai</h4>
                  <ul>
                    {analysis.kekuatan.map((strength, index) => (
                      <li key={`${index}-${strength}`}>{strength}</li>
                    ))}
                  </ul>
                </section>
              )}
              {analysis.materiPerluDipelajari.length > 0 && (
                <section aria-labelledby="arcade-ai-focus-title">
                  <h4 id="arcade-ai-focus-title">
                    Bagian yang bisa kamu pelajari lagi
                  </h4>
                  <div className="quiz-ai-focus-list">
                    {analysis.materiPerluDipelajari.map((focus) => (
                      <article key={focus.nomorSoal}>
                        <span>SOAL {focus.nomorSoal}</span>
                        <p>{focus.temuan}</p>
                        <strong>Penjelasan</strong>
                        <p>{focus.penjelasan}</p>
                        <strong>Coba lakukan</strong>
                        <p>{focus.saran}</p>
                      </article>
                    ))}
                  </div>
                </section>
              )}
              {analysis.langkahLanjut.length > 0 && (
                <section aria-labelledby="arcade-ai-next-title">
                  <h4 id="arcade-ai-next-title">Langkah belajar berikutnya</h4>
                  <ol>
                    {analysis.langkahLanjut.map((step, index) => (
                      <li key={`${index}-${step}`}>{step}</li>
                    ))}
                  </ol>
                </section>
              )}
            </div>
          )}
        </section>
      ) : (
        <p className="classroom-feedback classroom-feedback-error" role="status">
          Hasil belum tersimpan, jadi analisis AI belum tersedia.
        </p>
      )}

      <div className="quiz-question-list">
        {attempt.questions.map((question, questionIndex) => {
          const selected = question.options.find((option) => option.selected);
          const correct = question.options.find((option) => option.isCorrect);
          const answeredCorrectly = selected?.isCorrect === true;

          return (
            <article className="quiz-review-card" key={question.id}>
              <p className="quiz-review-status">
                Soal {questionIndex + 1} ·{" "}
                {answeredCorrectly ? "Benar" : "Perlu dipelajari"}
              </p>
              <h3>{question.prompt}</h3>
              <ul>
                {question.options.map((option) => (
                  <li
                    className={[
                      option.isCorrect ? "quiz-review-correct" : "",
                      option.selected && !option.isCorrect
                        ? "quiz-review-wrong"
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    key={option.id}
                  >
                    {option.text}
                    {option.isCorrect && (
                      <span className="quiz-review-tag">Jawaban benar</span>
                    )}
                    {option.selected && (
                      <span className="quiz-review-tag quiz-review-selected-tag">
                        Jawaban yang dipilih
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              {!selected && correct && (
                <p className="quiz-review-empty-answer">
                  Tidak ada jawaban yang tersimpan.
                </p>
              )}
            </article>
          );
        })}
      </div>

      <div className="arcade-result-actions">
        <Link className="arcade-btn" href="/dashboard/arcade-quiz">
          Mainkan kembali
        </Link>
        <Link href="/dashboard/progres">Lihat Progres Saya</Link>
      </div>
    </div>}</LocalizedContent>
  );
}
