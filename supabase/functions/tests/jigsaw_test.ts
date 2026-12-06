/// <reference lib="deno.ns" />

import {
  createJigsawLayout,
  isJigsawLayout,
} from "../../../src/lib/puzzle/jigsaw.ts";

Deno.test("jigsaw layouts use the supported random grid sizes", () => {
  const twoByTwo = createJigsawLayout(() => 0);
  const twoByThree = createJigsawLayout(() => 0.4);
  const threeByThree = createJigsawLayout(() => 0.99);

  if (
    twoByTwo.rows !== 2 ||
    twoByTwo.columns !== 2 ||
    twoByTwo.pieces.length !== 4
  ) {
    throw new Error("Expected a 2 by 2 puzzle layout.");
  }
  if (
    twoByThree.rows !== 2 ||
    twoByThree.columns !== 3 ||
    twoByThree.pieces.length !== 6
  ) {
    throw new Error("Expected a 2 by 3 puzzle layout.");
  }
  if (
    threeByThree.rows !== 3 ||
    threeByThree.columns !== 3 ||
    threeByThree.pieces.length !== 9
  ) {
    throw new Error("Expected a 3 by 3 puzzle layout.");
  }
});

Deno.test("jigsaw layouts preserve valid piece geometry for local storage", () => {
  const layout = createJigsawLayout(() => 0.4);
  if (!isJigsawLayout(layout)) {
    throw new Error("Generated puzzle layout failed validation.");
  }

  const invalidLayout = {
    ...layout,
    pieces: layout.pieces.map((piece, index) =>
      index === 0 ? { ...piece, path: "<script>" } : piece
    ),
  };
  if (isJigsawLayout(invalidLayout)) {
    throw new Error("Invalid SVG path was accepted.");
  }
});
