"use client";


import { LocalizedContent } from "@/lib/app-preferences";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { createPuzzleImageBlob } from "@/lib/puzzle/illustration";
import {
  fileToBase64,
  getFunctionErrorMessage,
  getSourceFileValidationError,
  isGeneratedQuestionList,
  SOURCE_FILE_ACCEPT,
} from "@/lib/quiz-source-generator";
import { QuizStartButton } from "@/components/quiz-start-button";

type QuizMode = "multiple_choice" | "puzzle" | "hyper_runner";
const PUZZLE_IMAGE_BUCKET = "puzzle-illustrations";
const ARCADE_ANSWER_MAX_LENGTH = 40;

type QuizSummary = {
  id: string;
  title: string;
  description: string;
  duration_minutes: number | null;
  created_at: string;
  has_attempts: boolean;
  has_open_assignments: boolean;
};

type QuizOptionDraft = {
  id: string;
  text: string;
  isCorrect: boolean;
};

type QuizQuestionDraft = {
  id: string;
  prompt: string;
  options: QuizOptionDraft[];
};

type Feedback = {
  kind: "success" | "error";
  text: string;
};

function createInitialQuestion(optionCount = 4): QuizQuestionDraft {
  return {
    id: "question-1",
    prompt: "",
    options: Array.from({ length: optionCount }, (_, index) => ({
      id: `option-${index + 1}`,
      text: "",
      isCorrect: index === 0,
    })),
  };
}

function hasQuestionContent(question: QuizQuestionDraft) {
  return question.prompt.trim().length > 0 ||
    question.options.some((option) => option.text.trim().length > 0);
}

