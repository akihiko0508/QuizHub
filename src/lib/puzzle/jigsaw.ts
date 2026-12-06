export const JIGSAW_STAGE = {
  width: 1000,
  height: 600,
  boardX: 20,
  boardY: 20,
  boardSize: 540,
  trayX: 600,
  trayY: 20,
  trayWidth: 380,
  trayHeight: 560,
  trayScale: 0.52,
} as const;

const GRID_SIZES = [
  { rows: 2, columns: 2 },
  { rows: 2, columns: 3 },
  { rows: 3, columns: 3 },
] as const;

type GridSize = { rows: 2 | 3; columns: 2 | 3 };

export type JigsawPiece = {
  id: number;
  row: number;
  column: number;
  x: number;
  y: number;
  rotation: 0 | 90 | 180 | 270;
  locked: boolean;
  path: string;
  cellX: number;
  cellY: number;
  cellWidth: number;
  cellHeight: number;
  tab: number;
};

export type JigsawLayout = {
  rows: GridSize["rows"];
  columns: GridSize["columns"];
  pieces: JigsawPiece[];
};

function randomIndex(length: number, random: () => number) {
  return Math.min(length - 1, Math.floor(random() * length));
}

function edgePath(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  sign: number,
  depth: number,
) {
  if (sign === 0) return `L ${endX} ${endY}`;

  const deltaX = endX - startX;
  const deltaY = endY - startY;
  const length = Math.hypot(deltaX, deltaY);
  const tangentX = deltaX / length;
  const tangentY = deltaY / length;
  const normalX = tangentY * sign;
  const normalY = -tangentX * sign;
  const point = (fraction: number, offset: number) => ({
    x: startX + deltaX * fraction + normalX * offset,
    y: startY + deltaY * fraction + normalY * offset,
  });
  const p1 = point(0.34, 0);
  const p2 = point(0.4, depth * 0.45);
  const p3 = point(0.44, depth);
  const p4 = point(0.56, depth);
  const p5 = point(0.6, depth * 0.45);
  const p6 = point(0.66, 0);

  return [
    `L ${p1.x} ${p1.y}`,
    `C ${p2.x} ${p2.y}, ${p3.x} ${p3.y}, ${p3.x} ${p3.y}`,
    `C ${p3.x + normalX * depth * 0.35} ${p3.y + normalY * depth * 0.35}, ${p4.x + normalX * depth * 0.35} ${p4.y + normalY * depth * 0.35}, ${p4.x} ${p4.y}`,
    `C ${p5.x} ${p5.y}, ${p6.x} ${p6.y}, ${p6.x} ${p6.y}`,
    `L ${endX} ${endY}`,
  ].join(" ");
}

function createPiecePath(
  row: number,
  column: number,
  rows: number,
  columns: number,
  cellWidth: number,
  cellHeight: number,
  tab: number,
  verticalSigns: number[][],
  horizontalSigns: number[][],
) {
  const x = column * cellWidth;
  const y = row * cellHeight;
  const top = row === 0 ? 0 : -horizontalSigns[row - 1][column];
  const right = column === columns - 1 ? 0 : verticalSigns[row][column];
  const bottom = row === rows - 1 ? 0 : horizontalSigns[row][column];
  const left = column === 0 ? 0 : -verticalSigns[row][column - 1];
  const depth = tab * 0.78;

  return [
    `M ${x} ${y}`,
    edgePath(x, y, x + cellWidth, y, top, depth),
    edgePath(x + cellWidth, y, x + cellWidth, y + cellHeight, right, depth),
    edgePath(
      x + cellWidth,
      y + cellHeight,
      x,
      y + cellHeight,
      bottom,
      depth,
    ),
    edgePath(x, y + cellHeight, x, y, left, depth),
    "Z",
  ].join(" ");
}

