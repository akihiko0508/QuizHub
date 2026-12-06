import { normalizeLearningAnalysis } from "./analysis.ts";

Deno.test("normalizes analysis text and keeps only reviewable questions", () => {
  const longText = "x".repeat(800);
  const result = normalizeLearningAnalysis(
    {
      ringkasan: longText,
      kekuatan: [
        "Kekuatan 1",
        "",
        123,
        "Kekuatan 2",
        "Kekuatan 3",
        "Kekuatan 4",
        "Extra",
      ],
      materiPerluDipelajari: [
        {
          nomorSoal: 1,
          temuan: "Soal benar",
          penjelasan: "Tidak perlu ditampilkan",
          saran: "Tidak perlu ditampilkan",
        },
        {
          nomorSoal: 2,
          temuan: "",
          penjelasan: "Tidak lengkap",
          saran: "Tidak lengkap",
        },
        {
          nomorSoal: "2",
          temuan: longText,
          penjelasan: longText,
          saran: longText,
        },
      ],
      langkahLanjut: [
        "Langkah 1",
        "Langkah 2",
        "Langkah 3",
        "Langkah 4",
        "Extra",
      ],
    },
    new Set([2]),
  );

  if (!result) throw new Error("Expected analysis to be normalized.");
  if (result.ringkasan.length !== 700) {
    throw new Error("Summary was not limited to 700 characters.");
  }
  if (result.kekuatan.length !== 4 || result.langkahLanjut.length !== 4) {
    throw new Error("Analysis lists were not limited to four items.");
  }
  if (
    result.materiPerluDipelajari.length !== 1 ||
    result.materiPerluDipelajari[0].nomorSoal !== 2 ||
    result.materiPerluDipelajari[0].penjelasan.length !== 500
  ) {
    throw new Error(
      "Only reviewable questions should be included and bounded.",
    );
  }
});

Deno.test("rejects analyses with missing or empty required fields", () => {
  const result = normalizeLearningAnalysis(
    {
      ringkasan: " ",
      kekuatan: [],
      materiPerluDipelajari: [],
      langkahLanjut: [],
    },
    new Set(),
  );

  if (result !== null) {
    throw new Error("Expected invalid required content to be rejected.");
  }
});
