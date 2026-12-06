export type FlashcardRating = "easy" | "medium" | "hard";

export function scheduleFlashcardReview(
  queue: string[],
  currentCardId: string,
  rating: FlashcardRating,
): string[] {
  if (queue[0] !== currentCardId) return queue;

  const remaining = queue.slice(1);
  if (rating === "easy") return remaining;

  const delay = rating === "hard" ? 1 : 2;
  const position = Math.min(delay, remaining.length);
  remaining.splice(position, 0, currentCardId);
  return remaining;
}