export function createJigsawLayout(
  random: () => number = Math.random,
): JigsawLayout {
  const grid = GRID_SIZES[randomIndex(GRID_SIZES.length, random)];
  const { rows, columns } = grid;
  const cellWidth = JIGSAW_STAGE.boardSize / columns;
  const cellHeight = JIGSAW_STAGE.boardSize / rows;
  const tab = Math.min(cellWidth, cellHeight) * 0.1;
  const verticalSigns = Array.from({ length: rows }, () =>
    Array.from({ length: columns - 1 }, () =>
      random() < 0.5 ? -1 : 1,
    ),
  );
  const horizontalSigns = Array.from({ length: rows - 1 }, () =>
    Array.from({ length: columns }, () =>
      random() < 0.5 ? -1 : 1,
    ),
  );
  const pieceCount = rows * columns;
  const trayColumns = Math.min(3, Math.ceil(Math.sqrt(pieceCount)));
  const trayRows = Math.ceil(pieceCount / trayColumns);
  const trayCellWidth = JIGSAW_STAGE.trayWidth / trayColumns;
  const trayCellHeight = JIGSAW_STAGE.trayHeight / trayRows;
  const pieceWidth = (cellWidth + tab * 2) * JIGSAW_STAGE.trayScale;
  const pieceHeight = (cellHeight + tab * 2) * JIGSAW_STAGE.trayScale;
  const positions = Array.from({ length: pieceCount }, (_, index) => index);

  for (let index = positions.length - 1; index > 0; index -= 1) {
    const swapIndex = randomIndex(index + 1, random);
    [positions[index], positions[swapIndex]] = [
      positions[swapIndex],
      positions[index],
    ];
  }

  const pieces = Array.from({ length: pieceCount }, (_, id) => {
    const row = Math.floor(id / columns);
    const column = id % columns;
    const trayIndex = positions[id];
    const trayColumn = trayIndex % trayColumns;
    const trayRow = Math.floor(trayIndex / trayColumns);
    const availableX = Math.max(0, trayCellWidth - pieceWidth);
    const availableY = Math.max(0, trayCellHeight - pieceHeight);

    return {
      id,
      row,
      column,
      x:
        JIGSAW_STAGE.trayX +
        trayColumn * trayCellWidth +
        random() * availableX,
      y:
        JIGSAW_STAGE.trayY +
        trayRow * trayCellHeight +
        random() * availableY,
      rotation: (randomIndex(4, random) * 90) as JigsawPiece["rotation"],
      locked: false,
      path: createPiecePath(
        row,
        column,
        rows,
        columns,
        cellWidth,
        cellHeight,
        tab,
        verticalSigns,
        horizontalSigns,
      ),
      cellX: column * cellWidth,
      cellY: row * cellHeight,
      cellWidth,
      cellHeight,
      tab,
    };
  });

  return { rows, columns, pieces };
}

export function isJigsawLayout(value: unknown): value is JigsawLayout {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const layout = value as Record<string, unknown>;
  const validGrid = GRID_SIZES.some(
    (grid) => layout.rows === grid.rows && layout.columns === grid.columns,
  );
  if (!validGrid || !Array.isArray(layout.pieces)) return false;
  const expectedCount = Number(layout.rows) * Number(layout.columns);
  if (layout.pieces.length !== expectedCount) return false;

  return layout.pieces.every((piece, index) => {
    if (!piece || typeof piece !== "object" || Array.isArray(piece)) {
      return false;
    }
    const item = piece as Record<string, unknown>;
    return (
      item.id === index &&
      typeof item.row === "number" &&
      Number.isInteger(item.row) &&
      item.row >= 0 &&
      item.row < Number(layout.rows) &&
      typeof item.column === "number" &&
      Number.isInteger(item.column) &&
      item.column >= 0 &&
      item.column < Number(layout.columns) &&
      typeof item.x === "number" &&
      Number.isFinite(item.x) &&
      item.x >= 0 &&
      item.x <= JIGSAW_STAGE.width &&
      typeof item.y === "number" &&
      Number.isFinite(item.y) &&
      item.y >= 0 &&
      item.y <= JIGSAW_STAGE.height &&
      [0, 90, 180, 270].includes(item.rotation as number) &&
      typeof item.locked === "boolean" &&
      typeof item.path === "string" &&
      item.path.length < 2048 &&
      /^[MmLlCcZz0-9., -]+$/.test(item.path) &&
      typeof item.cellX === "number" &&
      Number.isFinite(item.cellX) &&
      typeof item.cellY === "number" &&
      Number.isFinite(item.cellY) &&
      typeof item.cellWidth === "number" &&
      Number.isFinite(item.cellWidth) &&
      item.cellWidth > 0 &&
      typeof item.cellHeight === "number" &&
      Number.isFinite(item.cellHeight) &&
      item.cellHeight > 0 &&
      typeof item.tab === "number" &&
      Number.isFinite(item.tab) &&
      item.tab > 0
    );
  });
}
