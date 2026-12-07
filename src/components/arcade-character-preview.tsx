"use client";

import { LocalizedContent } from "@/lib/app-preferences";

export function ArcadeCharacterPreview({
  character,
}: {
  character: "male" | "female";
}) {
  return (
    <LocalizedContent>{<svg
      aria-hidden="true"
      className={`arcade-character-preview arcade-character-preview-${character}`}
      viewBox="0 0 160 190"
    >
      {character === "female" && (
        <path
          d="M49 73c-8-28 3-54 31-59 31-6 54 15 50 50l-5 42h-15l-1-30H53l-2 30H36z"
          fill="#38251f"
        />
      )}
      <path
        d="M46 111c8-13 20-19 34-19s27 6 34 19l11 57H35z"
        fill="#6154e8"
      />
      <path d="M61 157h17v28H58zm22 0h17l4 28H86z" fill="#29254c" />
      <ellipse cx="80" cy="61" rx="27" ry="31" fill="#ffd9b3" />
      <path
        d={
          character === "male"
            ? "M52 56c0-25 12-39 31-39 20 0 32 15 30 39-9-4-15-10-19-18-10 10-25 16-42 17z"
            : "M52 54c2-24 13-38 30-38 20 0 31 16 28 39-10-4-15-10-18-18-10 10-24 15-40 17z"
        }
        fill={character === "male" ? "#493024" : "#38251f"}
      />
      <circle cx="70" cy="63" r="2.4" fill="#29221f" />
      <circle cx="90" cy="63" r="2.4" fill="#29221f" />
      <path
        d="M73 77q7 6 14 0"
        fill="none"
        stroke="#8c5142"
        strokeWidth="2.5"
      />
    </svg>}</LocalizedContent>
  );
}
