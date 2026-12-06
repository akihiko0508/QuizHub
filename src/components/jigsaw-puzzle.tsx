"use client";


import { LocalizedContent } from "@/lib/app-preferences";
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
  createJigsawLayout,
  isJigsawLayout,
  JIGSAW_STAGE,
  type JigsawLayout,
  type JigsawPiece,
} from "@/lib/puzzle/jigsaw";

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function getSvgPoint(event: ReactPointerEvent<SVGSVGElement>) {
  const bounds = event.currentTarget.getBoundingClientRect();
  return {
    x: ((event.clientX - bounds.left) / bounds.width) * JIGSAW_STAGE.width,
    y: ((event.clientY - bounds.top) / bounds.height) * JIGSAW_STAGE.height,
  };
}

export function JigsawPuzzle({
  attemptId,
  questionId,
  imageUrl,
  onSolved,
}: {
  attemptId: string;
  questionId: string;
  imageUrl: string;
  onSolved: () => void;
}) {
  const storageKey = `quizhub-puzzle:${attemptId}:${questionId}`;
  const [layout, setLayout] = useState<JigsawLayout | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [selectedPieceId, setSelectedPieceId] = useState<number | null>(null);
  const [storageWarning, setStorageWarning] = useState(false);
  const dragRef = useRef<{
    pieceId: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  const solvedCallbackKey = useRef("");

  useEffect(() => {
    const frameId = window.requestAnimationFrame(() => {
      solvedCallbackKey.current = "";

      let restoredLayout: JigsawLayout | null = null;
      try {
        const saved = window.localStorage.getItem(storageKey);
        if (saved) {
          const parsed: unknown = JSON.parse(saved);
          if (isJigsawLayout(parsed)) {
            restoredLayout = parsed;
          } else {
            window.localStorage.removeItem(storageKey);
          }
        }
      } catch {
        setStorageWarning(true);
      }

      const nextLayout = restoredLayout ?? createJigsawLayout();
      setLayout(nextLayout);
      setSelectedPieceId(
        nextLayout.pieces.find((piece) => !piece.locked)?.id ?? null,
      );
      setIsLoaded(true);
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [storageKey]);

  useEffect(() => {
    if (!isLoaded || !layout) return;

    try {
      window.localStorage.setItem(storageKey, JSON.stringify(layout));
    } catch {
      window.requestAnimationFrame(() => setStorageWarning(true));
    }
  }, [isLoaded, layout, storageKey]);

  const solved = Boolean(
    layout &&
      layout.pieces.length > 0 &&
      layout.pieces.every((piece) => piece.locked),
  );

  useEffect(() => {
    if (
      isLoaded &&
      solved &&
      solvedCallbackKey.current !== storageKey
    ) {
      solvedCallbackKey.current = storageKey;
      onSolved();
    }
  }, [isLoaded, onSolved, solved, storageKey]);

  function selectPiece(pieceId: number) {
    setSelectedPieceId(pieceId);
  }

  function rotateSelectedPiece() {
    if (selectedPieceId === null) return;
    setLayout((current) => {
      if (!current) return current;
      return {
        ...current,
        pieces: current.pieces.map((piece) =>
        piece.id === selectedPieceId && !piece.locked
          ? {
            ...piece,
            rotation: ((piece.rotation + 90) % 360) as JigsawPiece["rotation"],
          }
          : piece,
        ),
      };
    });
  }

  function handlePointerDown(event: ReactPointerEvent<SVGSVGElement>) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const pieceElement = target.closest("[data-piece-id]");
    if (!pieceElement) return;

    const pieceId = Number(pieceElement.getAttribute("data-piece-id"));
    const piece = layout?.pieces.find((item) => item.id === pieceId);
    if (!piece || piece.locked) return;

    const point = getSvgPoint(event);
    dragRef.current = {
      pieceId,
      offsetX: point.x - piece.x,
      offsetY: point.y - piece.y,
    };
    setSelectedPieceId(pieceId);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    const point = getSvgPoint(event);

    setLayout((current) => {
      if (!current) return current;
      return {
        ...current,
        pieces: current.pieces.map((piece) => {
        if (piece.id !== drag.pieceId || piece.locked) return piece;
        const width =
          (piece.cellWidth + piece.tab * 2) * JIGSAW_STAGE.trayScale;
        const height =
          (piece.cellHeight + piece.tab * 2) * JIGSAW_STAGE.trayScale;
        return {
          ...piece,
          x: clamp(point.x - drag.offsetX, 0, JIGSAW_STAGE.width - width),
          y: clamp(point.y - drag.offsetY, 0, JIGSAW_STAGE.height - height),
        };
        }),
      };
    });
  }

  function handlePointerUp(event: ReactPointerEvent<SVGSVGElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;

    const piece = layout?.pieces.find((item) => item.id === drag.pieceId);
    if (!piece || piece.locked || piece.rotation !== 0) return;

    const displayedWidth =
      (piece.cellWidth + piece.tab * 2) * JIGSAW_STAGE.trayScale;
    const displayedHeight =
      (piece.cellHeight + piece.tab * 2) * JIGSAW_STAGE.trayScale;
    const currentCenterX = piece.x + displayedWidth / 2;
    const currentCenterY = piece.y + displayedHeight / 2;
    const targetCenterX =
      JIGSAW_STAGE.boardX + piece.cellX + piece.cellWidth / 2;
    const targetCenterY =
      JIGSAW_STAGE.boardY + piece.cellY + piece.cellHeight / 2;
    const snapDistance = Math.min(piece.cellWidth, piece.cellHeight) * 0.38;

    if (
      Math.hypot(
        currentCenterX - targetCenterX,
        currentCenterY - targetCenterY,
      ) <= snapDistance
    ) {
      setLayout((current) => {
        if (!current) return current;
        return {
          ...current,
          pieces: current.pieces.map((item) =>
          item.id === piece.id
            ? {
              ...item,
              x: JIGSAW_STAGE.boardX + item.cellX - item.tab,
              y: JIGSAW_STAGE.boardY + item.cellY - item.tab,
              locked: true,
            }
            : item,
          ),
        };
      });
      setSelectedPieceId(
        layout?.pieces.find((item) => item.id !== piece.id && !item.locked)?.id ??
          null,
      );
    }

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function handlePointerCancel(event: ReactPointerEvent<SVGSVGElement>) {
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  if (!isLoaded || !layout) {
    return (
      <LocalizedContent>{<div aria-live="polite" className="jigsaw-loading" role="status">
        Menyiapkan potongan puzzle...
      </div>}</LocalizedContent>
    );
  }

  const availablePieces = layout.pieces.filter((piece) => !piece.locked);

  return (
    <LocalizedContent>{<section aria-label="Puzzle ilustrasi" className="jigsaw-game">
      <div className="jigsaw-stage-wrap">
        <svg
          aria-label="Papan puzzle. Seret potongan ke kotak yang sesuai."
          className="jigsaw-stage"
          onPointerCancel={handlePointerCancel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          role="group"
          viewBox={`0 0 ${JIGSAW_STAGE.width} ${JIGSAW_STAGE.height}`}
        >
          <rect
            className="jigsaw-tray"
            height={JIGSAW_STAGE.trayHeight}
            rx="18"
            width={JIGSAW_STAGE.trayWidth}
            x={JIGSAW_STAGE.trayX}
            y={JIGSAW_STAGE.trayY}
          />
          <text className="jigsaw-tray-label" x="620" y="52">
            POTONGAN
          </text>
          <rect
            className="jigsaw-board"
            height={JIGSAW_STAGE.boardSize}
            rx="18"
            width={JIGSAW_STAGE.boardSize}
            x={JIGSAW_STAGE.boardX}
            y={JIGSAW_STAGE.boardY}
          />
          {layout.pieces.map((piece) => (
            <rect
              className="jigsaw-slot"
              height={piece.cellHeight}
              key={`slot-${piece.id}`}
              rx="8"
              width={piece.cellWidth}
              x={JIGSAW_STAGE.boardX + piece.cellX}
              y={JIGSAW_STAGE.boardY + piece.cellY}
            />
          ))}
          {layout.pieces.map((piece) => {
            const scale = piece.locked ? 1 : JIGSAW_STAGE.trayScale;
            const viewBoxX = piece.cellX - piece.tab;
            const viewBoxY = piece.cellY - piece.tab;
            const viewBoxWidth = piece.cellWidth + piece.tab * 2;
            const viewBoxHeight = piece.cellHeight + piece.tab * 2;
            const width = viewBoxWidth * scale;
            const height = viewBoxHeight * scale;
            const centerX = piece.cellX + piece.cellWidth / 2;
            const centerY = piece.cellY + piece.cellHeight / 2;
            const selected = piece.id === selectedPieceId && !piece.locked;

            return (
              <svg
                aria-label={`Potongan ${piece.row + 1}-${piece.column + 1}${
                  piece.locked ? ", terkunci" : ", pilih lalu seret"
                }`}
                className={[
                  "jigsaw-piece",
                  selected ? "jigsaw-piece-selected" : "",
                  piece.locked ? "jigsaw-piece-locked" : "",
                ].filter(Boolean).join(" ")}
                data-piece-id={piece.id}
                height={height}
                key={piece.id}
                onClick={() => selectPiece(piece.id)}
                onKeyDown={(event: ReactKeyboardEvent<SVGSVGElement>) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    selectPiece(piece.id);
                  }
                }}
                role="button"
                tabIndex={piece.locked ? -1 : 0}
                viewBox={`${viewBoxX} ${viewBoxY} ${viewBoxWidth} ${viewBoxHeight}`}
                width={width}
                x={piece.x}
                y={piece.y}
                overflow="visible"
              >
                <defs>
                  <clipPath id={`jigsaw-clip-${attemptId}-${questionId}-${piece.id}`}>
                    <path d={piece.path} />
                  </clipPath>
                </defs>
                <g
                  clipPath={`url(#jigsaw-clip-${attemptId}-${questionId}-${piece.id})`}
                  transform={`rotate(${piece.rotation} ${centerX} ${centerY})`}
                >
                  <image
                    height={JIGSAW_STAGE.boardSize}
                    href={imageUrl}
                    preserveAspectRatio="xMidYMid slice"
                    width={JIGSAW_STAGE.boardSize}
                    x="0"
                    y="0"
                  />
                  <path
                    className="jigsaw-piece-outline"
                    d={piece.path}
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              </svg>
            );
          })}
        </svg>
      </div>

      <div className="jigsaw-controls">
        {availablePieces.length > 0 && (
          <>
            <label htmlFor={`jigsaw-piece-select-${questionId}`}>
              Potongan dipilih
              <select
                id={`jigsaw-piece-select-${questionId}`}
                onChange={(event) =>
                  setSelectedPieceId(Number(event.target.value))
                }
                value={
                  selectedPieceId !== null &&
                    availablePieces.some((piece) => piece.id === selectedPieceId)
                    ? selectedPieceId
                    : availablePieces[0].id
                }
              >
                {availablePieces.map((piece) => (
                  <option key={piece.id} value={piece.id}>
                    Baris {piece.row + 1}, kolom {piece.column + 1}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="quiz-secondary-button"
              disabled={selectedPieceId === null}
              onClick={rotateSelectedPiece}
              type="button"
            >
              Putar 90° ↻
            </button>
          </>
        )}
        <p aria-live="polite" className="jigsaw-progress">
          {solved
            ? "Puzzle selesai! Soal dan pilihan jawaban sudah terbuka."
            : `${layout.pieces.filter((piece) => piece.locked).length} dari ${layout.pieces.length} potongan terpasang`}
        </p>
      </div>

      {storageWarning && (
        <p className="jigsaw-storage-warning" role="status">
          Progres puzzle tidak dapat disimpan di browser ini. Jangan muat ulang
          halaman sebelum puzzle selesai.
        </p>
      )}
    </section>}</LocalizedContent>
  );
}
