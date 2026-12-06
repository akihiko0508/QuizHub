import { FunctionsHttpError } from "@supabase/supabase-js";

export type GeneratedQuestion = {
  prompt: string;
  options: Array<{
    text: string;
    isCorrect: boolean;
  }>;
};

const MAX_SOURCE_FILE_BYTES = 4_000_000;

export const SOURCE_FILE_ACCEPT = ".pdf,.docx,.pptx,.txt,.md";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isGeneratedQuestion(value: unknown): value is GeneratedQuestion {
  if (
    !isRecord(value) ||
    typeof value.prompt !== "string" ||
    !value.prompt.trim() ||
    value.prompt.length > 1000 ||
    !Array.isArray(value.options) ||
    value.options.length < 2 ||
    value.options.length > 6 ||
    !value.options.every(
      (option) =>
        isRecord(option) &&
        typeof option.text === "string" &&
        Boolean(option.text.trim()) &&
        option.text.length <= 500 &&
        typeof option.isCorrect === "boolean",
    )
  ) {
    return false;
  }

  return value.options.filter((option) => option.isCorrect).length === 1;
}

export function isGeneratedQuestionList(
  value: unknown,
): value is GeneratedQuestion[] {
  return Array.isArray(value) && value.every(isGeneratedQuestion);
}

export function getSourceFileValidationError(file: File): string | null {
  if (!/\.(pdf|docx|pptx|txt|md)$/i.test(file.name)) {
    return "Pilih file PDF, DOCX, PPTX, TXT, atau Markdown.";
  }
  if (file.size > MAX_SOURCE_FILE_BYTES) {
    return "Ukuran file maksimal 4 MB.";
  }
  return null;
}

export async function fileToBase64(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const chunks: string[] = [];
  const chunkSize = 0x8000;

  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    chunks.push(
      String.fromCharCode(...bytes.subarray(offset, offset + chunkSize)),
    );
  }

  return btoa(chunks.join(""));
}

export async function getFunctionErrorMessage(error: unknown) {
  if (
    error instanceof FunctionsHttpError &&
    error.context instanceof Response
  ) {
    try {
      const responseBody: unknown = await error.context.json();
      if (isRecord(responseBody) && typeof responseBody.error === "string") {
        return responseBody.error;
      }
    } catch {
      return error.message;
    }
  }

  return error instanceof Error
    ? error.message
    : "Soal belum dapat dibuat. Coba lagi.";
}
