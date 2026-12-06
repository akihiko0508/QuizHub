import { wrapPuzzleText } from "../../../src/lib/puzzle/text.ts";

Deno.test("wraps question text without losing words", () => {
  const lines = wrapPuzzleText("Susun soal menjadi puzzle", 10);

  if (
    lines.join("|") !== "Susun soal|menjadi|puzzle" ||
    lines.join(" ") !== "Susun soal menjadi puzzle"
  ) {
    throw new Error("Question text was not wrapped without losing words.");
  }
});

Deno.test("splits long unbroken text to fit the template", () => {
  const lines = wrapPuzzleText("ABCDEFGHIJ", 4);
  if (lines.join("|") !== "ABCD|EFGH|IJ") {
    throw new Error("Long unbroken text was not split correctly.");
  }
});

Deno.test("uses a readable placeholder for an empty prompt", () => {
  const lines = wrapPuzzleText("   ", 20);
  if (lines.length !== 1 || lines[0] !== "Teks soal akan tampil di sini.") {
    throw new Error("Empty prompts should use a readable placeholder.");
  }
});
