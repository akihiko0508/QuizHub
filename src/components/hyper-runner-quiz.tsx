"use client";

import { useMemo, useState } from "react";
import { LocalizedContent } from "@/lib/app-preferences";
import { ArcadeCharacterPreview } from "@/components/arcade-character-preview";
import {
  ArcadeRunnerGameplay,
  type ArcadeRunnerOption,
  type ArcadeRunnerQuestion,
} from "@/components/arcade-runner-gameplay";

type RunnerOption = {
  id: string;
  text: string;
  isCorrect: boolean | null;
};

type RunnerQuestion = {
  id: string;
  prompt: string;
  options: RunnerOption[];
};

export function HyperRunnerQuiz({
  title,
  questions,
  onAnswer,
  onSubmit,
}: {
  title: string;
  questions: RunnerQuestion[];
  onAnswer: (questionId: string, optionId: string) => Promise<boolean>;
  onSubmit: () => void;
}) {
  const [character, setCharacter] = useState<"male" | "female">("male");
  const [stage, setStage] = useState<"character" | "intro" | "playing">(
    "character",
  );
  const [questionIndex, setQuestionIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongCount, setWrongCount] = useState(0);
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [slow, setSlow] = useState(false);

  const runnerQuestions = useMemo<ArcadeRunnerQuestion[]>(
    () =>
      questions.map((question) => ({
        ...question,
        options: question.options.map((option) => ({
          id: option.id,
          text: option.text,
          correct: option.isCorrect,
        })),
      })),
    [questions],
  );

  function startGame() {
    setQuestionIndex(0);
    setScore(0);
    setCorrectCount(0);
    setWrongCount(0);
    setPaused(false);
    setSlow(false);
    setStage("playing");
  }

  async function handleAnswer(
    question: ArcadeRunnerQuestion,
    option: ArcadeRunnerOption,
  ): Promise<boolean> {
    const savedAnswerCorrect = await onAnswer(question.id, option.id);
    const answerCorrect = option.correct ?? savedAnswerCorrect;
    if (answerCorrect) {
      setCorrectCount((count) => count + 1);
      setScore((currentScore) => currentScore + 100);
    } else {
      setWrongCount((count) => count + 1);
    }
    return answerCorrect;
  }

  if (questions.length === 0 || questions.some((question) => question.options.length !== 2)) {
    return (
      <LocalizedContent>
        <p className="classroom-empty">
          Soal Arcade Quiz harus memiliki tepat dua pilihan jawaban.
        </p>
      </LocalizedContent>
    );
  }

  if (stage === "character") {
    return (
      <LocalizedContent>
        <div
          aria-label={`Pilih karakter untuk ${title}`}
          className="arcade-container"
          role="group"
        >
          <h2>Pilih Karakter</h2>
          <div className="arcade-char-grid">
            {(["male", "female"] as const).map((option) => (
              <button
                className="arcade-char-btn"
                key={option}
                onClick={() => {
                  setCharacter(option);
                  setStage("intro");
                }}
                type="button"
              >
                <ArcadeCharacterPreview character={option} />
                <span>{option === "male" ? "Laki-laki" : "Perempuan"}</span>
                <span className="arcade-character-description">
                  {option === "male" ? "Rambut pendek" : "Rambut panjang"}
                </span>
              </button>
            ))}
          </div>
        </div>
      </LocalizedContent>
    );
  }

  if (stage === "intro") {
    return (
      <LocalizedContent>
        <div
          aria-label={`Cara bermain ${title}`}
          className="arcade-container"
          role="group"
        >
          <h2>Cara Bermain</h2>
          <p>
            Gunakan ← / A untuk kiri, → / D untuk kanan (swipe di HP). Tekan
            atau sentuh untuk mulai.
          </p>
          <button
            className="arcade-start-btn"
            onClick={startGame}
            type="button"
          >
            Mulai Berlari
          </button>
        </div>
      </LocalizedContent>
    );
  }

  return (
    <LocalizedContent>
      <ArcadeRunnerGameplay
        character={character}
        correct={correctCount}
        muted={muted}
        onAnswer={handleAnswer}
        onComplete={onSubmit}
        onQuestionIndexChange={setQuestionIndex}
        onToggleMute={() => setMuted((current) => !current)}
        onTogglePause={() => setPaused((current) => !current)}
        onToggleSlow={() => setSlow((current) => !current)}
        paused={paused}
        questionIndex={questionIndex}
        questions={runnerQuestions}
        score={score}
        slow={slow}
        wrong={wrongCount}
      />
    </LocalizedContent>
  );
}
