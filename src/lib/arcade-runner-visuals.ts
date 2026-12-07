import * as THREE from "three";

export function createArcadeTextSprite(text: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 1024;
  const context = canvas.getContext("2d")!;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.lineJoin = "round";
  context.strokeStyle = "#171717";
  context.fillStyle = "#fffefa";

  const wrapText = (fontSize: number) => {
    context.font = `bold ${fontSize}px Arial, sans-serif`;
    const words: string[] = [];

    for (const word of text.trim().split(/\s+/)) {
      if (context.measureText(word).width <= 1080) {
        words.push(word);
        continue;
      }

      let chunk = "";
      for (const character of word) {
        if (context.measureText(chunk + character).width > 1080 && chunk) {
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
      if (context.measureText(candidate).width > 1080 && line) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) lines.push(line);
    return lines;
  };

  let fontSize = 128;
  let lines = wrapText(fontSize);
  let lineHeight = fontSize * 1.2;
  const verticalPadding = 64;

  while (
    fontSize > 2 &&
    lines.length * lineHeight > canvas.height - verticalPadding * 2
  ) {
    fontSize -= 2;
    lines = wrapText(fontSize);
    lineHeight = fontSize * 1.2;
  }

  const textBlockHeight = lines.length * lineHeight;
  const firstLineY = (canvas.height - textBlockHeight) / 2 + lineHeight / 2;
  context.lineWidth = Math.max(2, fontSize * 0.14);
  lines.forEach((textLine, index) => {
    const y = firstLineY + index * lineHeight;
    context.strokeText(textLine, canvas.width / 2, y, 1120);
    context.fillText(textLine, canvas.width / 2, y, 1120);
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

    const sprite = createArcadeTextSprite(text);
    sprite.position.set(x, 3.1, 0.62);
    sprite.scale.set(4.8, 5.8, 1);
    group.add(sprite);
  }

  return group;
}