function isQuizSummary(value: unknown): value is QuizSummary {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const quiz = value as Record<string, unknown>;
  return (
    typeof quiz.id === "string" &&
    typeof quiz.title === "string" &&
    typeof quiz.description === "string" &&
    (quiz.duration_minutes === null ||
      typeof quiz.duration_minutes === "number") &&
    typeof quiz.created_at === "string" &&
    typeof quiz.has_attempts === "boolean" &&
    typeof quiz.has_open_assignments === "boolean"
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function PuzzleTemplatePreview({
  prompt,
  questionNumber,
}: {
  prompt: string;
  questionNumber: number;
}) {
  return (
    <LocalizedContent>{<div
      aria-label={`Pratinjau kartu puzzle soal ${questionNumber}`}
      className="puzzle-template-preview"
    >
      <div className="puzzle-template-preview-heading">
        <span className="puzzle-template-preview-mark" />
        <span>QUIZHUB · PUZZLE</span>
        <span>SOAL {String(questionNumber).padStart(2, "0")}</span>
      </div>
      <p className="puzzle-template-preview-prompt">
        {prompt.trim() || "Teks soal yang kamu tulis akan tampil di sini."}
      </p>
      <span className="puzzle-template-preview-footer">
        SUSUN KEPINGAN UNTUK MEMBACA SOAL
      </span>
    </div>}</LocalizedContent>
  );
}

export function QuizWorkspace({
  classroomId,
  mode = "multiple_choice",
}: {
  classroomId?: string;
  mode?: QuizMode;
}) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const runnerDisplayName = classroomId ? "Arcade Quiz" : "Hyper Runner";
  const limitRunnerAnswers =
    mode === "hyper_runner" && Boolean(classroomId);
  const sourceFileInput = useRef<HTMLInputElement>(null);
  const [quizzes, setQuizzes] = useState<QuizSummary[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [useTimeLimit, setUseTimeLimit] = useState(true);
  const [durationMinutes, setDurationMinutes] = useState("30");
  const [editingQuizId, setEditingQuizId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<QuizQuestionDraft[]>([
    createInitialQuestion(mode === "hyper_runner" ? 2 : 4),
  ]);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [classroomQuizCreated, setClassroomQuizCreated] = useState(false);
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [questionCount, setQuestionCount] = useState("10");
  const [generationFeedback, setGenerationFeedback] = useState<
    Feedback | null
  >(null);
  const [generatingQuestions, setGeneratingQuestions] = useState(false);
  const persistedPuzzleImagePaths = useRef<Set<string>>(new Set());

  const refreshQuizzes = useCallback(async () => {
    const { data, error } = await supabase.rpc(
      mode === "puzzle"
        ? "list_my_puzzle_quizzes"
        : mode === "hyper_runner"
          ? "list_my_hyper_runner_quizzes"
          : "list_my_manual_quizzes",
    );

    if (error) {
      throw new Error(error.message);
    }

    setQuizzes((data ?? []).filter(isQuizSummary));
    setListError(null);
  }, [mode, supabase]);

  useEffect(() => {
    if (classroomId) {
      return;
    }

    let active = true;

    async function initializeQuizzes() {
      try {
        await refreshQuizzes();
      } catch {
        if (active) {
          setListError(
            "Daftar quiz belum dapat dimuat. Pastikan migrasi quiz sudah diterapkan ke proyek Supabase yang digunakan.",
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void initializeQuizzes();
    return () => {
      active = false;
    };
  }, [classroomId, refreshQuizzes]);

  function updateQuestion(
    questionId: string,
    update: (question: QuizQuestionDraft) => QuizQuestionDraft,
  ) {
    setQuestions((current) =>
      current.map((question) =>
        question.id === questionId ? update(question) : question,
      ),
    );
  }

  function addQuestion() {
    if (questions.length >= 50) return;

    setQuestions((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        prompt: "",
        options: [
          { id: crypto.randomUUID(), text: "", isCorrect: true },
          { id: crypto.randomUUID(), text: "", isCorrect: false },
        ],
      },
    ]);
  }

  function removeQuestion(questionId: string) {
    if (questions.length <= 1) return;
    setQuestions((current) =>
      current.filter((question) => question.id !== questionId),
    );
  }

  function addOption(questionId: string) {
    updateQuestion(questionId, (question) => {
      const maxOptions = mode === "hyper_runner" ? 2 : 6;
      if (question.options.length >= maxOptions) return question;
      return {
        ...question,
        options: [
          ...question.options,
          { id: crypto.randomUUID(), text: "", isCorrect: false },
        ],
      };
    });
  }

  function removeOption(questionId: string, optionId: string) {
    updateQuestion(questionId, (question) => {
      if (question.options.length <= 2) return question;
      const options = question.options.filter((option) => option.id !== optionId);
      if (!options.some((option) => option.isCorrect)) {
        options[0] = { ...options[0], isCorrect: true };
      }
      return { ...question, options };
    });
  }

  function clearQuestionGenerator() {
    setSourceFile(null);
    setQuestionCount("10");
    setGenerationFeedback(null);
    if (sourceFileInput.current) {
      sourceFileInput.current.value = "";
    }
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
      setGenerationFeedback({
        kind: "error",
        text: validationError,
      });
      return;
    }

    setSourceFile(file);
  }

  async function handleGenerateQuestions() {
    if (!sourceFile) {
      setGenerationFeedback({
        kind: "error",
        text: "Pilih file materi terlebih dahulu.",
      });
      return;
    }

    const count = Number(questionCount);
    if (!Number.isInteger(count) || count < 1 || count > 50) {
      setGenerationFeedback({
        kind: "error",
        text: "Jumlah soal harus antara 1 sampai 50.",
      });
      return;
    }

    const existingQuestionCount = questions.filter(hasQuestionContent).length;
    const remainingQuestionCount = 50 - existingQuestionCount;
    if (count > remainingQuestionCount) {
      setGenerationFeedback({
        kind: "error",
        text: `Quiz sudah memiliki ${existingQuestionCount} soal. Kamu masih bisa membuat maksimal ${remainingQuestionCount} soal AI.`,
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
            quizMode: mode === "hyper_runner" ? "arcade" : "standard",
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
      if (
        mode === "hyper_runner" &&
        data.questions.some(
          (question) =>
            question.options.length !== 2 ||
            question.options.some(
              (option) => option.text.length > ARCADE_ANSWER_MAX_LENGTH,
            ),
        )
      ) {
        throw new Error(
          "Pilihan hasil AI untuk Arcade Quiz harus tepat dua dan maksimal 40 karakter. Coba generate lagi.",
        );
      }

      const generatedDrafts = data.questions.map((question) => ({
        id: crypto.randomUUID(),
        prompt: question.prompt,
        options: (mode === "hyper_runner"
          ? [
            ...question.options.filter((option) => option.isCorrect),
            ...question.options.filter((option) => !option.isCorrect).slice(0, 1),
          ]
          : question.options
        ).map((option) => ({
          id: crypto.randomUUID(),
          text: option.text,
          isCorrect: option.isCorrect,
        })),
      }));
      const existingQuestions = questions.filter(hasQuestionContent);
      setQuestions([...existingQuestions, ...generatedDrafts]);
      setGenerationFeedback({
        kind: "success",
        text: `${count} soal AI sudah ditambahkan ke editor. Tinjau atau edit, lalu tambahkan soal manual di bawahnya jika perlu.`,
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

  function resetEditor() {
    persistedPuzzleImagePaths.current.clear();
    setEditingQuizId(null);
    setTitle("");
    setDescription("");
    setUseTimeLimit(true);
    setDurationMinutes("30");
    setQuestions([createInitialQuestion(mode === "hyper_runner" ? 2 : 4)]);
    setFeedback(null);
    clearQuestionGenerator();
  }

  async function handleEditQuiz(quiz: QuizSummary) {
    setSaving(true);
    setClassroomQuizCreated(false);
    setFeedback(null);
    clearQuestionGenerator();

    try {
      const { data: quizData, error: quizError } = await supabase
        .from("quizzes")
        .select("id, title, description, duration_minutes, quiz_type")
        .eq("id", quiz.id)
        .maybeSingle();

      if (quizError) {
        throw new Error("Detail quiz belum dapat dimuat.");
      }
      if (
        !isRecord(quizData) ||
        typeof quizData.id !== "string" ||
        typeof quizData.title !== "string" ||
        typeof quizData.description !== "string" ||
        quizData.quiz_type !== mode ||
        (quizData.duration_minutes !== null &&
          typeof quizData.duration_minutes !== "number")
      ) {
        throw new Error("Data quiz tidak sesuai.");
      }

      const { data: questionData, error: questionError } = await supabase
        .from("quiz_questions")
        .select("id, position, prompt, puzzle_image_path")
        .eq("quiz_id", quiz.id)
        .order("position");

      if (questionError || !Array.isArray(questionData)) {
        throw new Error("Daftar soal quiz belum dapat dimuat.");
      }

      const validQuestions = questionData.filter(
        (
          question,
        ): question is {
          id: string;
          position: number;
          prompt: string;
          puzzle_image_path: string | null;
        } =>
          isRecord(question) &&
          typeof question.id === "string" &&
          typeof question.position === "number" &&
          typeof question.prompt === "string" &&
          (question.puzzle_image_path === null ||
            typeof question.puzzle_image_path === "string"),
      );
      if (
        validQuestions.length !== questionData.length ||
        validQuestions.length < 1 ||
        validQuestions.length > 50
      ) {
        throw new Error("Struktur soal quiz tidak sesuai.");
      }

      const questionIds = validQuestions.map((question) => question.id);
      const { data: optionData, error: optionError } = await supabase
        .from("quiz_options")
        .select("id, question_id, position, option_text, is_correct")
        .in("question_id", questionIds)
        .order("position");

      if (optionError || !Array.isArray(optionData)) {
        throw new Error("Pilihan jawaban quiz belum dapat dimuat.");
      }

      const validOptions = optionData.filter(
        (
          option,
        ): option is {
          id: string;
          question_id: string;
          position: number;
          option_text: string;
          is_correct: boolean;
        } =>
          isRecord(option) &&
          typeof option.id === "string" &&
          typeof option.question_id === "string" &&
          typeof option.position === "number" &&
          typeof option.option_text === "string" &&
          typeof option.is_correct === "boolean",
      );

      if (validOptions.length !== optionData.length) {
        throw new Error("Struktur pilihan jawaban tidak sesuai.");
      }

      const nextQuestions: QuizQuestionDraft[] = validQuestions.map((question) => {
        const options = validOptions
          .filter((option) => option.question_id === question.id)
          .map((option) => ({
            id: option.id,
            text: option.option_text,
            isCorrect: option.is_correct,
          }));

        if (
          options.length < 2 ||
          options.length > 6 ||
          options.filter((option) => option.isCorrect).length !== 1
        ) {
          throw new Error(
            `Pilihan jawaban soal ${question.position} tidak lengkap.`,
          );
        }

        return {
          id: question.id,
          prompt: question.prompt,
          options,
        };
      });

      persistedPuzzleImagePaths.current = new Set(
        validQuestions
          .map((question) => question.puzzle_image_path)
          .filter((path): path is string => path !== null),
      );
      setEditingQuizId(quiz.id);
      setTitle(quizData.title);
      setDescription(quizData.description);
      setUseTimeLimit(quizData.duration_minutes !== null);
      setDurationMinutes(
        quizData.duration_minutes === null
          ? "30"
          : String(quizData.duration_minutes),
      );
      setQuestions(nextQuestions);
      setFeedback({
        kind: "success",
        text: `Mengedit "${quizData.title}". Quiz hanya dapat diubah sebelum pernah dikerjakan.`,
      });
      document
        .getElementById("quiz-builder-title")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
      setFeedback({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Quiz belum dapat dimuat untuk diedit.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteQuiz(quiz: QuizSummary) {
    const confirmed = window.confirm(
      `Hapus quiz "${quiz.title}"? Tindakan ini tidak dapat dibatalkan.`,
    );
    if (!confirmed) return;

    setSaving(true);
    setFeedback(null);
    setListError(null);
    try {
      const puzzleImagePaths: string[] = [];
      if (mode === "puzzle") {
        const { data: imageRows, error: imageRowsError } = await supabase
          .from("quiz_questions")
          .select("puzzle_image_path")
          .eq("quiz_id", quiz.id);
        if (imageRowsError || !Array.isArray(imageRows)) {
          throw new Error(
            imageRowsError?.message ?? "Daftar ilustrasi puzzle tidak sesuai.",
          );
        }
        for (const row of imageRows) {
          if (!isRecord(row)) {
            throw new Error("Data ilustrasi puzzle tidak sesuai.");
          }
          if (row.puzzle_image_path === null) continue;
          if (typeof row.puzzle_image_path !== "string") {
            throw new Error("Lokasi ilustrasi puzzle tidak sesuai.");
          }
          puzzleImagePaths.push(row.puzzle_image_path);
        }
      }

      const { error } = await supabase.rpc("delete_manual_quiz", {
        p_quiz_id: quiz.id,
      });
      if (error) {
        throw new Error(error.message);
      }
      if (editingQuizId === quiz.id) {
        resetEditor();
      }
      if (puzzleImagePaths.length > 0) {
        const { error: imageCleanupError } = await supabase.storage
          .from(PUZZLE_IMAGE_BUCKET)
          .remove(puzzleImagePaths);
        setFeedback({
          kind: imageCleanupError ? "error" : "success",
          text: imageCleanupError
            ? `Quiz "${quiz.title}" berhasil dihapus, tetapi ilustrasi tersimpan belum dapat dibersihkan: ${imageCleanupError.message}`
            : `Quiz "${quiz.title}" berhasil dihapus.`,
        });
      } else {
        setFeedback({
          kind: "success",
          text: `Quiz "${quiz.title}" berhasil dihapus.`,
        });
      }
    } catch (error) {
      setListError(
        error instanceof Error
          ? error.message
          : "Quiz belum dapat dihapus. Coba lagi.",
      );
      return;
    } finally {
      setSaving(false);
    }

    try {
      await refreshQuizzes();
    } catch {
      setListError(
        "Quiz berhasil dihapus, tetapi daftar belum dapat diperbarui. Coba muat ulang.",
      );
    }
  }

  async function handleSaveQuiz(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      limitRunnerAnswers &&
      questions.some((question) =>
        question.options.some(
          (option) => option.text.length > ARCADE_ANSWER_MAX_LENGTH,
        )
      )
    ) {
      setFeedback({
        kind: "error",
        text: "Pilihan jawaban Arcade Quiz maksimal 40 karakter. Perpendek jawaban sebelum menyimpan.",
      });
      return;
    }

    if (
      mode === "hyper_runner" &&
      questions.some((question) => question.options.length > 2)
    ) {
      setFeedback({
        kind: "error",
        text: `${runnerDisplayName} hanya mendukung maksimal dua pilihan jawaban per soal. Hapus pilihan berlebih sebelum menyimpan.`,
      });
      return;
    }

    const parsedDuration = Number(durationMinutes);
    if (
      useTimeLimit &&
      (!Number.isInteger(parsedDuration) ||
        parsedDuration < 1 ||
        parsedDuration > 360)
    ) {
      setFeedback({
        kind: "error",
        text: "Durasi harus antara 1 sampai 360 menit.",
      });
      return;
    }

    setSaving(true);
    setClassroomQuizCreated(false);
    setFeedback(null);

    const newPuzzleImagePaths: string[] = [];
    let quizSaved = false;

    try {
      const puzzleImagePaths: string[] = [];
      if (mode === "puzzle") {
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();
        if (userError || !user) {
          throw new Error(userError?.message ?? "Sesi login tidak ditemukan.");
        }

        for (const [index, question] of questions.entries()) {
          setFeedback({
            kind: "success",
            text: `Membuat kartu teks soal ${index + 1} dari ${questions.length}...`,
          });
          const image = await createPuzzleImageBlob(
            question.prompt.trim(),
            index + 1,
          );
          const imagePath = `${user.id}/puzzles/${crypto.randomUUID()}.png`;
          const { error: uploadError } = await supabase.storage
            .from(PUZZLE_IMAGE_BUCKET)
            .upload(imagePath, image, {
              contentType: "image/png",
              upsert: false,
            });
          if (uploadError) {
            throw new Error(
              `Gambar untuk soal ${index + 1} gagal disimpan: ${uploadError.message}`,
            );
          }

          newPuzzleImagePaths.push(imagePath);
          puzzleImagePaths.push(imagePath);
        }
      }

      const quizQuestions = questions.map((question, index) => ({
        prompt: question.prompt.trim(),
        options: question.options.map((option) => ({
          text: option.text.trim(),
          isCorrect: option.isCorrect,
        })),
        ...(mode === "puzzle"
          ? { puzzleImagePath: puzzleImagePaths[index] }
          : {}),
      }));
      const rpcName = mode === "puzzle"
        ? editingQuizId
          ? "update_puzzle_quiz"
          : classroomId
            ? "create_classroom_puzzle_quiz"
            : "create_puzzle_quiz"
        : mode === "hyper_runner"
          ? editingQuizId
            ? "update_hyper_runner_quiz"
            : classroomId
              ? "create_classroom_hyper_runner_quiz"
              : "create_hyper_runner_quiz"
        : editingQuizId
          ? "update_manual_quiz"
          : classroomId
            ? "create_classroom_manual_quiz"
            : "create_manual_quiz";
      const rpcArgs = {
        ...(editingQuizId ? { p_quiz_id: editingQuizId } : {}),
        ...(classroomId && !editingQuizId
          ? { p_classroom_id: classroomId }
          : {}),
        p_title: title.trim(),
        p_description: description.trim(),
        p_duration_minutes: useTimeLimit ? parsedDuration : null,
        p_questions: quizQuestions,
      };
      const { data, error } = await supabase.rpc(rpcName, rpcArgs);

      if (error) {
        throw new Error(error.message);
      }
      if (typeof data !== "string") {
        throw new Error("Respons penyimpanan quiz tidak sesuai.");
      }
      quizSaved = true;

      let cleanupWarning: string | null = null;
      if (mode === "puzzle") {
        const obsoletePaths = Array.from(persistedPuzzleImagePaths.current);
        persistedPuzzleImagePaths.current.clear();

        if (obsoletePaths.length > 0) {
          try {
            const { error: cleanupError } = await supabase.storage
              .from(PUZZLE_IMAGE_BUCKET)
              .remove(obsoletePaths);
            if (cleanupError) {
              cleanupWarning = cleanupError.message;
            }
          } catch (cleanupError) {
            cleanupWarning = cleanupError instanceof Error
              ? cleanupError.message
              : "terjadi kesalahan penyimpanan";
          }
        }
      }

      const wasEditing = editingQuizId !== null;
      resetEditor();
      if (classroomId) {
        setClassroomQuizCreated(true);
      }
      setFeedback({
        kind: "success",
        text: classroomId
          ? `Quiz ${mode === "puzzle" ? "Puzzle" : mode === "hyper_runner" ? runnerDisplayName : "pilihan ganda"} khusus Classroom berhasil disimpan.${cleanupWarning ? ` Ilustrasi lama belum dapat dibersihkan: ${cleanupWarning}` : ""}`
          : wasEditing
            ? `Perubahan quiz berhasil disimpan.${cleanupWarning ? ` Ilustrasi lama belum dapat dibersihkan: ${cleanupWarning}` : ""}`
            : `Quiz berhasil disimpan.${cleanupWarning ? ` Ilustrasi lama belum dapat dibersihkan: ${cleanupWarning}` : ""}`,
      });

      if (!classroomId) {
        try {
          await refreshQuizzes();
        } catch {
          setFeedback({
            kind: "success",
            text: wasEditing
              ? "Perubahan quiz tersimpan, tetapi daftar belum dapat diperbarui. Coba muat ulang."
              : "Quiz berhasil disimpan, tetapi daftar belum dapat diperbarui. Coba muat ulang.",
          });
        }
      }

    } catch (error) {
      let errorMessage = error instanceof Error
        ? error.message
        : "Quiz belum dapat disimpan. Coba lagi.";
      if (!quizSaved && newPuzzleImagePaths.length > 0) {
        try {
          const { error: cleanupError } = await supabase.storage
            .from(PUZZLE_IMAGE_BUCKET)
            .remove(newPuzzleImagePaths);
          if (cleanupError) {
            errorMessage += ` Gambar sementara juga belum dapat dibersihkan: ${cleanupError.message}`;
          }
        } catch (cleanupError) {
          errorMessage += cleanupError instanceof Error
            ? ` Gambar sementara juga belum dapat dibersihkan: ${cleanupError.message}`
            : " Gambar sementara juga belum dapat dibersihkan.";
        }
      }
      setFeedback({
        kind: "error",
        text: errorMessage,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <LocalizedContent>{<div className="quiz-workspace">
      <section aria-labelledby="quiz-builder-title" className="quiz-builder">
        <div className="quiz-section-heading">
          <div>
            {classroomId && (
              <p className="classroom-panel-label">
                QUIZ CLASSROOM ·
                {mode === "puzzle"
                  ? "PUZZLE"
                  : mode === "hyper_runner"
                    ? classroomId
                      ? "ARCADE QUIZ"
                      : "HYPER RUNNER"
                    : "PILIHAN GANDA"}
              </p>
            )}
            <h2 id="quiz-builder-title">
              {editingQuizId
                ? "Edit quiz"
                : classroomId
                  ? "Buat quiz baru"
                  : "Buat quiz manual"}
            </h2>
            <p className="quiz-section-description">
              {mode === "puzzle"
                ? "Tulis soal dan pilih jawabannya. Teks soal otomatis menjadi gambar puzzle tanpa AI."
                : mode === "hyper_runner"
                  ? classroomId
                    ? "Gunakan soal singkat dan pilihan jawaban ringkas untuk pengalaman Arcade Quiz yang lebih mudah dibaca."
                    : "Gunakan soal singkat dan pilihan jawaban ringkas untuk pengalaman Hyper Runner yang lebih mudah dibaca."
                  : "Susun soal dan tandai satu jawaban benar untuk setiap soal."}
            </p>
          </div>
        </div>

        {mode === "puzzle" && (
          <aside aria-label="Panduan singkat membuat Quiz Puzzle" className="puzzle-authoring-guide">
            <p className="classroom-panel-label">CARA MEMBUAT PUZZLE</p>
            <ol>
              <li>
                Tulis pertanyaan dan isi pilihan jawabannya. (bisa manual dan
                juga generate dari sumber materi kamu).
              </li>
              <li>Tandai satu jawaban yang benar.</li>
              <li>Simpan quiz; kepingan puzzle dibuat akan dibuat otomatis</li>
            </ol>
            <p className="puzzle-authoring-guide-note">
              Murid menyusun kepingan untuk membaca soal. Pilihan jawaban
              terbuka setelah puzzle selesai.
            </p>
          </aside>
        )}

        {mode === "hyper_runner" && (
          <aside
            aria-label={classroomId ? "Rekomendasi soal Arcade Quiz" : "Rekomendasi soal Hyper Runner"}
            className="puzzle-authoring-guide"
          >
            <p className="classroom-panel-label">
              {classroomId
                ? "REKOMENDASI SOAL ARCADE QUIZ"
                : "REKOMENDASI SOAL HYPER RUNNER"}
            </p>
            <ol>
              <li>Gunakan pertanyaan yang singkat dan dapat dibaca sekilas.</li>
              <li>Batasi pilihan jawaban agar tetap jelas pada gerbang lintasan.</li>
              <li>Hindari soal paragraf panjang atau perhitungan rumit.</li>
            </ol>
            <p className="puzzle-authoring-guide-note">
              Rekomendasi ini hanya untuk kenyamanan bermain; tidak membatasi jenis materi yang dapat kamu gunakan.
            </p>
          </aside>
        )}

        <section
          aria-labelledby="quiz-ai-generator-title"
          className="quiz-ai-generator"
        >
          <div className="quiz-ai-generator-heading">
            <p className="classroom-panel-label">BUAT DARI MATERI</p>
            <h3 id="quiz-ai-generator-title">Generate soal dengan AI</h3>
            <p>
              Unggah materi untuk membuat draf soal pilihan ganda. File dikirim
              ke Google Gemini untuk diproses dan tidak disimpan di QuizHub.
              {mode === "puzzle" &&
                " Kartu puzzle tetap dibuat otomatis dari teks tiap soal, tanpa AI gambar."}
            </p>
          </div>

          <div className="quiz-ai-controls">
            <label className="quiz-ai-file-field" htmlFor="quiz-ai-source-file">
              File materi <span>PDF, DOCX, PPTX, TXT, atau Markdown · maks. 4 MB</span>
              <input
                accept={SOURCE_FILE_ACCEPT}
                disabled={generatingQuestions || saving}
                id="quiz-ai-source-file"
                onChange={(event) =>
                  handleSourceFileChange(event.currentTarget.files?.[0] ?? null)
                }
                ref={sourceFileInput}
                type="file"
              />
            </label>
            <label className="quiz-ai-count-field" htmlFor="quiz-ai-question-count">
              Jumlah soal
              <input
                disabled={generatingQuestions || saving}
                id="quiz-ai-question-count"
                max={50}
                min={1}
                onChange={(event) => setQuestionCount(event.target.value)}
                type="number"
                value={questionCount}
              />
            </label>
            <button
              className="classroom-submit classroom-submit-primary quiz-ai-generate-button"
              disabled={!sourceFile || generatingQuestions || saving}
              onClick={() => void handleGenerateQuestions()}
              type="button"
            >
              {generatingQuestions && (
                <span aria-hidden="true" className="quiz-ai-spinner" />
              )}
              {generatingQuestions ? "Membuat draf..." : "Generate soal"}
            </button>
          </div>
          {generatingQuestions && (
            <div
              aria-live="polite"
              className="quiz-ai-loading"
              role="status"
            >
              <p>AI sedang membaca materi dan menyusun draf soal...</p>
              <div aria-hidden="true" className="quiz-ai-loading-track">
                <span />
              </div>
            </div>
          )}
          <p className="quiz-ai-disclosure">
            Soal AI langsung masuk ke editor sebagai draf. Periksa isi dan
            kuncinya sebelum menyimpan quiz.
          </p>

          {generationFeedback && (
            <p
              aria-live="polite"
              className={`classroom-feedback classroom-feedback-${generationFeedback.kind}`}
              role={generationFeedback.kind === "error" ? "alert" : "status"}
            >
              {generationFeedback.text}
            </p>
          )}

        </section>

        <form className="quiz-form" onSubmit={handleSaveQuiz}>
          <div className="quiz-field">
            <label htmlFor="quiz-title">Judul quiz</label>
            <input
              id="quiz-title"
              maxLength={120}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Contoh: Pecahan dasar"
              required
              value={title}
            />
          </div>
          <div className="quiz-field">
            <label htmlFor="quiz-description">
              Deskripsi <span>(opsional)</span>
            </label>
            <textarea
              id="quiz-description"
              maxLength={1000}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Ringkasan materi atau tujuan quiz"
              rows={3}
              value={description}
            />
          </div>

          <fieldset className="quiz-time-settings quiz-authoring-time">
            <legend>Durasi pengerjaan</legend>
            <p className="quiz-time-help">
              Durasi ini akan digunakan setiap kali quiz dikerjakan.
            </p>
            <label className="quiz-time-choice">
              <input
                checked={useTimeLimit}
                name="authoring-time-limit"
                onChange={() => setUseTimeLimit(true)}
                type="radio"
              />
              <span>Ada batas waktu</span>
            </label>
            {useTimeLimit && (
              <div className="quiz-duration-field">
                <label htmlFor="authoring-quiz-duration">
                  Durasi (menit)
                </label>
                <input
                  id="authoring-quiz-duration"
                  max={360}
                  min={1}
                  onChange={(event) =>
                    setDurationMinutes(event.target.value)
                  }
                  required
                  type="number"
                  value={durationMinutes}
                />
              </div>
            )}
            <label className="quiz-time-choice">
              <input
                checked={!useTimeLimit}
                name="authoring-time-limit"
                onChange={() => setUseTimeLimit(false)}
                type="radio"
              />
              <span>Tanpa batas waktu</span>
            </label>
          </fieldset>

          <div className="quiz-question-list">
            {questions.map((question, questionIndex) => (
              <fieldset
                className="quiz-question-card"
                disabled={generatingQuestions || saving}
                key={question.id}
              >
                <legend>Soal {questionIndex + 1}</legend>
                <label htmlFor={`prompt-${question.id}`}>Teks soal</label>
                <textarea
                  id={`prompt-${question.id}`}
                  maxLength={1000}
                  onChange={(event) =>
                    updateQuestion(question.id, (current) => ({
                      ...current,
                      prompt: event.target.value,
                    }))
                  }
                  placeholder="Tulis pertanyaan..."
                  required
                  rows={3}
                  value={question.prompt}
                />

                {mode === "puzzle" && (
                  <div className="puzzle-template-card">
                    <div className="puzzle-template-card-heading">
                      <strong>Kartu soal puzzle</strong>
                      <span>DIBUAT OTOMATIS</span>
                    </div>
                    <PuzzleTemplatePreview
                      prompt={question.prompt}
                      questionNumber={questionIndex + 1}
                    />
                    <p className="puzzle-template-card-note">
                      Notes: Cukup input soal nya aja, nanti kepingan puzzle
                      akan kami buat secara otomatis
                    </p>

                  </div>
                )}

                {limitRunnerAnswers ? (
                  <div className="arcade-answer-editor-grid">
                    {question.options.map((option, optionIndex) => {
                      const side = optionIndex === 0 ? "kiri" : "kanan";
                      return (
                        <div className="arcade-answer-editor" key={option.id}>
                          <label className="arcade-form-field">
                            Pilihan {side} (maks. {ARCADE_ANSWER_MAX_LENGTH} karakter)
                            <input
                              maxLength={ARCADE_ANSWER_MAX_LENGTH}
                              onChange={(event) =>
                                updateQuestion(question.id, (current) => ({
                                  ...current,
                                  options: current.options.map((currentOption) =>
                                    currentOption.id === option.id
                                      ? {
                                        ...currentOption,
                                        text: event.target.value,
                                      }
                                      : currentOption,
                                  ),
                                }))
                              }
                              required
                              value={option.text}
                            />
                            <span className="arcade-char-count">
                              {option.text.length}/{ARCADE_ANSWER_MAX_LENGTH}
                            </span>
                          </label>
                          <label className="arcade-correct-choice">
                            <input
                              checked={option.isCorrect}
                              name={`correct-${question.id}`}
                              onChange={() =>
                                updateQuestion(question.id, (current) => ({
                                  ...current,
                                  options: current.options.map(
                                    (currentOption) => ({
                                      ...currentOption,
                                      isCorrect: currentOption.id === option.id,
                                    }),
                                  ),
                                }))
                              }
                              type="radio"
                            />
                            <span>Jawaban benar</span>
                          </label>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <>
                    <div className="quiz-options-heading">
                      <span>
                        {mode === "hyper_runner"
                          ? "Pilihan jawaban (maks. 2)"
                          : "Pilihan jawaban"}
                      </span>
                      <span>Pilih jawaban yang benar</span>
                    </div>
                    <div className="quiz-option-list">
                      {question.options.map((option, optionIndex) => (
                        <div className="quiz-option-row" key={option.id}>
                          <input
                            aria-label={`Pilihan ${optionIndex + 1} untuk soal ${questionIndex + 1}`}
                            maxLength={500}
                            onChange={(event) =>
                              updateQuestion(question.id, (current) => ({
                                ...current,
                                options: current.options.map((currentOption) =>
                                  currentOption.id === option.id
                                    ? { ...currentOption, text: event.target.value }
                                    : currentOption,
                                ),
                              }))
                            }
                            placeholder={`Pilihan ${optionIndex + 1}`}
                            required
                            value={option.text}
                          />
                          <input
                            aria-label={`Tandai pilihan ${optionIndex + 1} sebagai jawaban benar`}
                            checked={option.isCorrect}
                            name={`correct-${question.id}`}
                            onChange={() =>
                              updateQuestion(question.id, (current) => ({
                                ...current,
                                options: current.options.map((currentOption) => ({
                                  ...currentOption,
                                  isCorrect: currentOption.id === option.id,
                                })),
                              }))
                            }
                            type="radio"
                          />
                          <button
                            aria-label={`Hapus pilihan ${optionIndex + 1}`}
                            className="quiz-remove-button"
                            disabled={question.options.length <= 2}
                            onClick={() => removeOption(question.id, option.id)}
                            type="button"
                          >
                            Hapus
                          </button>
                        </div>
                      ))}
                    </div>
                  </>
                )}
                <div className="quiz-question-actions">
                  {!limitRunnerAnswers && (
                    <button
                      className="quiz-text-button"
                      disabled={
                        question.options.length >=
                        (mode === "hyper_runner" ? 2 : 6)
                      }
                      onClick={() => addOption(question.id)}
                      type="button"
                    >
                      {question.options.length >=
                      (mode === "hyper_runner" ? 2 : 6)
                        ? "Maksimal dua pilihan"
                        : "+ Tambah pilihan"}
                    </button>
                  )}
                  <button
                    className="quiz-text-button quiz-text-button-muted"
                    disabled={questions.length <= 1}
                    onClick={() => removeQuestion(question.id)}
                    type="button"
                  >
                    Hapus soal
                  </button>
                </div>
              </fieldset>
            ))}
          </div>

          <div className="quiz-form-actions">
            <button
              className="quiz-secondary-button"
              disabled={
                generatingQuestions || saving || questions.length >= 50
              }
              onClick={addQuestion}
              type="button"
            >
              + Tambah soal
            </button>
            <button
              className="classroom-submit classroom-submit-primary"
              disabled={saving || generatingQuestions}
              type="submit"
            >
              {saving && mode === "puzzle" && (
                <span aria-hidden="true" className="quiz-ai-spinner" />
              )}
              {saving
                ? mode === "puzzle"
                  ? "Membuat kartu..."
                  : "Menyimpan..."
                : editingQuizId
                  ? "Simpan perubahan"
                  : "Simpan quiz"}
            </button>
            {editingQuizId && (
              <button
                className="quiz-secondary-button"
                disabled={saving}
                onClick={resetEditor}
                type="button"
              >
                Batal edit
              </button>
            )}
          </div>
        </form>

        {feedback && (
          <p
            aria-live="polite"
            className={`classroom-feedback classroom-feedback-${feedback.kind}`}
            role={feedback.kind === "error" ? "alert" : "status"}
          >
            {feedback.text}
          </p>
        )}
        {classroomQuizCreated && (
          <Link
            className="classroom-create-quiz-link"
            href={
              classroomId
                ? `/dashboard/classroom/${encodeURIComponent(classroomId)}#classroom-quiz-assignments-${encodeURIComponent(classroomId)}`
                : "/dashboard/classroom"
            }
          >
            Buka Classroom untuk membagikan quiz
          </Link>
        )}
      </section>

      {!classroomId && <section aria-labelledby="my-quizzes-title" className="quiz-library">
        <div className="classroom-list-heading">
          <div>
            <p className="classroom-panel-label">KONTEN YANG KAMU BUAT</p>
            <h2 id="my-quizzes-title">Quiz saya</h2>
            <p className="quiz-library-note">
              Pilih quiz untuk mulai mengerjakan dengan timer atau tanpa batas
              waktu.
            </p>
          </div>
          <button
            className="classroom-refresh"
            disabled={loading}
            onClick={() => {
              setLoading(true);
              void refreshQuizzes()
                .catch(() =>
                  setListError(
                    "Daftar quiz belum dapat dimuat. Pastikan migrasi quiz sudah diterapkan ke proyek Supabase yang digunakan.",
                  ),
                )
                .finally(() => setLoading(false));
            }}
            type="button"
          >
            {loading ? "Memuat..." : "Muat ulang"}
          </button>
        </div>

        {listError ? (
          <p className="classroom-feedback classroom-feedback-error" role="alert">
            {listError}
          </p>
        ) : loading ? (
          <p className="classroom-empty">Memuat quiz...</p>
        ) : quizzes.length === 0 ? (
          <p className="classroom-empty">
            Quiz yang kamu simpan akan muncul di sini.
          </p>
        ) : (
          <div className="quiz-library-list">
            {quizzes.map((quiz) => (
              <article className="quiz-library-card" key={quiz.id}>
                <div>
                  <h3>{quiz.title}</h3>
                  {quiz.description && <p>{quiz.description}</p>}
                  <span className="quiz-duration-badge">
                    {quiz.duration_minutes === null
                      ? "Tanpa batas waktu"
                      : `${quiz.duration_minutes} menit`}
                  </span>
                </div>
                <div className="quiz-library-actions">
                  <time dateTime={quiz.created_at}>
                    {new Intl.DateTimeFormat("id-ID", {
                      dateStyle: "medium",
                    }).format(new Date(quiz.created_at))}
                  </time>
                  <QuizStartButton quizId={quiz.id} />
                  {quiz.has_attempts || quiz.has_open_assignments ? (
                    <span className="quiz-locked-badge">
                      {quiz.has_attempts
                        ? "Sudah dikerjakan · terkunci"
                        : "Sedang ditugaskan · terkunci"}
                    </span>
                  ) : (
                    <div className="quiz-manage-actions">
                      <button
                        className="quiz-manage-button"
                        disabled={saving || editingQuizId !== null}
                        onClick={() => void handleEditQuiz(quiz)}
                        type="button"
                      >
                        Edit
                      </button>
                      <button
                        className="quiz-manage-button quiz-manage-delete"
                        disabled={saving || editingQuizId !== null}
                        onClick={() => void handleDeleteQuiz(quiz)}
                        type="button"
                      >
                        Hapus
                      </button>
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>}
    </div>}</LocalizedContent>
  );
}
