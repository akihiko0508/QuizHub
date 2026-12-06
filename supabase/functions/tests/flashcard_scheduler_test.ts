/// <reference lib="deno.ns" />

import { scheduleFlashcardReview } from "../../../src/lib/flashcard/scheduler.ts";

Deno.test("easy cards leave the review queue", () => {
  const queue = scheduleFlashcardReview(["a", "b", "c"], "a", "easy");
  if (queue.join(",") !== "b,c") {
    throw new Error("Easy cards should be considered mastered.");
  }
});

Deno.test("hard cards return before medium cards", () => {
  const hardQueue = scheduleFlashcardReview(["a", "b", "c"], "a", "hard");
  const mediumQueue = scheduleFlashcardReview(["a", "b", "c"], "a", "medium");

  if (hardQueue.join(",") !== "b,a,c") {
    throw new Error("Hard cards should return after one other card.");
  }
  if (mediumQueue.join(",") !== "b,c,a") {
    throw new Error("Medium cards should return after two other cards.");
  }
});

Deno.test("unmastered cards stay in a one-card review session", () => {
  const queue = scheduleFlashcardReview(["a"], "a", "hard");
  if (queue.join(",") !== "a") {
    throw new Error("Hard cards should not be dropped from the session.");
  }
});

Deno.test("the queue is unchanged when the current card is not first", () => {
  const original = ["a", "b"];
  const queue = scheduleFlashcardReview(original, "b", "hard");
  if (queue.join(",") !== original.join(",")) {
    throw new Error("A mismatched current card should not alter the queue.");
  }
});
