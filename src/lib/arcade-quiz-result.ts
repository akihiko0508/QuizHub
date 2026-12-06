export type ArcadeAttemptOption = {
  id: string;
  text: string;
  isCorrect: boolean;
  selected: boolean;
};

export type ArcadeAttemptQuestion = {
  id: string;
  prompt: string;
  options: ArcadeAttemptOption[];
};

export type ArcadeAttemptResult = {
  attemptId: string | null;
  quizId: string;
  title: string;
  score: number;
  totalQuestions: number;
  percentage: number;
  submittedAt: string;
  character: "male" | "female";
  questions: ArcadeAttemptQuestion[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isArcadeAttemptResult(
  value: unknown,
): value is ArcadeAttemptResult {
  if (
    !isRecord(value) ||
    (value.attemptId !== null && typeof value.attemptId !== "string") ||
    typeof value.quizId !== "string" ||
    typeof value.title !== "string" ||
    typeof value.score !== "number" ||
    !Number.isInteger(value.score) ||
    typeof value.totalQuestions !== "number" ||
    !Number.isInteger(value.totalQuestions) ||
    typeof value.percentage !== "number" ||
    typeof value.submittedAt !== "string" ||
    (value.character !== "male" && value.character !== "female") ||
    !Array.isArray(value.questions) ||
    value.questions.length < 1 ||
    value.questions.length > 50 ||
    value.totalQuestions !== value.questions.length ||
    value.score < 0 ||
    value.score > value.totalQuestions ||
    value.percentage !== Math.round((value.score / value.totalQuestions) * 1000) / 10
  ) {
    return false;
  }

  let correctCount = 0;
  for (const question of value.questions) {
    if (
      !isRecord(question) ||
      typeof question.id !== "string" ||
      typeof question.prompt !== "string" ||
      !Array.isArray(question.options) ||
      question.options.length !== 2 ||
      !question.options.every(
        (option) =>
          isRecord(option) &&
          typeof option.id === "string" &&
          typeof option.text === "string" &&
          typeof option.isCorrect === "boolean" &&
          typeof option.selected === "boolean",
      )
    ) {
      return false;
    }

    const options = question.options;
    const correctOptions = options.filter(
      (option) => isRecord(option) && option.isCorrect,
    );
    const selectedOptions = options.filter(
      (option) => isRecord(option) && option.selected,
    );
    if (correctOptions.length !== 1 || selectedOptions.length !== 1) {
      return false;
    }
    if (selectedOptions[0].isCorrect) correctCount += 1;
  }

  return correctCount === value.score;
}
