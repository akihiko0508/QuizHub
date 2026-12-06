export type LearningAnalysis = {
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

function boundedText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text) return null;
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength - 3).trimEnd()}...`;
}

function readTextList(
  value: unknown,
  maxItems: number,
  maxLength: number,
): string[] | null {
  if (!Array.isArray(value)) return null;
  const items: string[] = [];

  for (const rawItem of value) {
    const item = boundedText(rawItem, maxLength);
    if (item) items.push(item);
    if (items.length >= maxItems) break;
  }

  return items;
}

export function normalizeLearningAnalysis(
  value: unknown,
  reviewablePositions: Set<number>,
): LearningAnalysis | null {
  if (
    !isRecord(value) ||
    !Array.isArray(value.materiPerluDipelajari)
  ) {
    return null;
  }

  const ringkasan = boundedText(value.ringkasan, 700);
  const kekuatan = readTextList(value.kekuatan, 4, 300);
  const langkahLanjut = readTextList(value.langkahLanjut, 4, 300);
  if (!ringkasan || !kekuatan || !langkahLanjut) return null;

  const materiPerluDipelajari: LearningAnalysis["materiPerluDipelajari"] = [];
  const seenPositions = new Set<number>();
  for (const rawItem of value.materiPerluDipelajari) {
    if (!isRecord(rawItem)) continue;
    const position = typeof rawItem.nomorSoal === "number"
      ? rawItem.nomorSoal
      : typeof rawItem.nomorSoal === "string" &&
          /^\d{1,2}$/.test(rawItem.nomorSoal)
      ? Number(rawItem.nomorSoal)
      : NaN;

    if (
      !Number.isInteger(position) ||
      !reviewablePositions.has(position) ||
      seenPositions.has(position) ||
      materiPerluDipelajari.length >= 10
    ) {
      continue;
    }

    if (
      typeof rawItem.temuan !== "string" ||
      typeof rawItem.penjelasan !== "string" ||
      typeof rawItem.saran !== "string"
    ) {
      continue;
    }

    const temuan = boundedText(rawItem.temuan, 300);
    const penjelasan = boundedText(rawItem.penjelasan, 500);
    const saran = boundedText(rawItem.saran, 300);
    if (!temuan || !penjelasan || !saran) continue;

    materiPerluDipelajari.push({
      nomorSoal: position,
      temuan,
      penjelasan,
      saran,
    });
    seenPositions.add(position);
  }

  return {
    ringkasan,
    kekuatan,
    materiPerluDipelajari,
    langkahLanjut,
  };
}
