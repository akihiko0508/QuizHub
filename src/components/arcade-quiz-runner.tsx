"use client";


import { LocalizedContent } from "@/lib/app-preferences";
import { useCallback, useEffect, useRef, useState, useMemo } from "react";
import type { FormEvent } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  fileToBase64,
  getFunctionErrorMessage,
  getSourceFileValidationError,
  isGeneratedQuestionList,
  SOURCE_FILE_ACCEPT,
} from "@/lib/quiz-source-generator";
import { ArcadeQuizResult } from "@/components/arcade-quiz-result";
import { ArcadeCharacterPreview } from "@/components/arcade-character-preview";
import {
  isArcadeAttemptResult,
  type ArcadeAttemptResult,
} from "@/lib/arcade-quiz-result";
import {
  ArcadeRunnerGameplay,
  type ArcadeRunnerOption,
  type ArcadeRunnerQuestion,
} from "@/components/arcade-runner-gameplay";
import { useRegisterHistoryBack } from "@/components/history-navigation-provider";

type QuizSummary = { id: string; title: string; question_count: number };
type Question = { id: string; prompt: string; options: { id: string; text: string; correct: boolean }[] };
type QuestionDraft = {
  id: string;
  prompt: string;
  leftText: string;
  rightText: string;
  correctChoice: "left" | "right";
};
type GenerationFeedback = { kind: "success" | "error"; text: string };
const ARCADE_ANSWER_MAX_LENGTH = 40;

type Phase =
  | "select"
  | "create"
  | "character"
  | "intro"
  | "playing"
  | "saving"
  | "result";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isArcadeQuestionList(value: unknown): value is Question[] {
  return (
    Array.isArray(value) &&
    value.every(
      (question) =>
        isRecord(question) &&
        typeof question.id === "string" &&
        typeof question.prompt === "string" &&
        Array.isArray(question.options) &&
        question.options.length === 2 &&
        question.options.every(
          (option) =>
            isRecord(option) &&
            typeof option.id === "string" &&
            typeof option.text === "string" &&
            typeof option.correct === "boolean",
        ) &&
        question.options.filter(
          (option) => isRecord(option) && option.correct === true,
        ).length === 1,
    )
  );
}

function createQuestionDraft(): QuestionDraft {
  return {
    id: crypto.randomUUID(),
    prompt: "",
    leftText: "",
    rightText: "",
    correctChoice: "left",
  };
}

function hasQuestionDraftContent(question: QuestionDraft) {
  return Boolean(
    question.prompt.trim() ||
      question.leftText.trim() ||
      question.rightText.trim(),
  );
}

