"use client";


import { LocalizedContent } from "@/lib/app-preferences";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { JigsawPuzzle } from "@/components/jigsaw-puzzle";
import { HyperRunnerQuiz } from "@/components/hyper-runner-quiz";

const PUZZLE_IMAGE_BUCKET = "puzzle-illustrations";
const SIGNED_IMAGE_URL_SECONDS = 24 * 60 * 60;

type AttemptOption = {
  id: string;
  text: string;
  isCorrect: boolean | null;
  selected: boolean | null;
};

type AttemptQuestion = {
  id: string;
  prompt: string;
  puzzleImagePath: string | null;
  options: AttemptOption[];
};

type AttemptView = {
  attemptId: string;
  quizId: string;
  quizType: "multiple_choice" | "puzzle" | "hyper_runner";
  title: string;
  description: string;
  startedAt: string;
  endsAt: string | null;
  submittedAt: string | null;
  score: number | null;
  totalQuestions: number;
  timedOut: boolean;
  questions: AttemptQuestion[];
};

type QuizLearningAnalysis = {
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

function isAttemptView(value: unknown): value is AttemptView {
  if (!isRecord(value) || !Array.isArray(value.questions)) return false;
  return (
    typeof value.attemptId === "string" &&
    typeof value.quizId === "string" &&
    (value.quizType === "multiple_choice" ||
      value.quizType === "puzzle" ||
      value.quizType === "hyper_runner") &&
    typeof value.title === "string" &&
    typeof value.description === "string" &&
    typeof value.startedAt === "string" &&
    (value.endsAt === null || typeof value.endsAt === "string") &&
    (value.submittedAt === null || typeof value.submittedAt === "string") &&
    (value.score === null || typeof value.score === "number") &&
    typeof value.totalQuestions === "number" &&
    typeof value.timedOut === "boolean" &&
    value.questions.every(
      (question) =>
        isRecord(question) &&
        typeof question.id === "string" &&
        typeof question.prompt === "string" &&
        (question.puzzleImagePath === null ||
          typeof question.puzzleImagePath === "string") &&
        Array.isArray(question.options) &&
        question.options.every(
          (option) =>
            isRecord(option) &&
            typeof option.id === "string" &&
            typeof option.text === "string" &&
            (option.isCorrect === null ||
              typeof option.isCorrect === "boolean") &&
            (option.selected === null || typeof option.selected === "boolean"),
        ),
    )
  );
}

function isQuizLearningAnalysis(value: unknown): value is QuizLearningAnalysis {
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

function formatTime(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

export function QuizAttempt({
  attemptId,
  showAiAnalysis = true,
}: {
  attemptId: string;
  showAiAnalysis?: boolean;
}) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const saveQueue = useRef<Record<string, Promise<void>>>({});
  const submitting = useRef(false);
  const [attempt, setAttempt] = useState<AttemptView | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [puzzleImageUrls, setPuzzleImageUrls] = useState<Record<string, string>>(
    {},
  );
  const [solvedPuzzleQuestions, setSolvedPuzzleQuestions] = useState<
    Record<string, boolean>
  >({});
  const [secondsRemaining, setSecondsRemaining] = useState<number | null>(null);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [useAiAnalysis, setUseAiAnalysis] = useState(true);
  const [aiAnalysis, setAiAnalysis] = useState<QuizLearningAnalysis | null>(null);
  const [aiGeneratedAt, setAiGeneratedAt] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const aiRequestInFlight = useRef(false);
  const aiAnalysisRequested = useRef(false);

  useEffect(() => {
    let active = true;

    async function loadAttempt() {
      try {
        const { data, error: rpcError } = await supabase.rpc(
          "get_manual_quiz_attempt",
          { p_attempt_id: attemptId },
        );

        if (!active) return;

        if (rpcError || !isAttemptView(data)) {
          setError(
            rpcError?.message ??
              "Respons sesi quiz tidak sesuai. Periksa penerapan migrasi database.",
          );
          return;
        }

        const selectedAnswers: Record<string, string> = {};
        const answeredPuzzleQuestions: Record<string, boolean> = {};
        const signedUrls: Record<string, string> = {};
        for (const question of data.questions) {
          const selected = question.options.find(
            (option) => option.selected === true,
          );
          if (selected) {
            selectedAnswers[question.id] = selected.id;
            if (data.quizType === "puzzle") {
              answeredPuzzleQuestions[question.id] = true;
            }
          }
        }

        if (data.quizType === "puzzle" && !data.submittedAt) {
          const imageEntries = await Promise.all(
            data.questions.map(async (question, index) => {
              if (!question.puzzleImagePath) {
                throw new Error(
                  `Ilustrasi untuk soal ${index + 1} tidak ditemukan.`,
                );
              }
              const { data: imageData, error: imageError } = await supabase
                .storage
                .from(PUZZLE_IMAGE_BUCKET)
                .createSignedUrl(
                  question.puzzleImagePath,
                  SIGNED_IMAGE_URL_SECONDS,
                );
              if (imageError || !imageData?.signedUrl) {
                throw new Error(
                  imageError?.message ??
                    `Ilustrasi untuk soal ${index + 1} belum dapat dimuat.`,
                );
              }
              return [question.id, imageData.signedUrl] as const;
            }),
          );
          for (const [questionId, signedUrl] of imageEntries) {
            signedUrls[questionId] = signedUrl;
          }
        }

        if (!active) return;
        setAttempt(data);
        setAnswers(selectedAnswers);
        setSolvedPuzzleQuestions(answeredPuzzleQuestions);
        setPuzzleImageUrls(signedUrls);
        if (data.endsAt && !data.submittedAt) {
          setSecondsRemaining(
            Math.max(
              0,
              Math.ceil((Date.parse(data.endsAt) - Date.now()) / 1000),
            ),
          );
        }
      } catch (loadError) {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Sesi quiz belum dapat dimuat.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadAttempt();
    return () => {
      active = false;
    };
  }, [attemptId, supabase]);

  const generateLearningAnalysis = useCallback(
    async (retry = false) => {
      if (aiRequestInFlight.current || (!retry && aiAnalysisRequested.current)) {
        return;
      }

      aiRequestInFlight.current = true;
      aiAnalysisRequested.current = true;
      setAiLoading(true);
      setAiError(null);
      try {
        const { data, error: functionError } = await supabase.functions.invoke(
          "analyze-classroom-results",
          { body: { attemptId } },
        );
        if (functionError) {
          let message = functionError.message;
          if (
            functionError instanceof FunctionsHttpError &&
            functionError.context instanceof Response
          ) {
            try {
              const responseBody: unknown = await functionError.context.json();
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
          !isQuizLearningAnalysis(data.analysis) ||
          typeof data.generatedAt !== "string"
        ) {
          throw new Error("Respons analisis belajar tidak sesuai.");
        }
        setAiAnalysis(data.analysis);
        setAiGeneratedAt(data.generatedAt);
      } catch (analysisError) {
        setAiError(
          analysisError instanceof Error
            ? analysisError.message
            : "Analisis belajar belum dapat dibuat. Silakan coba lagi.",
        );
      } finally {
        aiRequestInFlight.current = false;
        setAiLoading(false);
      }
    },
    [attemptId, supabase],
  );

  useEffect(() => {
    if (!attempt || attempt.submittedAt) return;

    const intervalId = window.setInterval(() => {
      void (async () => {
        const { data, error: rpcError } = await supabase.rpc(
          "get_manual_quiz_attempt",
          { p_attempt_id: attemptId },
        );
        if (rpcError) {
          setError(rpcError.message);
          return;
        }
        if (isAttemptView(data) && data.submittedAt !== null) {
          setAttempt(data);
          setError(null);
          if (showAiAnalysis && useAiAnalysis) {
            void generateLearningAnalysis();
          }
        }
      })();
    }, 5000);

    return () => window.clearInterval(intervalId);
  }, [
    attempt,
    attemptId,
    generateLearningAnalysis,
    showAiAnalysis,
    supabase,
    useAiAnalysis,
  ]);

  const submitAttempt = useCallback(async () => {
    if (submitting.current || !attempt || attempt.submittedAt) return;
    submitting.current = true;
    setSaving(true);
    setError(null);

    try {
      await Promise.all(Object.values(saveQueue.current));
      const { data, error: rpcError } = await supabase.rpc(
        "submit_manual_quiz_attempt",
        {
          p_attempt_id: attemptId,
          p_answers: attempt.questions
            .filter((question) => answers[question.id])
            .map((question) => ({
              questionId: question.id,
              optionId: answers[question.id],
            })),
        },
      );

      if (rpcError) {
        throw new Error(rpcError.message);
      }
      if (!isAttemptView(data) || data.submittedAt === null) {
        throw new Error("Hasil pengerjaan belum dapat dimuat.");
      }
      setAttempt(data);
      if (showAiAnalysis && useAiAnalysis) {
        void generateLearningAnalysis();
      }
    } catch (submitError) {
      submitting.current = false;
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Jawaban belum dapat dikirim. Coba lagi.",
      );
    } finally {
      setSaving(false);
    }
  }, [
    answers,
    attempt,
    attemptId,
    generateLearningAnalysis,
    showAiAnalysis,
    supabase,
    useAiAnalysis,
  ]);

  useEffect(() => {
    if (
      !attempt?.endsAt ||
      attempt.submittedAt ||
      attempt.quizType === "hyper_runner"
    ) return;

    const timer = window.setInterval(() => {
      const remaining = Math.max(
        0,
        Math.ceil((Date.parse(attempt.endsAt as string) - Date.now()) / 1000),
      );
      setSecondsRemaining(remaining);
      if (remaining === 0) {
        void submitAttempt();
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [attempt, submitAttempt]);

  function chooseAnswer(questionId: string, optionId: string) {
    setAnswers((current) => ({ ...current, [questionId]: optionId }));
    setError(null);
    const previous = saveQueue.current[questionId] ?? Promise.resolve();
    saveQueue.current[questionId] = previous
      .catch(() => undefined)
      .then(async () => {
        const { error: saveError } = await supabase.rpc(
          "save_manual_quiz_attempt_answer",
          {
            p_attempt_id: attemptId,
            p_question_id: questionId,
            p_option_id: optionId,
          },
        );
        if (saveError) throw new Error(saveError.message);
      })
      .catch((saveError: unknown) => {
        setError(
          saveError instanceof Error
            ? saveError.message
            : "Jawaban belum dapat tersimpan.",
        );
      });
  }

  async function chooseRunnerAnswer(
    questionId: string,
    optionId: string,
  ): Promise<boolean> {
    setAnswers((current) => ({ ...current, [questionId]: optionId }));
    setError(null);
    const { data, error: saveError } = await supabase.rpc(
      "save_manual_quiz_runner_answer_feedback",
      {
        p_attempt_id: attemptId,
        p_question_id: questionId,
        p_option_id: optionId,
      },
    );
    if (saveError) {
      setError(saveError.message);
      throw new Error(saveError.message);
    }
    if (typeof data !== "boolean") {
      const message = "Respons feedback jawaban tidak sesuai.";
      setError(message);
      throw new Error(message);
    }
    return data;
  }

  if (loading) {
    return <LocalizedContent>{<p className="classroom-empty">Memuat sesi quiz...</p>}</LocalizedContent>;
  }

  if (!attempt) {
    return (
      <LocalizedContent>{<p className="classroom-feedback classroom-feedback-error" role="alert">
        {error ?? "Sesi quiz tidak ditemukan."}
      </p>}</LocalizedContent>
    );
  }

  const isComplete = attempt.submittedAt !== null;
  const percentage =
    isComplete && attempt.score !== null && attempt.totalQuestions > 0
      ? Math.round((attempt.score / attempt.totalQuestions) * 100)
      : null;

  if (!isComplete && attempt.quizType === "hyper_runner") {
    return (
      <LocalizedContent>{<HyperRunnerQuiz
        questions={attempt.questions}
        onAnswer={chooseRunnerAnswer}
        onSubmit={() => void submitAttempt()}
        title={attempt.title}
      />}</LocalizedContent>
    );
  }

  if (isComplete) {
    return (
      <LocalizedContent>{<section aria-labelledby="quiz-result-title" className="quiz-builder">
        <p className="quiz-ended-notice" role="status">
          {attempt.timedOut
            ? "Waktu habis. Sesi pengerjaan telah berakhir."
            : "Sesi pengerjaan telah berakhir."}
        </p>
        <div className="quiz-result-summary">
          <p className="classroom-panel-label">HASIL PENGERJAAN</p>
          <h2 id="quiz-result-title">{attempt.title}</h2>
          <p className="quiz-result-score">
            {attempt.score} dari {attempt.totalQuestions} benar
          </p>
          <p className="quiz-result-percentage">{percentage}%</p>
          <p className="quiz-section-description">
            Jawaban dan kunci jawaban untuk setiap soal ada di bawah.
          </p>
        </div>

        {showAiAnalysis && (
          <section
            aria-labelledby="quiz-ai-title"
            className="quiz-ai-section"
          >
            <div className="quiz-ai-heading">
              <div>
                <p className="classroom-panel-label">ANALISIS HASIL BELAJAR</p>
                <h3 id="quiz-ai-title">Yuk pahami hasil quiz-mu</h3>
              </div>
              {(!aiAnalysis || aiError) && (
                <button
                  className="classroom-submit classroom-submit-primary"
                  disabled={aiLoading}
                  onClick={() => void generateLearningAnalysis(true)}
                  type="button"
                >
                  {aiLoading && (
                    <span aria-hidden="true" className="quiz-ai-spinner" />
                  )}
                  {aiLoading
                    ? "Menganalisis..."
                    : aiError
                      ? "Coba analisis lagi"
                      : "Buat analisis AI"}
                </button>
              )}
            </div>
            <p className="quiz-ai-disclosure">
              Analisis menggunakan soal, jawaban yang kamu pilih, kunci
              jawaban, dan skor. Data nama serta akun tidak dikirim ke Google
              Gemini.
            </p>
            {aiLoading && (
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
            {aiError && (
              <p
                className="classroom-feedback classroom-feedback-error"
                role="alert"
              >
                {aiError}
              </p>
            )}
            {aiAnalysis && (
              <div className="quiz-ai-result">
                <p className="quiz-ai-summary">{aiAnalysis.ringkasan}</p>
                {aiGeneratedAt && (
                  <p className="quiz-ai-timestamp">
                    Dibuat {new Intl.DateTimeFormat("id-ID", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(aiGeneratedAt))}
                  </p>
                )}
                {aiAnalysis.kekuatan.length > 0 && (
                  <section aria-labelledby="quiz-ai-strength-title">
                    <h4 id="quiz-ai-strength-title">Yang sudah kamu kuasai</h4>
                    <ul>
                      {aiAnalysis.kekuatan.map((strength, index) => (
                        <li key={`${index}-${strength}`}>{strength}</li>
                      ))}
                    </ul>
                  </section>
                )}
                {aiAnalysis.materiPerluDipelajari.length > 0 && (
                  <section aria-labelledby="quiz-ai-focus-title">
                    <h4 id="quiz-ai-focus-title">
                      Bagian yang bisa kamu pelajari lagi
                    </h4>
                    <div className="quiz-ai-focus-list">
                      {aiAnalysis.materiPerluDipelajari.map((focus) => (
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
                {aiAnalysis.langkahLanjut.length > 0 && (
                  <section aria-labelledby="quiz-ai-next-title">
                    <h4 id="quiz-ai-next-title">Langkah belajar berikutnya</h4>
                    <ol>
                      {aiAnalysis.langkahLanjut.map((step, index) => (
                        <li key={`${index}-${step}`}>{step}</li>
                      ))}
                    </ol>
                  </section>
                )}
              </div>
            )}
          </section>
        )}

        <div className="quiz-question-list">
          {attempt.questions.map((question, questionIndex) => {
            const correct = question.options.find(
              (option) => option.isCorrect === true,
            );
            const selected = question.options.find(
              (option) => option.selected === true,
            );
            const answeredCorrectly =
              selected !== undefined && selected.isCorrect === true;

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
                {!selected && (
                  <p className="quiz-review-unanswered">
                    Belum ada jawaban dipilih. Jawaban benar: {correct?.text}
                  </p>
                )}
              </article>
            );
          })}
        </div>

        <Link
          className="quiz-secondary-button quiz-result-action"
          href={
            attempt.quizType === "puzzle"
              ? "/dashboard/quiz-puzzle"
              : "/dashboard/quiz-pilihan-ganda"
          }
        >
          {attempt.quizType === "puzzle"
            ? "Pilih quiz Puzzle lain"
            : "Pilih quiz lain"}
        </Link>
      </section>}</LocalizedContent>
    );
  }

  const currentQuestion = attempt.questions[currentQuestionIndex];
  const answeredCount = Object.keys(answers).length;
  const progress = Math.round(
    (answeredCount / attempt.totalQuestions) * 100,
  );
  const solvedPuzzleCount = Object.values(solvedPuzzleQuestions).filter(
    Boolean,
  ).length;
  const puzzleLocked =
    attempt.quizType === "puzzle" &&
    !solvedPuzzleQuestions[currentQuestion.id];
  const currentPuzzleImageUrl = puzzleImageUrls[currentQuestion.id];
  const isLastQuestion =
    currentQuestionIndex === attempt.questions.length - 1;

  return (
    <LocalizedContent>{<section aria-labelledby="quiz-attempt-title" className="quiz-attempt">
      <div className="quiz-attempt-heading">
        <div>
          <p className="classroom-panel-label">SEDANG MENGERJAKAN</p>
          <h2 id="quiz-attempt-title">{attempt.title}</h2>
          <p className="quiz-attempt-counter">
            Soal {currentQuestionIndex + 1} dari {attempt.totalQuestions}
          </p>
        </div>
        {attempt.endsAt ? (
          <div
            aria-label={`Sisa waktu ${formatTime(secondsRemaining ?? 0)}`}
            className={`quiz-countdown ${
              (secondsRemaining ?? 0) <= 60 ? "quiz-countdown-low" : ""
            }`}
            role="timer"
          >
            {formatTime(secondsRemaining ?? 0)}
          </div>
        ) : (
          <span className="quiz-unlimited-badge">Tanpa batas waktu</span>
        )}
      </div>

      {attempt.endsAt && secondsRemaining === 0 && (
        <p className="quiz-ended-notice" role="status">
          Waktu habis. Mengakhiri sesi pengerjaan...
        </p>
      )}

      {error && (
        <p className="classroom-feedback classroom-feedback-error" role="alert">
          {error}
        </p>
      )}

      <div
        aria-label={`Progres pengerjaan: ${answeredCount} dari ${attempt.totalQuestions} soal dijawab${
          attempt.quizType === "puzzle"
            ? `, ${solvedPuzzleCount} dari ${attempt.totalQuestions} puzzle selesai`
            : ""
        }`}
        className="quiz-progress"
        role="group"
      >
        <div className="quiz-progress-heading">
          <span>Progres pengerjaan</span>
          <span>
            {answeredCount}/{attempt.totalQuestions} dijawab
          </span>
        </div>
        <div
          aria-valuemax={100}
          aria-valuemin={0}
          aria-valuenow={progress}
          className="quiz-progress-track"
          role="progressbar"
        >
          <span style={{ width: `${progress}%` }} />
        </div>
        {attempt.quizType === "puzzle" && (
          <p className="quiz-puzzle-solved-count">
            Puzzle selesai: {solvedPuzzleCount}/{attempt.totalQuestions}
          </p>
        )}
        <div aria-label="Pilih nomor soal" className="quiz-question-nav">
          {attempt.questions.map((question, questionIndex) => (
            <button
              aria-current={
                questionIndex === currentQuestionIndex ? "step" : undefined
              }
              aria-label={`Soal ${questionIndex + 1}${
                answers[question.id] ? ", sudah dijawab" : ", belum dijawab"
              }${
                attempt.quizType === "puzzle"
                  ? solvedPuzzleQuestions[question.id]
                    ? ", puzzle selesai"
                    : ", puzzle belum selesai"
                  : ""
              }`}
              className={[
                "quiz-question-nav-item",
                questionIndex === currentQuestionIndex
                  ? "quiz-question-nav-current"
                  : "",
                answers[question.id] ? "quiz-question-nav-answered" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              key={question.id}
              onClick={() => setCurrentQuestionIndex(questionIndex)}
              type="button"
            >
              {questionIndex + 1}
            </button>
          ))}
        </div>
      </div>

      {attempt.quizType === "puzzle" && currentPuzzleImageUrl && (
        <JigsawPuzzle
          attemptId={attempt.attemptId}
          imageUrl={currentPuzzleImageUrl}
          key={`${attempt.attemptId}:${currentQuestion.id}`}
          onSolved={() =>
            setSolvedPuzzleQuestions((current) => ({
              ...current,
              [currentQuestion.id]: true,
            }))
          }
          questionId={currentQuestion.id}
        />
      )}
      {attempt.quizType === "puzzle" && !currentPuzzleImageUrl && (
        <p className="classroom-feedback classroom-feedback-error" role="alert">
          Ilustrasi puzzle untuk soal ini belum dapat dimuat. Muat ulang halaman
          atau hubungi guru.
        </p>
      )}

      <fieldset
        className={`quiz-active-question ${
          puzzleLocked ? "quiz-puzzle-question-locked" : ""
        }`}
        disabled={
          puzzleLocked ||
          !currentPuzzleImageUrl && attempt.quizType === "puzzle" ||
          saving ||
          secondsRemaining === 0
        }
      >
        <legend>Soal {currentQuestionIndex + 1}</legend>
        <div
          aria-hidden={puzzleLocked}
          className="quiz-puzzle-question-content"
        >
          <p className="quiz-attempt-prompt">{currentQuestion.prompt}</p>
          <div className="quiz-attempt-options">
            {currentQuestion.options.map((option, optionIndex) => (
              <label
                className={`quiz-attempt-option ${
                  answers[currentQuestion.id] === option.id
                    ? "quiz-attempt-option-selected"
                    : ""
                }`}
                key={option.id}
              >
                <span aria-hidden="true" className="quiz-option-letter">
                  {String.fromCharCode(65 + optionIndex)}
                </span>
                <input
                  checked={answers[currentQuestion.id] === option.id}
                  disabled={saving || secondsRemaining === 0}
                  name={`answer-${currentQuestion.id}`}
                  onChange={() => chooseAnswer(currentQuestion.id, option.id)}
                  type="radio"
                />
                <span>{option.text}</span>
              </label>
            ))}
          </div>
        </div>
        {puzzleLocked && (
          <p className="quiz-puzzle-lock-hint">
            Selesaikan puzzle di atas untuk membuka soal dan pilihan jawaban.
          </p>
        )}
      </fieldset>

      <div className="quiz-submit-row">
        {showAiAnalysis && (
          <label className="quiz-ai-consent">
            <input
              checked={useAiAnalysis}
              onChange={(event) => setUseAiAnalysis(event.target.checked)}
              type="checkbox"
            />
            <span>
              Buat analisis belajar AI setelah quiz selesai. Soal, jawaban, dan
              skor akan diproses Google Gemini; nama dan akun tidak dikirim.
            </span>
          </label>
        )}
        <p aria-live="polite" className="quiz-save-state">
          {saving
            ? "Menyimpan jawaban..."
            : "Setiap pilihan akan disimpan otomatis."}
        </p>
        <div className="quiz-step-actions">
          <button
            className="quiz-secondary-button"
            disabled={currentQuestionIndex === 0 || saving}
            onClick={() =>
              setCurrentQuestionIndex((index) => Math.max(0, index - 1))
            }
            type="button"
          >
            ← Sebelumnya
          </button>
          {isLastQuestion ? (
            <button
              className="classroom-submit classroom-submit-primary"
              disabled={saving}
              onClick={() => void submitAttempt()}
              type="button"
            >
              {saving ? "Mengakhiri..." : "Selesaikan quiz"}
            </button>
          ) : (
            <button
              className="classroom-submit classroom-submit-primary"
              disabled={saving}
              onClick={() =>
                setCurrentQuestionIndex((index) =>
                  Math.min(attempt.questions.length - 1, index + 1),
                )
              }
              type="button"
            >
              Soal berikutnya →
            </button>
          )}
        </div>
      </div>
    </section>}</LocalizedContent>
  );
}
