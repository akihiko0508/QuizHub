export function wrapPuzzleText(text: string, maxCharacters: number): string[] {
  const lineLimit = Math.max(1, Math.floor(maxCharacters));
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return ["Teks soal akan tampil di sini."];

  const lines: string[] = [];
  let line = "";

  for (const word of words) {
    let remainingWord = word;
    while (remainingWord.length > lineLimit) {
      if (line) {
        lines.push(line);
        line = "";
      }
      lines.push(remainingWord.slice(0, lineLimit));
      remainingWord = remainingWord.slice(lineLimit);
    }

    const candidate = line ? `${line} ${remainingWord}` : remainingWord;
    if (line && candidate.length > lineLimit) {
      lines.push(line);
      line = remainingWord;
    } else {
      line = candidate;
    }
  }

  if (line) lines.push(line);
  return lines;
}
