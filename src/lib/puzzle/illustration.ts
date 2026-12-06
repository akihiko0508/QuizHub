import { wrapPuzzleText } from "./text";

export const PUZZLE_TEMPLATE_SIZE = 640;

export function drawPuzzleTemplate(
  canvas: HTMLCanvasElement,
  prompt: string,
  questionNumber: number,
): void {
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Browser tidak dapat menyiapkan gambar puzzle.");
  }

  const size = PUZZLE_TEMPLATE_SIZE;
  canvas.width = size;
  canvas.height = size;

  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, size, size);
  context.strokeStyle = "#171717";
  context.lineWidth = 8;
  context.strokeRect(16, 16, size - 32, size - 32);

  context.fillStyle = "#d3f36b";
  context.fillRect(42, 42, 48, 24);
  context.fillStyle = "#171717";
  context.font = "800 14px Arial, Helvetica, sans-serif";
  context.textAlign = "left";
  context.textBaseline = "middle";
  context.fillText("QUIZHUB · PUZZLE", 42, 88);
  context.textAlign = "right";
  context.fillText(
    `SOAL ${String(questionNumber).padStart(2, "0")}`,
    size - 42,
    88,
  );

  context.strokeStyle = "#6154e8";
  context.lineWidth = 4;
  context.beginPath();
  context.moveTo(42, 118);
  context.lineTo(size - 42, 118);
  context.stroke();

  const displayPrompt = prompt.trim() || "Teks soal akan tampil di sini.";
  const maxTextWidth = size - 112;
  const maxTextHeight = 360;
  let fontSize = 44;
  let lines = wrapPuzzleText(
    displayPrompt,
    Math.floor(maxTextWidth / (fontSize * 0.58)),
  );

  while (
    fontSize > 12 &&
    lines.length * fontSize * 1.35 > maxTextHeight
  ) {
    fontSize -= 2;
    lines = wrapPuzzleText(
      displayPrompt,
      Math.floor(maxTextWidth / (fontSize * 0.58)),
    );
  }

  const lineHeight = fontSize * 1.35;
  const firstLineY = size / 2 - ((lines.length - 1) * lineHeight) / 2;
  context.fillStyle = "#171717";
  context.font = `700 ${fontSize}px Arial, Helvetica, sans-serif`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  lines.forEach((line, index) => {
    context.fillText(
      line,
      size / 2,
      firstLineY + index * lineHeight,
      maxTextWidth,
    );
  });

  context.fillStyle = "#65635e";
  context.font = "800 12px Arial, Helvetica, sans-serif";
  context.fillText("SUSUN KEPINGAN UNTUK MEMBACA SOAL", size / 2, size - 54);
}

export async function createPuzzleImageBlob(
  prompt: string,
  questionNumber: number,
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  drawPuzzleTemplate(canvas, prompt, questionNumber);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Gambar kartu soal tidak dapat dibuat."));
        return;
      }
      resolve(blob);
    }, "image/png");
  });
}
