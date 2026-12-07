import * as THREE from "three";

type ArcadeTextLayout = {
  fontSize: number;
  lineHeight: number;
  lines: string[];
};

function getArcadeTextLayout(
  text: string,
  context: CanvasRenderingContext2D,
  maxFontSize = 220,
): ArcadeTextLayout {
  const canvasWidth = 1200;
  const canvasHeight = 1024;
  const maxTextWidth = canvasWidth - 48;

  const wrapText = (fontSize: number) => {
    context.font = `bold ${fontSize}px Arial, sans-serif`;
    const words: string[] = [];

    for (const word of text.trim().split(/\s+/)) {
      if (context.measureText(word).width <= maxTextWidth) {
        words.push(word);
        continue;
      }

      let chunk = "";
      for (const character of word) {
        if (
          context.measureText(chunk + character).width > maxTextWidth &&
          chunk
        ) {
          words.push(chunk);
          chunk = character;
        } else {
          chunk += character;
        }
      }
      if (chunk) words.push(chunk);
    }

    const lines: string[] = [];
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (context.measureText(candidate).width > maxTextWidth && line) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) lines.push(line);
    return lines;
  };

  const verticalPadding = 32;
  let fontSize = maxFontSize;
  let lines = wrapText(fontSize);
  let lineHeight = fontSize * 1.12;

  while (
    fontSize > 2 &&
    lines.length * lineHeight > canvasHeight - verticalPadding * 2
  ) {
    fontSize -= 2;
    lines = wrapText(fontSize);
    lineHeight = fontSize * 1.12;
  }

  return { fontSize, lineHeight, lines };
}

function getArcadeTextFontSize(text: string) {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) throw new Error("Canvas text rendering is unavailable.");
  return getArcadeTextLayout(text, context).fontSize;
}

export function createArcadeTextSprite(
  text: string,
  maxFontSize = 128,
): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 1024;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas text rendering is unavailable.");
  const maxTextWidth = canvas.width - 48;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.lineJoin = "round";
  context.strokeStyle = "#171717";
  context.fillStyle = "#fffefa";

  const { fontSize, lineHeight, lines } = getArcadeTextLayout(
    text,
    context,
    maxFontSize,
  );
  const textBlockHeight = lines.length * lineHeight;
  const firstLineY = (canvas.height - textBlockHeight) / 2 + lineHeight / 2;
  context.lineWidth = Math.max(2, fontSize * 0.11);
  lines.forEach((textLine, index) => {
    const y = firstLineY + index * lineHeight;
    context.strokeText(textLine, canvas.width / 2, y, maxTextWidth);
    context.fillText(textLine, canvas.width / 2, y, maxTextWidth);
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true }),
  );
  return sprite;
}

export function createArcadeAnswerGate(
  leftText: string,
  rightText: string,
): THREE.Group {
  const group = new THREE.Group();
  const fontSize = Math.min(
    getArcadeTextFontSize(leftText),
    getArcadeTextFontSize(rightText),
  );

  for (const [x, text] of [
    [-2.4, leftText],
    [2.4, rightText],
  ] as const) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(4.9, 6.2, 1.1),
      new THREE.MeshStandardMaterial({ color: 0x6154e8 }),
    );
    mesh.position.set(x, 3.1, 0);
    group.add(mesh);

    const sprite = createArcadeTextSprite(text, fontSize);
    sprite.position.set(x, 3.1, 0.62);
    sprite.scale.set(4.8, 6.0, 1);
    group.add(sprite);
  }

  return group;
}