export function ArcadeQuizRunner() {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [phase, setPhase] = useState<Phase>("select");
  const [quizzes, setQuizzes] = useState<QuizSummary[]>([]);
  const [loadingQuizzes, setLoadingQuizzes] = useState(true);
  const [quizListError, setQuizListError] = useState<string | null>(null);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const [selectingQuizId, setSelectingQuizId] = useState<string | null>(null);
  const [quizTitle, setQuizTitle] = useState("");
  const [questionDrafts, setQuestionDrafts] = useState<QuestionDraft[]>([{
    id: "question-1",
    prompt: "",
    leftText: "",
    rightText: "",
    correctChoice: "left",
  }]);
  const [savingQuiz, setSavingQuiz] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceQuestionCount, setSourceQuestionCount] = useState("10");
  const [generationFeedback, setGenerationFeedback] =
    useState<GenerationFeedback | null>(null);
  const [generatingQuestions, setGeneratingQuestions] = useState(false);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [selectedQuizId, setSelectedQuizId] = useState<string | null>(null);
  const [selectedQuizTitle, setSelectedQuizTitle] = useState("");
  const [character, setCharacter] = useState<"male" | "female">("male");
  const [score, setScore] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [wrong, setWrong] = useState(0);
  const [selectedOptionIds, setSelectedOptionIds] = useState<
    Record<string, string>
  >({});
  const [savedAttempt, setSavedAttempt] =
    useState<ArcadeAttemptResult | null>(null);
  const [attemptSaveError, setAttemptSaveError] = useState<string | null>(null);
  const [savingAttempt, setSavingAttempt] = useState(false);
  const [useAiAnalysis, setUseAiAnalysis] = useState(true);
  const [qIndex, setQIndex] = useState(0);
  const [muted, setMuted] = useState(false);
  const [slow, setSlow] = useState(false);
  const [paused, setPaused] = useState(false);

  const sourceFileInput = useRef<HTMLInputElement>(null);
  const attemptAnswersRef = useRef<Record<string, string>>({});
  const attemptIdRef = useRef<string | null>(null);
  const selectedQuizIdRef = useRef<string | null>(null);
  const saveRequestInFlight = useRef(false);

  const submitArcadeAttempt = useCallback(async () => {
    if (saveRequestInFlight.current) return;
    saveRequestInFlight.current = true;
    setSavingAttempt(true);
    setAttemptSaveError(null);
    setPhase("saving");

    try {
      const attemptId = attemptIdRef.current;
      const quizId = selectedQuizIdRef.current;
      if (!attemptId || !quizId) {
        throw new Error("ID pengerjaan atau quiz tidak ditemukan.");
      }

      const answers = Object.entries(attemptAnswersRef.current).map(
        ([questionId, optionId]) => ({ questionId, optionId }),
      );
      const { data, error } = await supabase.rpc(
        "submit_arcade_quiz_attempt",
        {
          p_attempt_id: attemptId,
          p_quiz_id: quizId,
          p_character: character,
          p_answers: answers,
        },
      );
      if (error) throw error;
      if (
        !isArcadeAttemptResult(data) ||
        data.attemptId !== attemptId ||
        data.quizId !== quizId
      ) {
        throw new Error("Respons hasil Arcade tidak sesuai format.");
      }

      setSavedAttempt(data);
      setScore(data.score * 100);
      setCorrect(data.score);
      setWrong(data.totalQuestions - data.score);
      setPhase("result");
    } catch (error) {
      setAttemptSaveError(
        error instanceof Error
          ? `Hasil Arcade gagal disimpan: ${error.message}`
          : "Hasil Arcade gagal disimpan. Coba lagi.",
      );
      setPhase("result");
    } finally {
      saveRequestInFlight.current = false;
      setSavingAttempt(false);
    }
  }, [character, supabase]);

  const handleRunnerAnswer = useCallback(
    (question: ArcadeRunnerQuestion, option: ArcadeRunnerOption) => {
      attemptAnswersRef.current[question.id] = option.id;
      setSelectedOptionIds((current) => ({
        ...current,
        [question.id]: option.id,
      }));
      if (option.correct === true) {
        setScore((current) => current + 100);
        setCorrect((current) => current + 1);
      } else if (option.correct === false) {
        setWrong((current) => current + 1);
      }
    },
    [],
  );

  const handlePhaseBack = useCallback(() => {
    if (phase === "character") {
      setPhase("select");
      return true;
    }
    if (phase === "intro") {
      setPhase("character");
      return true;
    }
    if (phase === "create") {
      if (
        (quizTitle.trim() ||
          questionDrafts.some(hasQuestionDraftContent) ||
          sourceFile) &&
        !window.confirm("Keluar dari editor? Draf quiz belum disimpan.")
      ) {
        return true;
      }
      setPhase("select");
      return true;
    }
    if (phase === "playing") {
      if (
        !window.confirm(
          "Keluar dari permainan? Hasil yang belum selesai tidak akan disimpan.",
        )
      ) {
        return true;
      }
      setPhase("intro");
      return true;
    }
    if (phase === "saving") {
      return !window.confirm(
        "Hasil sedang disimpan. Tetap tinggalkan halaman ini?",
      );
    }
    if (phase === "result") {
      setPhase("select");
      return true;
    }
    return false;
  }, [phase, questionDrafts, quizTitle, sourceFile]);

  useRegisterHistoryBack(handlePhaseBack, phase !== "select");

  // load quizzes
  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const { data, error } = await supabase.rpc("list_my_arcade_quizzes");
        if (error) throw error;
        if (
          !Array.isArray(data) ||
          !data.every(
            (quiz) =>
              isRecord(quiz) &&
              typeof quiz.id === "string" &&
              typeof quiz.title === "string" &&
              typeof quiz.question_count === "number",
          )
        ) {
          throw new Error("Respons daftar quiz tidak sesuai format.");
        }
        if (active) setQuizzes(data as QuizSummary[]);
      } catch (error) {
        if (active) {
          setQuizListError(
            error instanceof Error
              ? `Daftar quiz gagal dimuat: ${error.message}`
              : "Daftar quiz gagal dimuat. Coba muat ulang halaman.",
          );
        }
      } finally {
        if (active) setLoadingQuizzes(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [supabase]);

  async function loadQuizQuestions(quizId: string): Promise<number> {
    const { data, error } = await supabase.rpc("get_arcade_quiz_questions", {
      p_quiz_id: quizId,
    });
    if (error) throw error;
    if (!isArcadeQuestionList(data)) {
      throw new Error("Data soal Arcade tidak sesuai format.");
    }
    setQuestions(data);
    return data.length;
  }

  function handleSourceFileChange(file: File | null) {
    setGenerationFeedback(null);
    if (!file) {
      setSourceFile(null);
      return;
    }

    const validationError = getSourceFileValidationError(file);
    if (validationError) {
      setSourceFile(null);
      if (sourceFileInput.current) {
        sourceFileInput.current.value = "";
      }
      setGenerationFeedback({ kind: "error", text: validationError });
      return;
    }
    setSourceFile(file);
  }

  async function handleGenerateArcadeQuestions() {
    if (!sourceFile) {
      setGenerationFeedback({
        kind: "error",
        text: "Pilih file materi terlebih dahulu.",
      });
      return;
    }

    const count = Number(sourceQuestionCount);
    const existingQuestions = questionDrafts.filter(hasQuestionDraftContent);
    const remainingQuestionCount = 50 - existingQuestions.length;
    if (
      !Number.isInteger(count) ||
      count < 1 ||
      count > remainingQuestionCount
    ) {
      setGenerationFeedback({
        kind: "error",
        text: `Jumlah soal harus antara 1 sampai ${remainingQuestionCount}.`,
      });
      return;
    }

    setGeneratingQuestions(true);
    setGenerationFeedback(null);
    try {
      const fileBase64 = await fileToBase64(sourceFile);
      const { data, error } = await supabase.functions.invoke(
        "generate-manual-quiz-questions",
        {
          body: {
            fileName: sourceFile.name,
            mimeType: sourceFile.type,
            fileBase64,
            questionCount: count,
            quizMode: "arcade",
          },
        },
      );

      if (error) {
        throw new Error(await getFunctionErrorMessage(error));
      }
      if (
        !isRecord(data) ||
        !isGeneratedQuestionList(data.questions) ||
        data.questions.length !== count
      ) {
        throw new Error("Respons soal dari AI tidak sesuai format.");
      }
      if (data.questions.some((question) => question.prompt.length > 140)) {
        throw new Error(
          "Ada pertanyaan hasil AI yang terlalu panjang untuk Arcade. Coba gunakan materi yang lebih ringkas.",
        );
      }

      const generatedDrafts = data.questions.map((question) => {
        const correctOption = question.options.find(
          (option) => option.isCorrect,
        );
        if (
          !correctOption ||
          correctOption.text.length > ARCADE_ANSWER_MAX_LENGTH
        ) {
          throw new Error(
            "Jawaban benar hasil AI terlalu panjang untuk gate Arcade. Coba generate lagi dengan materi yang lebih ringkas.",
          );
        }
        const incorrectOptions = question.options.filter(
          (option) =>
            !option.isCorrect &&
            option.text.length <= ARCADE_ANSWER_MAX_LENGTH &&
            option.text.trim() !== correctOption?.text.trim(),
        );
        if (incorrectOptions.length === 0) {
          throw new Error(
            "AI belum menghasilkan pilihan pengecoh pendek yang berbeda. Coba generate lagi.",
          );
        }

        const incorrectOption =
          incorrectOptions[Math.floor(Math.random() * incorrectOptions.length)];
        const correctChoice = Math.random() < 0.5 ? "left" : "right";
        return {
          id: crypto.randomUUID(),
          prompt: question.prompt,
          leftText:
            correctChoice === "left"
              ? correctOption.text
              : incorrectOption.text,
          rightText:
            correctChoice === "right"
              ? correctOption.text
              : incorrectOption.text,
          correctChoice,
        } satisfies QuestionDraft;
      });

      setQuestionDrafts((current) => [
        ...current.filter(hasQuestionDraftContent),
        ...generatedDrafts,
      ]);
      setGenerationFeedback({
        kind: "success",
        text: `${count} soal AI ditambahkan. Periksa dan edit soal sebelum menyimpan quiz Arcade.`,
      });
    } catch (error) {
      setGenerationFeedback({
        kind: "error",
        text: await getFunctionErrorMessage(error),
      });
    } finally {
      setGeneratingQuestions(false);
    }
  }

  async function handleSelectQuiz(quizId: string) {
    setSelectingQuizId(quizId);
    setSelectionError(null);
    try {
      const questionCount = await loadQuizQuestions(quizId);
      if (questionCount === 0) {
        setSelectionError(
          "Quiz ini belum memiliki soal dengan tepat dua pilihan jawaban. Sesuaikan pilihan di editor quiz, lalu coba lagi.",
        );
        return;
      }
      setSelectedQuizId(quizId);
      selectedQuizIdRef.current = quizId;
      setSelectedQuizTitle(
        quizzes.find((quiz) => quiz.id === quizId)?.title ?? "",
      );
      setPhase("character");
    } catch (error) {
      setSelectionError(
        error instanceof Error
          ? `Soal quiz gagal dimuat: ${error.message}`
          : "Soal quiz gagal dimuat. Coba lagi.",
      );
    } finally {
      setSelectingQuizId(null);
    }
  }

  async function handleSaveArcadeQuiz(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaveError(null);
    setGenerationFeedback(null);
    const normalizedTitle = quizTitle.trim();
    const normalizedQuestions = questionDrafts.map((question) => ({
      id: question.id,
      prompt: question.prompt.trim(),
      options: [
        {
          id: `${question.id}-left`,
          text: question.leftText.trim(),
          correct: question.correctChoice === "left",
        },
        {
          id: `${question.id}-right`,
          text: question.rightText.trim(),
          correct: question.correctChoice === "right",
        },
      ],
    }));

    if (
      !normalizedTitle ||
      normalizedQuestions.some(
        (question) =>
          !question.prompt ||
          question.options.some((option) => !option.text),
      )
    ) {
      setSaveError("Isi judul quiz, soal, dan kedua pilihan jawaban.");
      return;
    }

    setSavingQuiz(true);
    try {
      const { data, error } = await supabase.rpc("create_arcade_quiz", {
        p_title: normalizedTitle,
        p_questions: normalizedQuestions,
      });
      if (error) throw error;
      if (typeof data !== "string") {
        throw new Error("Quiz tersimpan tetapi ID respons tidak valid.");
      }

      setQuizzes((current) => [
        {
          id: data,
          title: normalizedTitle,
          question_count: normalizedQuestions.length,
        },
        ...current,
      ]);
      setQuizTitle("");
      setQuestionDrafts([createQuestionDraft()]);
      setPhase("select");
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? `Quiz Arcade gagal disimpan: ${error.message}`
          : "Quiz Arcade gagal disimpan. Coba lagi.",
      );
    } finally {
      setSavingQuiz(false);
    }
  }

  if (phase === "create") {
    const existingQuestionCount = questionDrafts.filter(
      hasQuestionDraftContent,
    ).length;
    const remainingQuestionCount = 50 - existingQuestionCount;
    return (
      <LocalizedContent>{<form className="arcade-container arcade-creator" onSubmit={(event) => void handleSaveArcadeQuiz(event)}>
        <div className="arcade-section-heading">
          <div>
            <p className="classroom-panel-label">BANK SOAL ARCADE</p>
            <h2>Buat quiz baru</h2>
          </div>
          <p>
            Bank ini khusus Arcade dan terpisah dari quiz pilihan ganda,
            Hyper Runner, Puzzle, maupun Classroom. Setiap soal memiliki dua
            pilihan.
          </p>
        </div>
        <p className="arcade-writing-note">
          Arcade melatih kecepatan berpikir. Buat pertanyaan langsung dan
          pilihan jawaban singkat: maksimal 140 karakter untuk soal dan 40
          karakter untuk tiap pilihan.
        </p>

        <section
          aria-labelledby="arcade-ai-generator-title"
          className="quiz-ai-generator"
        >
          <div className="quiz-ai-generator-heading">
            <p className="classroom-panel-label">BUAT DARI MATERI ARCADE</p>
            <h3 id="arcade-ai-generator-title">Generate soal dengan AI</h3>
            <p>
              Unggah materi untuk membuat draf soal Arcade dengan tepat dua
              pilihan. Materi diproses oleh Google Gemini dan tidak disimpan
              di QuizHub.
            </p>
          </div>
          <div className="quiz-ai-controls">
            <label className="quiz-ai-file-field" htmlFor="arcade-ai-source-file">
              File materi{" "}
              <span>PDF, DOCX, PPTX, TXT, atau Markdown · maks. 4 MB</span>
              <input
                accept={SOURCE_FILE_ACCEPT}
                disabled={generatingQuestions || savingQuiz}
                id="arcade-ai-source-file"
                onChange={(event) =>
                  handleSourceFileChange(event.currentTarget.files?.[0] ?? null)
                }
                ref={sourceFileInput}
                type="file"
              />
            </label>
            <label
              className="quiz-ai-count-field"
              htmlFor="arcade-ai-question-count"
            >
              Jumlah soal
              <input
                disabled={
                  generatingQuestions ||
                  savingQuiz ||
                  remainingQuestionCount === 0
                }
                id="arcade-ai-question-count"
                max={Math.max(1, remainingQuestionCount)}
                min={1}
                onChange={(event) =>
                  setSourceQuestionCount(event.target.value)
                }
                type="number"
                value={sourceQuestionCount}
              />
            </label>
            <button
              className="arcade-start-btn quiz-ai-generate-button"
              disabled={
                !sourceFile ||
                generatingQuestions ||
                savingQuiz ||
                remainingQuestionCount === 0
              }
              onClick={() => void handleGenerateArcadeQuestions()}
              type="button"
            >
              {generatingQuestions && (
                <span aria-hidden="true" className="quiz-ai-spinner" />
              )}
              {generatingQuestions ? "Membuat draf..." : "Generate soal"}
            </button>
          </div>
          {generationFeedback && (
            <p
              className={`arcade-feedback arcade-feedback-${generationFeedback.kind}`}
              role={generationFeedback.kind === "error" ? "alert" : "status"}
            >
              {generationFeedback.text}
            </p>
          )}
          {generatingQuestions && (
            <div aria-live="polite" className="quiz-ai-loading" role="status">
              <p>AI sedang membaca materi dan menyusun draf soal Arcade...</p>
              <div aria-hidden="true" className="quiz-ai-loading-track">
                <span />
              </div>
            </div>
          )}
          <p className="quiz-ai-disclosure">
            File sumber hanya dikirim untuk proses generate. Periksa dan edit
            semua draf sebelum menyimpan bank soal Arcade.
            {remainingQuestionCount > 0 &&
              ` Sisa kapasitas ${remainingQuestionCount} soal.`}
          </p>
        </section>

        <label className="arcade-form-field">
          Judul quiz
          <input
            autoComplete="off"
            disabled={generatingQuestions || savingQuiz}
            maxLength={120}
            onChange={(event) => setQuizTitle(event.target.value)}
            required
            value={quizTitle}
          />
        </label>

        {questionDrafts.map((question, index) => (
          <fieldset
            className="arcade-question-editor"
            disabled={generatingQuestions || savingQuiz}
            key={question.id}
          >
            <legend>Soal {index + 1}</legend>
            <label className="arcade-form-field">
              Pertanyaan (maks. 140 karakter)
              <textarea
                maxLength={140}
                onChange={(event) =>
                  setQuestionDrafts((current) =>
                    current.map((item) =>
                      item.id === question.id
                        ? { ...item, prompt: event.target.value }
                        : item,
                    ),
                  )
                }
                required
                rows={3}
                value={question.prompt}
              />
              <span className="arcade-char-count">
                {question.prompt.length}/140
              </span>
            </label>
            <div className="arcade-answer-editor-grid">
              {(["left", "right"] as const).map((side) => {
                const textKey = side === "left" ? "leftText" : "rightText";
                return (
                  <div className="arcade-answer-editor" key={side}>
                    <label className="arcade-form-field">
                      Pilihan {side === "left" ? "kiri" : "kanan"} (maks. {ARCADE_ANSWER_MAX_LENGTH} karakter)
                      <input
                        maxLength={ARCADE_ANSWER_MAX_LENGTH}
                        onChange={(event) =>
                          setQuestionDrafts((current) =>
                            current.map((item) =>
                              item.id === question.id
                                ? { ...item, [textKey]: event.target.value }
                                : item,
                            ),
                          )
                        }
                        required
                        value={question[textKey]}
                      />
                      <span className="arcade-char-count">
                        {question[textKey].length}/{ARCADE_ANSWER_MAX_LENGTH}
                      </span>
                    </label>
                    <label className="arcade-correct-choice">
                      <input
                        checked={question.correctChoice === side}
                        name={`correct-${question.id}`}
                        onChange={() =>
                          setQuestionDrafts((current) =>
                            current.map((item) =>
                              item.id === question.id
                                ? { ...item, correctChoice: side }
                                : item,
                            ),
                          )
                        }
                        type="radio"
                      />
                      Jawaban benar
                    </label>
                  </div>
                );
              })}
            </div>
            {questionDrafts.length > 1 && (
              <button
                className="arcade-remove-question"
                disabled={generatingQuestions || savingQuiz}
                onClick={() =>
                  setQuestionDrafts((current) =>
                    current.filter((item) => item.id !== question.id),
                  )
                }
                type="button"
              >
                Hapus soal
              </button>
            )}
          </fieldset>
        ))}

        {saveError && (
          <p className="arcade-feedback arcade-feedback-error" role="alert">
            {saveError}
          </p>
        )}

        <div className="arcade-creator-actions">
          <button
            className="arcade-secondary-btn"
            disabled={questionDrafts.length >= 50 || generatingQuestions || savingQuiz}
            onClick={() => setQuestionDrafts((current) => [...current, createQuestionDraft()])}
            type="button"
          >
            + Tambah soal
          </button>
          <button
            className="arcade-start-btn"
            disabled={savingQuiz || generatingQuestions}
            type="submit"
          >
            {savingQuiz ? "Menyimpan..." : "Simpan quiz"}
          </button>
        </div>
        <button
          className="arcade-cancel-btn"
          disabled={savingQuiz || generatingQuestions}
          onClick={() => {
            setSaveError(null);
            setPhase("select");
          }}
          type="button"
        >
          Batal
        </button>
      </form>}</LocalizedContent>
    );
  }

  if (phase === "select") {
    return (
      <LocalizedContent>{<div className="arcade-container">
        <div className="arcade-section-heading">
          <div>
            <p className="classroom-panel-label">MODE PERMAINAN</p>
            <h2>Pilih kuis untuk dimainkan</h2>
          </div>
          <p>
            Arcade Quiz menggunakan dua gerbang jawaban. Pilih quiz yang setiap
            soalnya memiliki tepat dua pilihan.
          </p>
          <button
            className="arcade-start-btn"
            onClick={() => {
              setSaveError(null);
              setPhase("create");
            }}
            type="button"
          >
            + Buat quiz
          </button>
        </div>
        {selectionError && (
          <p className="arcade-feedback arcade-feedback-error" role="alert">
            {selectionError}
          </p>
        )}
        {loadingQuizzes ? (
          <p className="classroom-empty" role="status">Memuat daftar quiz...</p>
        ) : quizListError ? (
          <p className="arcade-feedback arcade-feedback-error" role="alert">
            {quizListError}
          </p>
        ) : quizzes.length > 0 ? (
          <div className="arcade-quiz-list">
            {quizzes.map((quiz) => (
              <button
                className="arcade-quiz-btn"
                disabled={selectingQuizId !== null}
                key={quiz.id}
                onClick={() => void handleSelectQuiz(quiz.id)}
                type="button"
              >
                <span>{quiz.title}</span>
                <span>{quiz.question_count} soal</span>
                <span aria-hidden="true">
                  {selectingQuizId === quiz.id ? "Memuat..." : "Pilih →"}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="arcade-empty-state">
            <h3>Belum ada quiz untuk dimainkan</h3>
            <p>
              Buat quiz khusus Arcade di sini. Setiap soal memiliki tepat dua
              pilihan jawaban.
            </p>
            <button
              className="arcade-start-btn"
              onClick={() => setPhase("create")}
              type="button"
            >
              Buat quiz Arcade
            </button>
          </div>
        )}
      </div>}</LocalizedContent>
    );
  }

  if (phase === "character") {
    return (
      <LocalizedContent>{<div className="arcade-container">
        <h2>Pilih Karakter</h2>
        <div className="arcade-char-grid">
          <button
            className="arcade-char-btn"
            onClick={() => {
              setCharacter("male");
              setPhase("intro");
            }}
            type="button"
          >
            <ArcadeCharacterPreview character="male" />
            <span>Laki-laki</span>
            <span className="arcade-character-description">Rambut pendek</span>
          </button>
          <button
            className="arcade-char-btn"
            onClick={() => {
              setCharacter("female");
              setPhase("intro");
            }}
            type="button"
          >
            <ArcadeCharacterPreview character="female" />
            <span>Perempuan</span>
            <span className="arcade-character-description">Rambut panjang</span>
          </button>
        </div>
      </div>}</LocalizedContent>
    );
  }

  if (phase === "intro") {
    return (
      <LocalizedContent>{<div className="arcade-container">
        <h2>Cara Bermain</h2>
        <p>Gunakan ← / A untuk kiri, → / D untuk kanan (swipe di HP). Tekan atau sentuh untuk mulai.</p>
        <label className="quiz-ai-consent arcade-ai-consent">
          <input
            checked={useAiAnalysis}
            onChange={(event) => setUseAiAnalysis(event.target.checked)}
            type="checkbox"
          />
          <span>
            Buat analisis belajar AI setelah permainan selesai. Soal, jawaban,
            kunci, dan skor diproses Google Gemini; nama dan akun tidak dikirim.
          </span>
        </label>
        <button
          className="arcade-start-btn"
          onClick={() => {
            attemptIdRef.current = crypto.randomUUID();
            selectedQuizIdRef.current = selectedQuizId;
            attemptAnswersRef.current = {};
            saveRequestInFlight.current = false;
            setSelectedOptionIds({});
            setSavedAttempt(null);
            setAttemptSaveError(null);
            setQIndex(0);
            setScore(0);
            setCorrect(0);
            setWrong(0);
            setPaused(false);
            setSlow(false);
            setPhase("playing");
          }}
          type="button"
        >
          Mulai Berlari
        </button>
      </div>}</LocalizedContent>
    );
  }

  if (phase === "saving") {
    return (
      <LocalizedContent>{<div aria-live="polite" className="arcade-container" role="status">
        <h2>Menyimpan hasil Arcade...</h2>
        <p>Hasilmu sedang disimpan ke Progres Saya.</p>
      </div>}</LocalizedContent>
    );
  }

  if (phase === "result") {
    const total = questions.length;
    const attemptResult: ArcadeAttemptResult = savedAttempt ?? {
      attemptId: null,
      quizId: selectedQuizId ?? "",
      title: selectedQuizTitle,
      score: correct,
      totalQuestions: total,
      percentage: total
        ? Math.round((correct / total) * 1000) / 10
        : 0,
      submittedAt: new Date().toISOString(),
      character,
      questions: questions.map((question) => ({
        id: question.id,
        prompt: question.prompt,
        options: question.options.map((option) => ({
          id: option.id,
          text: option.text,
          isCorrect: option.correct,
          selected: selectedOptionIds[question.id] === option.id,
        })),
      })),
    };
    return (
      <LocalizedContent>{<>
        {attemptSaveError && (
          <div className="arcade-container">
            <p className="classroom-feedback classroom-feedback-error" role="alert">
              {attemptSaveError}
            </p>
            <button
              className="arcade-start-btn"
              disabled={savingAttempt}
              onClick={() => void submitArcadeAttempt()}
              type="button"
            >
              Coba simpan lagi
            </button>
          </div>
        )}
        <ArcadeQuizResult
          attempt={attemptResult}
          autoAnalyze={useAiAnalysis && savedAttempt !== null}
        />
      </>}</LocalizedContent>
    );
  }

  return (
    <LocalizedContent>
      <ArcadeRunnerGameplay
        character={character}
        correct={correct}
        muted={muted}
        onAnswer={handleRunnerAnswer}
        onComplete={() => void submitArcadeAttempt()}
        onQuestionIndexChange={setQIndex}
        onToggleMute={() => setMuted((current) => !current)}
        onTogglePause={() => setPaused((current) => !current)}
        onToggleSlow={() => setSlow((current) => !current)}
        paused={paused}
        questionIndex={qIndex}
        questions={questions}
        score={score}
        slow={slow}
        wrong={wrong}
      />
    </LocalizedContent>
  );
}
