"use client";


import { LocalizedContent } from "@/lib/app-preferences";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  scheduleFlashcardReview,
  type FlashcardRating,
} from "@/lib/flashcard/scheduler";

type QuizSummary = {
  id: string;
  title: string;
  description: string;
  type: "multiple_choice" | "puzzle";
};

type Flashcard = {
  id: string;
  prompt: string;
  answer: string;
};

type RatingByCard = Record<string, FlashcardRating>;
type Screen = "choose" | "ready" | "study" | "summary";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isQuizSummary(value: unknown): value is Omit<QuizSummary, "type"> {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    typeof value.description === "string"
  );
}

function formatRating(rating: FlashcardRating) {
  if (rating === "easy") return "Mudah";
  if (rating === "medium") return "Sedang";
  return "Sulit";
}

export function FlashcardSession() {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [quizzes, setQuizzes] = useState<QuizSummary[]>([]);
  const [selectedQuiz, setSelectedQuiz] = useState<QuizSummary | null>(null);
  const [retryQuiz, setRetryQuiz] = useState<QuizSummary | null>(null);
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [sessionCardIds, setSessionCardIds] = useState<string[]>([]);
  const [queue, setQueue] = useState<string[]>([]);
  const [ratings, setRatings] = useState<RatingByCard>({});
  const [seenCardIds, setSeenCardIds] = useState<Set<string>>(new Set());
  const [flipped, setFlipped] = useState(false);
  const [screen, setScreen] = useState<Screen>("choose");
  const [sourceMode, setSourceMode] = useState<"quiz" | "custom">("quiz");
  const [loadingQuizzes, setLoadingQuizzes] = useState(true);
  const [draftPrompt, setDraftPrompt] = useState("");
  const [draftAnswer, setDraftAnswer] = useState("");
  const [customCards, setCustomCards] = useState<Flashcard[]>([]);
  const [creatorError, setCreatorError] = useState<string | null>(null);
  const [loadingCards, setLoadingCards] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadQuizzes = useCallback(async () => {
    setLoadingQuizzes(true);
    setError(null);
    try {
      const [manualResult, puzzleResult] = await Promise.all([
        supabase.rpc("list_my_manual_quizzes"),
        supabase.rpc("list_my_puzzle_quizzes"),
      ]);
      if (manualResult.error) throw manualResult.error;
      if (puzzleResult.error) throw puzzleResult.error;

      const manualRows: unknown[] = Array.isArray(manualResult.data)
        ? manualResult.data
        : [];
      const puzzleRows: unknown[] = Array.isArray(puzzleResult.data)
        ? puzzleResult.data
        : [];
      const manual = manualRows
        .filter(isQuizSummary)
        .map((quiz: Omit<QuizSummary, "type">) => ({
          ...quiz,
          type: "multiple_choice" as const,
        }));
      const puzzle = puzzleRows
        .filter(isQuizSummary)
        .map((quiz: Omit<QuizSummary, "type">) => ({
          ...quiz,
          type: "puzzle" as const,
        }));
      setQuizzes([...manual, ...puzzle]);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Quiz individu belum dapat dimuat. Coba lagi.",
      );
    } finally {
      setLoadingQuizzes(false);
    }
  }, [supabase]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void loadQuizzes();
    });
    return () => {
      active = false;
    };
  }, [loadQuizzes]);

  const cardById = useMemo(
    () => new Map(cards.map((card) => [card.id, card])),
    [cards],
  );
  const sessionCards = sessionCardIds
    .map((id) => cardById.get(id))
    .filter((card): card is Flashcard => card !== undefined);
  const currentCard = queue[0] ? cardById.get(queue[0]) : undefined;
  const easyCount = sessionCardIds.filter((id) => ratings[id] === "easy")
    .length;
  const mediumCount = sessionCardIds.filter((id) => ratings[id] === "medium")
    .length;
  const hardCount = sessionCardIds.filter((id) => ratings[id] === "hard")
    .length;
  const masteryPercent = sessionCardIds.length
    ? Math.round((easyCount / sessionCardIds.length) * 100)
    : 0;

  async function selectQuiz(quiz: QuizSummary) {
    setLoadingCards(true);
    setRetryQuiz(quiz);
    setError(null);
    try {
      const { data: questionData, error: questionError } = await supabase
        .from("quiz_questions")
        .select("id, position, prompt")
        .eq("quiz_id", quiz.id)
        .order("position");
      if (questionError) throw questionError;
      if (!Array.isArray(questionData) || questionData.length === 0) {
        throw new Error("Quiz ini belum memiliki soal untuk dipelajari.");
      }

      const questions = questionData.filter(
        (question): question is {
          id: string;
          position: number;
          prompt: string;
        } =>
          isRecord(question) &&
          typeof question.id === "string" &&
          typeof question.position === "number" &&
          typeof question.prompt === "string",
      );
      if (questions.length !== questionData.length) {
        throw new Error("Data soal quiz tidak sesuai.");
      }

      const { data: optionData, error: optionError } = await supabase
        .from("quiz_options")
        .select("question_id, position, option_text, is_correct")
        .in("question_id", questions.map((question) => question.id))
        .order("position");
      if (optionError) throw optionError;
      if (!Array.isArray(optionData)) {
        throw new Error("Jawaban quiz belum dapat dimuat.");
      }

      const optionsByQuestion = new Map<string, string[]>();
      for (const option of optionData) {
        if (
          !isRecord(option) ||
          typeof option.question_id !== "string" ||
          typeof option.option_text !== "string" ||
          typeof option.is_correct !== "boolean"
        ) {
          throw new Error("Data jawaban quiz tidak sesuai.");
        }
        if (option.is_correct) {
          const correctAnswers = optionsByQuestion.get(option.question_id) ??
            [];
          correctAnswers.push(option.option_text);
          optionsByQuestion.set(option.question_id, correctAnswers);
        }
      }

      const nextCards = questions.map((question) => {
        const correctAnswers = optionsByQuestion.get(question.id) ?? [];
        if (correctAnswers.length !== 1) {
          throw new Error(
            `Soal "${question.prompt}" harus memiliki satu jawaban benar.`,
          );
        }
        return {
          id: question.id,
          prompt: question.prompt,
          answer: correctAnswers[0],
        };
      });

      setSelectedQuiz(quiz);
      setRetryQuiz(null);
      setCards(nextCards);
      setScreen("ready");
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Soal quiz belum dapat dimuat. Coba lagi.",
      );
    } finally {
      setLoadingCards(false);
    }
  }

  function startSession(cardIds: string[]) {
    setSessionCardIds(cardIds);
    setQueue(cardIds);
    setRatings({});
    setSeenCardIds(new Set());
    setFlipped(false);
    setScreen("study");
  }

  function rateCurrentCard(rating: FlashcardRating) {
    if (!currentCard) return;

    const nextRatings = { ...ratings, [currentCard.id]: rating };
    const nextSeenCardIds = new Set(seenCardIds);
    nextSeenCardIds.add(currentCard.id);
    const nextQueue = scheduleFlashcardReview(queue, currentCard.id, rating);

    setRatings(nextRatings);
    setSeenCardIds(nextSeenCardIds);
    setQueue(nextQueue);
    setFlipped(false);

    if (
      nextQueue.length === 0 ||
      sessionCardIds.every((id) => nextRatings[id] === "easy")
    ) {
      setScreen("summary");
    }
  }

  function resetToQuizList() {
    setSelectedQuiz(null);
    setRetryQuiz(null);
    setCards([]);
    setSessionCardIds([]);
    setQueue([]);
    setRatings({});
    setSeenCardIds(new Set());
    setFlipped(false);
    setError(null);
    setScreen("choose");
  }

  function addCustomCard() {
    const prompt = draftPrompt.trim();
    const answer = draftAnswer.trim();
    if (!prompt || !answer) {
      setCreatorError("Pertanyaan dan jawaban tidak boleh kosong.");
      return;
    }
    if (prompt.length > 500 || answer.length > 500) {
      setCreatorError("Teks terlalu panjang (maksimal 500 karakter).");
      return;
    }
    setCreatorError(null);
    setCustomCards((cards) => [
      ...cards,
      { id: `custom-${Date.now()}-${cards.length}`, prompt, answer },
    ]);
    setDraftPrompt("");
    setDraftAnswer("");
  }

  function removeCustomCard(id: string) {
    setCustomCards((cards) => cards.filter((card) => card.id !== id));
  }

  function startCustomSession() {
    if (customCards.length === 0) {
      setCreatorError("Tambahkan minimal satu kartu terlebih dahulu.");
      return;
    }
    setCreatorError(null);
    setCards(customCards);
    setSelectedQuiz({
      id: "custom",
      title: "Kartu buatan sendiri",
      description: `${customCards.length} kartu`,
      type: "multiple_choice",
    });
    setRetryQuiz(null);
    setScreen("ready");
  }
    if (screen === "choose") {
    return (
      <LocalizedContent>{<section aria-labelledby="flashcard-choose-title" className="flashcard-workspace">
        <div className="flashcard-section-heading">
          <div>
            <p className="classroom-panel-label">SUMBER BELAJAR</p>
            <h2 id="flashcard-choose-title">Pilih quiz untuk dipelajari</h2>
            <p>Flashcard hanya mengambil quiz milikmu di Belajar Mandiri.</p>
          </div>
          <span aria-hidden="true" className="flashcard-heading-mark">Q</span>
        </div>

        <div className="flashcard-source-tabs" role="tablist">
          <button
            className={`flashcard-source-tab${sourceMode === "quiz" ? " is-active" : ""}`}
            onClick={() => setSourceMode("quiz")}
            role="tab"
            type="button"
          >
            Dari quiz
          </button>
          <button
            className={`flashcard-source-tab${sourceMode === "custom" ? " is-active" : ""}`}
            onClick={() => setSourceMode("custom")}
            role="tab"
            type="button"
          >
            Buat sendiri
          </button>
        </div>

        {sourceMode === "custom" ? (
          <div className="flashcard-creator">
            <div className="flashcard-creator-form">
              <label className="flashcard-creator-label" htmlFor="flashcard-prompt">
                Pertanyaan
              </label>
              <textarea
                className="flashcard-creator-input"
                id="flashcard-prompt"
                onChange={(event) => setDraftPrompt(event.target.value)}
                placeholder="Tulis pertanyaan di sini…"
                rows={3}
                value={draftPrompt}
              />
              <label className="flashcard-creator-label" htmlFor="flashcard-answer">
                Jawaban
              </label>
              <textarea
                className="flashcard-creator-input"
                id="flashcard-answer"
                onChange={(event) => setDraftAnswer(event.target.value)}
                placeholder="Tulis jawaban di sini…"
                rows={2}
                value={draftAnswer}
              />
              {creatorError && (
                <p className="flashcard-feedback" role="alert">
                  {creatorError}
                </p>
              )}
              <button
                className="flashcard-secondary-button"
                onClick={addCustomCard}
                type="button"
              >
                + Tambah kartu
              </button>
            </div>

            <div className="flashcard-creator-preview">
              <p className="classroom-panel-label">PRATINJAU KARTU</p>
              <div className="flashcard-flip-card" aria-hidden="true">
                <span className="flashcard-face flashcard-face-front">
                  <span className="flashcard-face-label">PERTANYAAN</span>
                  <strong>{draftPrompt.trim() || "Pertanyaanmu akan muncul di sini"}</strong>
                </span>
              </div>
            </div>

            {customCards.length > 0 && (
              <div className="flashcard-custom-list">
                <p className="classroom-panel-label">
                  KARTU DIBUAT · {customCards.length}
                </p>
                <ul>
                  {customCards.map((card) => (
                    <li className="flashcard-custom-item" key={card.id}>
                      <div>
                        <strong>{card.prompt}</strong>
                        <span>{card.answer}</span>
                      </div>
                      <button
                        className="flashcard-text-button"
                        onClick={() => removeCustomCard(card.id)}
                        type="button"
                      >
                        Hapus
                      </button>
                    </li>
                  ))}
                </ul>
                <button
                  className="flashcard-primary-button"
                  onClick={startCustomSession}
                  type="button"
                >
                  Mulai belajar <span aria-hidden="true">→</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            {error && (
          <div className="flashcard-feedback" role="alert">
            <p>{error}</p>
            <button
              onClick={() =>
                retryQuiz ? void selectQuiz(retryQuiz) : void loadQuizzes()}
              type="button"
            >
              Coba lagi
            </button>
          </div>
        )}

        {loadingQuizzes ? (
          <p aria-live="polite" className="flashcard-loading">
            Memuat quiz individu…
          </p>
        ) : quizzes.length > 0 ? (
          <div className="flashcard-quiz-grid">
            {quizzes.map((quiz) => (
              <button
                className="flashcard-quiz-option"
                disabled={loadingCards}
                key={quiz.id}
                onClick={() => void selectQuiz(quiz)}
                type="button"
              >
                <span className={`flashcard-quiz-type flashcard-quiz-type-${quiz.type}`}>
                  {quiz.type === "puzzle" ? "PUZZLE" : "PILIHAN GANDA"}
                </span>
                <strong>{quiz.title}</strong>
                <span className="flashcard-quiz-description">
                  {quiz.description || "Belajar dengan kartu tanya-jawab."}
                </span>
                <span aria-hidden="true" className="flashcard-quiz-arrow">→</span>
              </button>
            ))}
          </div>
        ) : (
          !error && (
            <div className="flashcard-empty">
              <span aria-hidden="true" className="flashcard-empty-icon">?</span>
              <h3>Belum ada quiz untuk dipelajari</h3>
              <p>Buat quiz pilihan ganda atau Puzzle di Belajar Mandiri terlebih dahulu.</p>
              <Link className="flashcard-primary-link" href="/dashboard/quiz-pilihan-ganda">
                Buat quiz
              </Link>
            </div>
          )
        )}

        {loadingCards && (
          <p aria-live="polite" className="flashcard-loading">
            Menyiapkan kartu belajar…
          </p>
        )}
        </>
        )}
      </section>}</LocalizedContent>
    );
  }

  if (screen === "ready" && selectedQuiz) {
    return (
      <LocalizedContent>{<section aria-labelledby="flashcard-ready-title" className="flashcard-ready">
        <div className="flashcard-ready-icon" aria-hidden="true">✦</div>
        <p className="classroom-panel-label">SIAP BELAJAR</p>
        <h2 id="flashcard-ready-title">{selectedQuiz.title}</h2>
        <p>
          {cards.length} kartu · pertanyaan ada di sisi depan, jawaban benar di sisi belakang.
        </p>
        <div className="flashcard-ready-actions">
          <button
            className="flashcard-primary-button"
            onClick={() => startSession(cards.map((card) => card.id))}
            type="button"
          >
            Mulai belajar <span aria-hidden="true">→</span>
          </button>
          <button className="flashcard-secondary-button" onClick={resetToQuizList} type="button">
            Pilih quiz lain
          </button>
        </div>
      </section>}</LocalizedContent>
    );
  }

  if (screen === "study" && currentCard && selectedQuiz) {
    const previousRating = ratings[currentCard.id];

    return (
      <LocalizedContent>{<section aria-labelledby="flashcard-study-title" className="flashcard-study">
        <div className="flashcard-study-top">
          <div>
            <p className="classroom-panel-label">SEDANG DIPELAJARI</p>
            <h2 id="flashcard-study-title">{selectedQuiz.title}</h2>
          </div>
          <button className="flashcard-text-button" onClick={resetToQuizList} type="button">
            Ganti quiz
          </button>
        </div>

        <div className="flashcard-progress-panel">
          <div className="flashcard-progress-copy">
            <span>{seenCardIds.size} dari {sessionCardIds.length} kartu sudah dinilai</span>
            <strong>{masteryPercent}% dikuasai</strong>
          </div>
          <div
            aria-label={`${masteryPercent}% kartu dikuasai`}
            className="flashcard-progress-track"
            role="progressbar"
            aria-valuemax={100}
            aria-valuemin={0}
            aria-valuenow={masteryPercent}
          >
            <span style={{ width: `${masteryPercent}%` }} />
          </div>
          <div aria-label="Ringkasan pemahaman saat ini" className="flashcard-rating-counts">
            <span><i className="flashcard-dot easy" /> Mudah <b>{easyCount}</b></span>
            <span><i className="flashcard-dot medium" /> Sedang <b>{mediumCount}</b></span>
            <span><i className="flashcard-dot hard" /> Sulit <b>{hardCount}</b></span>
          </div>
        </div>

        <div className="flashcard-card-stage">
          <div className="flashcard-card-meta">
            <span>KARTU {seenCardIds.size + (seenCardIds.has(currentCard.id) ? 0 : 1)} / {sessionCardIds.length}</span>
            {previousRating && (
              <span className={`flashcard-last-rating rating-${previousRating}`}>
                ULANGAN · SEBELUMNYA {formatRating(previousRating).toUpperCase()}
              </span>
            )}
          </div>
          <button
            aria-label={flipped ? "Balik kartu ke pertanyaan" : "Balik kartu untuk melihat jawaban"}
            aria-pressed={flipped}
            className={`flashcard-flip-card${flipped ? " is-flipped" : ""}`}
            onClick={() => setFlipped((value) => !value)}
            type="button"
          >
            <span aria-hidden={flipped} className="flashcard-face flashcard-face-front">
              <span className="flashcard-face-label">PERTANYAAN</span>
              <strong>{currentCard.prompt}</strong>
              <span className="flashcard-flip-hint">Ketuk untuk melihat jawaban</span>
            </span>
            <span aria-hidden={!flipped} className="flashcard-face flashcard-face-back">
              <span className="flashcard-face-label">JAWABAN</span>
              <strong>{currentCard.answer}</strong>
              <span className="flashcard-flip-hint">Ketuk untuk kembali ke pertanyaan</span>
            </span>
          </button>
          <p className="flashcard-rating-prompt">
            {flipped ? "Seberapa baik kamu mengingatnya?" : "Balik kartu untuk melihat jawaban."}
          </p>
          <div aria-label="Tingkat pemahaman" className="flashcard-rating-actions">
            <button
              className="flashcard-rating-button easy"
              disabled={!flipped}
              onClick={() => rateCurrentCard("easy")}
              type="button"
            >
              <strong>Mudah</strong>
              <span>Sudah dikuasai</span>
            </button>
            <button
              className="flashcard-rating-button medium"
              disabled={!flipped}
              onClick={() => rateCurrentCard("medium")}
              type="button"
            >
              <strong>Sedang</strong>
              <span>Perlu diulang</span>
            </button>
            <button
              className="flashcard-rating-button hard"
              disabled={!flipped}
              onClick={() => rateCurrentCard("hard")}
              type="button"
            >
              <strong>Sulit</strong>
              <span>Prioritas belajar</span>
            </button>
          </div>
          {seenCardIds.size === sessionCardIds.length && (
            <button
              className="flashcard-finish-button"
              onClick={() => setScreen("summary")}
              type="button"
            >
              Akhiri sesi dan lihat ringkasan
            </button>
          )}
        </div>
      </section>}</LocalizedContent>
    );
  }

  if (screen === "summary" && selectedQuiz) {
    const needsReview = sessionCards.filter(
      (card) => ratings[card.id] !== "easy",
    );
    return (
      <LocalizedContent>{<section aria-labelledby="flashcard-summary-title" className="flashcard-summary">
        <div className="flashcard-summary-hero">
          <span aria-hidden="true" className="flashcard-summary-spark">✦</span>
          <p className="classroom-panel-label">RINGKASAN BELAJAR</p>
          <h2 id="flashcard-summary-title">Ringkasan sesi</h2>
          <p>{selectedQuiz.title}</p>
          <div
            className="flashcard-mastery-ring"
            style={{
              background: `conic-gradient(var(--lime) ${masteryPercent * 3.6}deg, #e8e4ff 0deg)`,
            }}
          >
            <span>{masteryPercent}<small>%</small></span>
          </div>
          <strong>Penguasaan materi</strong>
        </div>

        <div className="flashcard-summary-grid">
          <div className="flashcard-summary-stat total">
            <span>Total kartu</span>
            <strong>{sessionCardIds.length}</strong>
          </div>
          <div className="flashcard-summary-stat easy">
            <span>Mudah · dikuasai</span>
            <strong>{easyCount}</strong>
          </div>
          <div className="flashcard-summary-stat medium">
            <span>Sedang · perlu diulang</span>
            <strong>{mediumCount}</strong>
          </div>
          <div className="flashcard-summary-stat hard">
            <span>Sulit · prioritas belajar</span>
            <strong>{hardCount}</strong>
          </div>
        </div>

        <div className="flashcard-summary-actions">
          {needsReview.length > 0 && (
            <button
              className="flashcard-primary-button"
              onClick={() => startSession(needsReview.map((card) => card.id))}
              type="button"
            >
              Ulangi kartu yang masih perlu dipelajari
            </button>
          )}
          <button className="flashcard-secondary-button" onClick={resetToQuizList} type="button">
            Pilih quiz lain
          </button>
        </div>
      </section>}</LocalizedContent>
    );
  }

  return (
    <LocalizedContent>{<div className="flashcard-feedback" role="alert">
      <p>Kartu berikutnya tidak tersedia.</p>
      <button onClick={resetToQuizList} type="button">Pilih quiz lain</button>
    </div>}</LocalizedContent>
  );
}
