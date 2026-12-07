"use client";


import { LocalizedContent } from "@/lib/app-preferences";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { HyperRunnerScene } from "@/components/hyper-runner-scene";
import { ArcadeCharacterPreview } from "@/components/arcade-character-preview";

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

function shuffleOptions(options: RunnerOption[]) {
  const shuffled = [...options];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[randomIndex]] = [
      shuffled[randomIndex],
      shuffled[index],
    ];
  }
  return shuffled;
}

export function HyperRunnerQuiz({
  title,
  questions,
  onAnswer,
  onSubmit,
}: {
  title: string;
  questions: RunnerQuestion[];
  onAnswer: (questionId: string, optionId: string) => void;
  onSubmit: () => void;
}) {
  const [character, setCharacter] = useState<"male" | "female">("male");
  const [started, setStarted] = useState(false);
  const [fullscreenMode, setFullscreenMode] = useState(false);
  const [paused, setPaused] = useState(false);
  const [slow, setSlow] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [lane, setLane] = useState(0);
  const [progress, setProgress] = useState(0);
  const [gateOptions, setGateOptions] = useState<RunnerOption[]>([]);
  const [feedback, setFeedback] = useState<"correct" | "wrong" | null>(null);
  const [answerRecorded, setAnswerRecorded] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongCount, setWrongCount] = useState(0);
  const gateRef = useRef(false);
  const gameRootRef = useRef<HTMLElement>(null);
  const pointerStartX = useRef<number | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);

  const question = questions[questionIndex];

  useEffect(() => {
    function syncFullscreenMode() {
      const isNativeFullscreen =
        document.fullscreenElement === gameRootRef.current;
      setFullscreenMode(isNativeFullscreen);
      if (!isNativeFullscreen && started) {
        setPaused(true);
      }
    }

    document.addEventListener("fullscreenchange", syncFullscreenMode);
    return () =>
      document.removeEventListener("fullscreenchange", syncFullscreenMode);
  }, [started]);

  useEffect(() => {
    if (!fullscreenMode || document.fullscreenElement) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [fullscreenMode]);

  async function startGame() {
    const gameRoot = gameRootRef.current;
    if (gameRoot?.requestFullscreen) {
      try {
        await gameRoot.requestFullscreen();
      } catch {
        setFullscreenMode(true);
      }
    } else {
      setFullscreenMode(true);
    }

    setGateOptions(shuffleOptions(question?.options ?? []));
    setLane(Math.floor((question?.options.length ?? 2) / 2));
    setQuestionIndex(0);
    setProgress(0);
    setFeedback(null);
    setAnswerRecorded(false);
    setResolving(false);
    gateRef.current = false;
    setCorrectCount(0);
    setWrongCount(0);
    setPaused(false);
    setSlow(false);
    setStarted(true);
    playTone(420, 0.12);
  }

  async function exitFullscreen() {
    if (document.fullscreenElement === gameRootRef.current) {
      try {
        await document.exitFullscreen();
      } catch {
        setFullscreenMode(false);
        setPaused(true);
      }
      return;
    }
    setFullscreenMode(false);
    setPaused(true);
  }

  const playTone = useCallback((frequency: number, duration = 0.08) => {
    if (!soundEnabled) return;
    try {
      const AudioContextClass =
        window.AudioContext ??
        (window as typeof window & {
          webkitAudioContext?: typeof AudioContext;
        }).webkitAudioContext;
      if (!AudioContextClass) return;
      const context =
        audioContextRef.current ?? new AudioContextClass();
      audioContextRef.current = context;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.06, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        context.currentTime + duration,
      );
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + duration);
    } catch {
      // Audio is an optional enhancement; gameplay continues without it.
    }
  }, [soundEnabled]);

  const moveLane = useCallback((direction: -1 | 1) => {
    if (!started || paused || resolving || !gateOptions.length) return;
    setLane((current) =>
      Math.max(0, Math.min(gateOptions.length - 1, current + direction)),
    );
    playTone(180, 0.04);
  }, [gateOptions.length, paused, playTone, resolving, started]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") {
        event.preventDefault();
        moveLane(-1);
      }
      if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") {
        event.preventDefault();
        moveLane(1);
      }
      if (event.key === "Escape" && started) {
        setPaused((current) => !current);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [moveLane, started]);

  useEffect(() => {
    if (!started || paused || resolving || gateRef.current) return;
    const intervalId = window.setInterval(() => {
      setProgress((current) => {
        const next = current + (slow ? 0.295 : 0.59);
        if (next >= 100) {
          gateRef.current = true;
          return 100;
        }
        return next;
      });
    }, 50);
    return () => window.clearInterval(intervalId);
  }, [started, paused, resolving, slow]);

  useEffect(() => {
    if (!gateRef.current || !gateOptions.length) return;

    gateRef.current = false;
    const resolveId = window.setTimeout(() => {
      setResolving(true);
      setAnswerRecorded(false);
      const selectedOption = gateOptions[lane];
      if (selectedOption?.isCorrect === true) {
        setCorrectCount((count) => count + 1);
        setFeedback("correct");
        playTone(620, 0.18);
      } else if (selectedOption?.isCorrect === false) {
        setWrongCount((count) => count + 1);
        setFeedback("wrong");
        playTone(145, 0.22);
      } else {
        setFeedback(null);
        setAnswerRecorded(true);
        playTone(330, 0.12);
      }
      if (selectedOption && question) {
        onAnswer(question.id, selectedOption.id);
      }

      const advanceId = window.setTimeout(() => {
        setFeedback(null);
        setAnswerRecorded(false);
        setResolving(false);
        if (questionIndex >= questions.length - 1) {
          onSubmit();
        } else {
          const nextQuestionIndex = questionIndex + 1;
          const nextOptions = shuffleOptions(
            questions[nextQuestionIndex].options,
          );
          setQuestionIndex(nextQuestionIndex);
          setGateOptions(nextOptions);
          setLane(Math.floor(nextOptions.length / 2));
          setProgress(0);
          gateRef.current = false;
        }
      }, 1250);

      return () => window.clearTimeout(advanceId);
    }, 0);

    return () => window.clearTimeout(resolveId);
  }, [
    progress,
    gateOptions,
    lane,
    question,
    questionIndex,
    questions.length,
    onAnswer,
    onSubmit,
    playTone,
    questions,
  ]);

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    pointerStartX.current = event.clientX;
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    if (pointerStartX.current === null) return;
    const distance = event.clientX - pointerStartX.current;
    pointerStartX.current = null;
    if (Math.abs(distance) < 28) return;
    moveLane(distance > 0 ? 1 : -1);
  }

  if (!started) {
    return (
      <section
        aria-labelledby="hyper-character-title"
        className={`arcade-container hyper-character-picker${fullscreenMode ? " hyper-game-fullscreen" : ""}`}
        ref={gameRootRef}
      >
        <p className="classroom-panel-label">PILIH KARAKTER</p>
        <h2 id="hyper-character-title">{title}</h2>
        <p className="hyper-game-description">
          Pilih karakter, lalu gunakan panah kiri-kanan atau swipe untuk masuk ke
          gerbang jawaban.
        </p>
        <div className="arcade-char-grid">
          {(["male", "female"] as const).map((option) => (
            <button
              aria-pressed={character === option}
              className={`arcade-char-btn${character === option ? " is-selected" : ""}`}
              key={option}
              onClick={() => setCharacter(option)}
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
        <p className="hyper-start-instruction">
          Tekan mulai saat kamu sudah siap bermain.
        </p>
        <button
          className="arcade-start-btn"
          onClick={() => void startGame()}
          type="button"
        >
          Mulai game <span aria-hidden="true">→</span>
        </button>
      </section>
    );
  }

  if (!question) {
    return <LocalizedContent>{<p className="classroom-empty">Soal belum tersedia.</p>}</LocalizedContent>;
  }

  return (
    <LocalizedContent>{<section
      aria-label={`Permainan Hyper Runner - ${title}`}
      className={`hyper-game${fullscreenMode ? " hyper-game-fullscreen" : ""}`}
      ref={gameRootRef}
    >
      <div
        className="hyper-track-wrap"
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
      >
        <div className="arcade-hud">
          <div className="arcade-qbanner">{question.prompt}</div>
          <div className="arcade-hud-tools">
            <div className="arcade-hud-row">
              <span>Soal {questionIndex + 1} / {questions.length}</span>
              <span>Skor {correctCount * 100}</span>
              <span>✓{correctCount} ✗{wrongCount}</span>
            </div>
            <div className="arcade-hud-btns">
              <button
                aria-label={paused ? "Lanjutkan permainan" : "Jeda permainan"}
                onClick={() => setPaused((current) => !current)}
                type="button"
              >
                {paused ? "Lanjut" : "Pause"}
              </button>
              <button
                aria-label={slow ? "Kembali ke kecepatan normal" : "Perlambat permainan"}
                aria-pressed={slow}
                onClick={() => setSlow((current) => !current)}
                type="button"
              >
                {slow ? "Normal" : "Slow"}
              </button>
              <button
                aria-label={soundEnabled ? "Matikan suara" : "Aktifkan suara"}
                aria-pressed={soundEnabled}
                onClick={() => setSoundEnabled((current) => !current)}
                type="button"
              >
                {soundEnabled ? "Mute" : "Unmute"}
              </button>
              {fullscreenMode && (
                <button
                  aria-label="Keluar dari fullscreen"
                  onClick={() => void exitFullscreen()}
                  type="button"
                >
                  ↙
                </button>
              )}
            </div>
          </div>
        </div>

        {paused && (
          <div className="hyper-pause-overlay" role="dialog" aria-modal="true">
            <p className="classroom-panel-label">PERMAINAN DIJEDA</p>
            <h2>Istirahat sebentar</h2>
            <button
              className="hyper-start-button"
              onClick={() => setPaused(false)}
              type="button"
            >
              Lanjutkan
            </button>
          </div>
        )}

        <HyperRunnerScene
          character={character}
          feedback={feedback}
          lane={lane}
          options={gateOptions}
          paused={paused}
          progress={progress}
          slow={slow}
        />

        {feedback && (
          <div
            className={`hyper-feedback hyper-feedback-${feedback}`}
            role="status"
          >
            {feedback === "correct" ? "Jawaban benar!" : "Jawaban salah"}
          </div>
        )}
        {answerRecorded && (
          <div className="hyper-feedback hyper-feedback-recorded" role="status">
            Pilihan dipilih!
          </div>
        )}
      </div>
    </section>}</LocalizedContent>
  );
}
