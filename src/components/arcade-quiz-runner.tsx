"use client";


import { LocalizedContent } from "@/lib/app-preferences";
import { useCallback, useEffect, useRef, useState, useMemo } from "react";
import type { FormEvent } from "react";
import * as THREE from "three";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  fileToBase64,
  getFunctionErrorMessage,
  getSourceFileValidationError,
  isGeneratedQuestionList,
  SOURCE_FILE_ACCEPT,
} from "@/lib/quiz-source-generator";
import { ArcadeQuizResult } from "@/components/arcade-quiz-result";
import {
  isArcadeAttemptResult,
  type ArcadeAttemptResult,
} from "@/lib/arcade-quiz-result";
import { useRegisterHistoryBack } from "@/components/history-navigation-provider";

type QuizSummary = { id: string; title: string; question_count: number };
type Question = { id: string; prompt: string; options: { id: string; text: string; correct: boolean }[] };
type QuestionDraft = {
  id: string;
  prompt: string;
  leftText: string;
  rightText: string;
  correctChoice: "left" | "right";
};
type GenerationFeedback = { kind: "success" | "error"; text: string };

type Phase =
  | "select"
  | "create"
  | "character"
  | "intro"
  | "playing"
  | "saving"
  | "result";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isArcadeQuestionList(value: unknown): value is Question[] {
  return (
    Array.isArray(value) &&
    value.every(
      (question) =>
        isRecord(question) &&
        typeof question.id === "string" &&
        typeof question.prompt === "string" &&
        Array.isArray(question.options) &&
        question.options.length === 2 &&
        question.options.every(
          (option) =>
            isRecord(option) &&
            typeof option.id === "string" &&
            typeof option.text === "string" &&
            typeof option.correct === "boolean",
        ) &&
        question.options.filter(
          (option) => isRecord(option) && option.correct === true,
        ).length === 1,
    )
  );
}

function createQuestionDraft(): QuestionDraft {
  return {
    id: crypto.randomUUID(),
    prompt: "",
    leftText: "",
    rightText: "",
    correctChoice: "left",
  };
}

function hasQuestionDraftContent(question: QuestionDraft) {
  return Boolean(
    question.prompt.trim() ||
      question.leftText.trim() ||
      question.rightText.trim(),
  );
}

function ArcadeCharacterPreview({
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
      <path d="M73 77q7 6 14 0" fill="none" stroke="#8c5142" strokeWidth="2.5" />
    </svg>}</LocalizedContent>
  );
}

function disposeSceneObject(object: THREE.Object3D) {
  object.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
      const materials = Array.isArray(child.material)
        ? child.material
        : [child.material];
      materials.forEach((material) => {
        material.dispose();
        if ("map" in material && material.map) material.map.dispose();
      });
    } else if (child instanceof THREE.Sprite) {
      child.material.map?.dispose();
      child.material.dispose();
    }
  });
}

export function ArcadeQuizRunner() {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const mountRef = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<Phase>("select");
  const [quizzes, setQuizzes] = useState<QuizSummary[]>([]);
  const [loadingQuizzes, setLoadingQuizzes] = useState(true);
  const [quizListError, setQuizListError] = useState<string | null>(null);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const [selectingQuizId, setSelectingQuizId] = useState<string | null>(null);
  const [quizTitle, setQuizTitle] = useState("");
  const [questionDrafts, setQuestionDrafts] = useState<QuestionDraft[]>([{
    id: "question-1",
    prompt: "",
    leftText: "",
    rightText: "",
    correctChoice: "left",
  }]);
  const [savingQuiz, setSavingQuiz] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceQuestionCount, setSourceQuestionCount] = useState("10");
  const [generationFeedback, setGenerationFeedback] =
    useState<GenerationFeedback | null>(null);
  const [generatingQuestions, setGeneratingQuestions] = useState(false);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [selectedQuizId, setSelectedQuizId] = useState<string | null>(null);
  const [selectedQuizTitle, setSelectedQuizTitle] = useState("");
  const [character, setCharacter] = useState<"male" | "female">("male");
  const [score, setScore] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [wrong, setWrong] = useState(0);
  const [selectedOptionIds, setSelectedOptionIds] = useState<
    Record<string, string>
  >({});
  const [savedAttempt, setSavedAttempt] =
    useState<ArcadeAttemptResult | null>(null);
  const [attemptSaveError, setAttemptSaveError] = useState<string | null>(null);
  const [savingAttempt, setSavingAttempt] = useState(false);
  const [useAiAnalysis, setUseAiAnalysis] = useState(true);
  const [qIndex, setQIndex] = useState(0);
  const [muted, setMuted] = useState(false);
  const [slow, setSlow] = useState(false);
  const [paused, setPaused] = useState(false);
  const [answerFeedback, setAnswerFeedback] = useState<"correct" | "wrong" | null>(null);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const playerRef = useRef<THREE.Group | null>(null);
  const laneRef = useRef(0);
  const targetLaneRef = useRef(0);
  const gatesRef = useRef<THREE.Group[]>([]);
  const particleBurstsRef = useRef<THREE.Group[]>([]);
  const rafRef = useRef<number>(0);
  const clockRef = useRef(new THREE.Clock());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceFileInput = useRef<HTMLInputElement>(null);
  const attemptAnswersRef = useRef<Record<string, string>>({});
  const attemptIdRef = useRef<string | null>(null);
  const selectedQuizIdRef = useRef<string | null>(null);
  const saveRequestInFlight = useRef(false);
  const stateRef = useRef({ phase: "playing", qIndex: 0, score: 0, correct: 0, wrong: 0, slow: false, paused: false, muted: false });

  useEffect(() => {
    stateRef.current.phase = phase;
    stateRef.current.qIndex = qIndex;
    stateRef.current.score = score;
    stateRef.current.correct = correct;
    stateRef.current.wrong = wrong;
    stateRef.current.slow = slow;
    stateRef.current.paused = paused;
    stateRef.current.muted = muted;
  }, [phase, qIndex, score, correct, wrong, slow, paused, muted]);

  const submitArcadeAttempt = useCallback(async () => {
    if (saveRequestInFlight.current) return;
    saveRequestInFlight.current = true;
    setSavingAttempt(true);
    setAttemptSaveError(null);
    setPhase("saving");

    try {
      const attemptId = attemptIdRef.current;
      const quizId = selectedQuizIdRef.current;
      if (!attemptId || !quizId) {
        throw new Error("ID pengerjaan atau quiz tidak ditemukan.");
      }

      const answers = Object.entries(attemptAnswersRef.current).map(
        ([questionId, optionId]) => ({ questionId, optionId }),
      );
      const { data, error } = await supabase.rpc(
        "submit_arcade_quiz_attempt",
        {
          p_attempt_id: attemptId,
          p_quiz_id: quizId,
          p_character: character,
          p_answers: answers,
        },
      );
      if (error) throw error;
      if (
        !isArcadeAttemptResult(data) ||
        data.attemptId !== attemptId ||
        data.quizId !== quizId
      ) {
        throw new Error("Respons hasil Arcade tidak sesuai format.");
      }

      setSavedAttempt(data);
      setScore(data.score * 100);
      setCorrect(data.score);
      setWrong(data.totalQuestions - data.score);
      setPhase("result");
    } catch (error) {
      setAttemptSaveError(
        error instanceof Error
          ? `Hasil Arcade gagal disimpan: ${error.message}`
          : "Hasil Arcade gagal disimpan. Coba lagi.",
      );
      setPhase("result");
    } finally {
      saveRequestInFlight.current = false;
      setSavingAttempt(false);
    }
  }, [character, supabase]);

  const handlePhaseBack = useCallback(() => {
    if (phase === "character") {
      setPhase("select");
      return true;
    }
    if (phase === "intro") {
      setPhase("character");
      return true;
    }
    if (phase === "create") {
      if (
        (quizTitle.trim() ||
          questionDrafts.some(hasQuestionDraftContent) ||
          sourceFile) &&
        !window.confirm("Keluar dari editor? Draf quiz belum disimpan.")
      ) {
        return true;
      }
      setPhase("select");
      return true;
    }
    if (phase === "playing") {
      if (
        !window.confirm(
          "Keluar dari permainan? Hasil yang belum selesai tidak akan disimpan.",
        )
      ) {
        return true;
      }
      setPhase("intro");
      return true;
    }
    if (phase === "saving") {
      return !window.confirm(
        "Hasil sedang disimpan. Tetap tinggalkan halaman ini?",
      );
    }
    if (phase === "result") {
      setPhase("select");
      return true;
    }
    return false;
  }, [phase, questionDrafts, quizTitle, sourceFile]);

  useRegisterHistoryBack(handlePhaseBack, phase !== "select");

  const beep = useCallback((freq: number, dur: number, type: OscillatorType = "square") => {
    if (muted) return;
    if (!audioCtxRef.current) audioCtxRef.current = new AudioContext();
    const ctx = audioCtxRef.current;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.value = 0.15;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    osc.stop(ctx.currentTime + dur);
  }, [muted]);

  const makeTextSprite = useCallback((text: string): THREE.Sprite => {
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 1024;
    const ctx = canvas.getContext("2d")!;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#171717";
    ctx.fillStyle = "#fffefa";

    const wrapText = (fontSize: number) => {
      ctx.font = `bold ${fontSize}px Arial, sans-serif`;
      const words: string[] = [];
      for (const word of text.trim().split(/\s+/)) {
        if (ctx.measureText(word).width <= 1080) {
          words.push(word);
          continue;
        }

        let chunk = "";
        for (const character of word) {
          if (ctx.measureText(chunk + character).width > 1080 && chunk) {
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
        if (ctx.measureText(candidate).width > 1080 && line) {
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
    ctx.lineWidth = Math.max(2, fontSize * 0.14);
    lines.forEach((textLine, index) => {
      const y = firstLineY + index * lineHeight;
      ctx.strokeText(textLine, canvas.width / 2, y, 1120);
      ctx.fillText(textLine, canvas.width / 2, y, 1120);
    });

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
    const sprite = new THREE.Sprite(mat);
    return sprite;
  }, []);

  const spawnGate = useCallback((scene: THREE.Scene, q: Question, questionIndex: number) => {
    if (!q) return;
    const opts = [...q.options];
    const correctLeft = Math.random() < 0.5;
    const correctText = opts.find((o) => o.correct)?.text ?? opts[0].text;
    const wrongText = opts.find((o) => !o.correct)?.text ?? opts[1].text;
    const leftText = correctLeft ? correctText : wrongText;
    const rightText = correctLeft ? wrongText : correctText;

    const group = new THREE.Group();
    group.userData = { correctLeft, hit: false, questionIndex };
    group.position.z = -68;

    const makeBlock = (x: number, text: string) => {
      const geo = new THREE.BoxGeometry(4.9, 6.2, 1.1);
      const mat = new THREE.MeshStandardMaterial({ color: 0x6154e8 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, 3.1, 0);
      group.add(mesh);
      const sprite = makeTextSprite(text);
      sprite.position.set(x, 3.1, 0.62);
      sprite.scale.set(4.8, 5.8, 1);
      group.add(sprite);
    };
    makeBlock(-2.4, leftText);
    makeBlock(2.4, rightText);
    scene.add(group);
    gatesRef.current.push(group);
  }, [makeTextSprite]);

  // load quizzes
  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const { data, error } = await supabase.rpc("list_my_arcade_quizzes");
        if (error) throw error;
        if (
          !Array.isArray(data) ||
          !data.every(
            (quiz) =>
              isRecord(quiz) &&
              typeof quiz.id === "string" &&
              typeof quiz.title === "string" &&
              typeof quiz.question_count === "number",
          )
        ) {
          throw new Error("Respons daftar quiz tidak sesuai format.");
        }
        if (active) setQuizzes(data as QuizSummary[]);
      } catch (error) {
        if (active) {
          setQuizListError(
            error instanceof Error
              ? `Daftar quiz gagal dimuat: ${error.message}`
              : "Daftar quiz gagal dimuat. Coba muat ulang halaman.",
          );
        }
      } finally {
        if (active) setLoadingQuizzes(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [supabase]);

  // init three.js
  useEffect(() => {
    if (phase !== "playing" && phase !== "intro") return;
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x87ceeb);
    scene.fog = new THREE.Fog(0x87ceeb, 20, 80);
    const camera = new THREE.PerspectiveCamera(60, mount.clientWidth / mount.clientHeight, 0.1, 200);
    camera.position.set(0, 3, 6);
    camera.lookAt(0, 1, -10);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mount.appendChild(renderer.domElement);

    const amb = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(amb);
    const dir = new THREE.DirectionalLight(0xffffff, 0.8);
    dir.position.set(5, 10, 5);
    scene.add(dir);

    const groundGeo = new THREE.PlaneGeometry(10, 200);
    const groundMat = new THREE.MeshStandardMaterial({ color: 0x444444 });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, -90);
    scene.add(ground);

    const divGeo = new THREE.PlaneGeometry(0.16, 200);
    const divMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const divider = new THREE.Mesh(divGeo, divMat);
    divider.rotation.x = -Math.PI / 2;
    divider.position.set(0, 0.01, -90);
    scene.add(divider);

    const roadMarkers: THREE.Mesh[] = [];
    const markerMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (let index = 0; index < 28; index += 1) {
      const marker = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.025, 2.4),
        markerMaterial,
      );
      marker.position.set(0, 0.025, -4 - index * 4.5);
      scene.add(marker);
      roadMarkers.push(marker);
    }

    for (let i = 0; i < 40; i++) {
      const h = 3 + Math.random() * 6;
      const geo = new THREE.BoxGeometry(2, h, 2);
      const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(Math.random() * 0.1 + 0.6, 0.3, 0.5) });
      const m = new THREE.Mesh(geo, mat);
      const side = i % 2 === 0 ? -7 : 7;
      m.position.set(side + (Math.random() - 0.5), h / 2, -i * 5);
      scene.add(m);
    }

    const player = new THREE.Group();
    const bodyMaterial = new THREE.MeshStandardMaterial({ color: 0x6154e8 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.2, 0.4), bodyMaterial);
    body.position.y = 0.6;
    player.add(body);
    const headGroup = new THREE.Group();
    headGroup.position.y = 1.5;
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xffd9b3 }),
    );
    headGroup.add(head);
    const hairMaterial = new THREE.MeshStandardMaterial({
      color: character === "male" ? 0x493024 : 0x38251f,
    });
    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6),
      hairMaterial,
    );
    hairCap.position.y = 0.025;
    headGroup.add(hairCap);
    if (character === "male") {
      const fringe = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.09, 0.1),
        hairMaterial,
      );
      fringe.position.set(0, 0.11, 0.27);
      headGroup.add(fringe);
    } else {
      [-1, 1].forEach((side) => {
        const lock = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 0.56, 0.18),
          hairMaterial,
        );
        lock.position.set(side * 0.24, -0.19, -0.035);
        headGroup.add(lock);
      });
    }
    player.add(headGroup);

    const createArm = (side: -1 | 1) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.34, 1.12, 0);
      const arm = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.62, 0.24),
        bodyMaterial,
      );
      arm.position.y = -0.29;
      pivot.add(arm);
      player.add(pivot);
      return pivot;
    };
    const leftArmPivot = createArm(-1);
    const rightArmPivot = createArm(1);
    player.userData = { headGroup, leftArmPivot, rightArmPivot };
    player.position.set(0, 0, 0);
    scene.add(player);

    sceneRef.current = scene;
    rendererRef.current = renderer;
    cameraRef.current = camera;
    playerRef.current = player;

    gatesRef.current = [];
    particleBurstsRef.current = [];
    spawnGate(
      scene,
      questions[stateRef.current.qIndex],
      stateRef.current.qIndex,
    );

    const handleResize = () => {
      if (!mount) return;
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    };
    window.addEventListener("resize", handleResize);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") { targetLaneRef.current = -2.4; e.preventDefault(); }
      if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") { targetLaneRef.current = 2.4; e.preventDefault(); }
      if (e.key === "Escape") setPaused((p) => !p);
    };
    window.addEventListener("keydown", onKey);

    let touchStartX = 0;
    const onTouchStart = (e: TouchEvent) => { touchStartX = e.touches[0].clientX; };
    const onTouchEnd = (e: TouchEvent) => {
      const dx = e.changedTouches[0].clientX - touchStartX;
      if (Math.abs(dx) > 30) {
        targetLaneRef.current = dx < 0 ? -0.5 : 0.5;
      }
    };
    mount.addEventListener("touchstart", onTouchStart);
    mount.addEventListener("touchend", onTouchEnd);

    clockRef.current.start();

    const loop = () => {
      rafRef.current = requestAnimationFrame(loop);
      const st = stateRef.current;
      if (st.paused || st.phase !== "playing") { renderer.render(scene, camera); return; }
      const dt = Math.min(clockRef.current.getDelta(), 0.05);
      const speed = st.slow ? 4 : 8;
      const elapsed = clockRef.current.elapsedTime;

      const gates = gatesRef.current;
      gates.forEach((g) => { g.position.z += speed * dt; });
      roadMarkers.forEach((marker) => {
        marker.position.z += speed * dt;
        if (marker.position.z > 3) marker.position.z -= 126;
      });

      particleBurstsRef.current = particleBurstsRef.current.filter((burst) => {
        if (elapsed >= burst.userData.expiresAt) {
          scene.remove(burst);
          disposeSceneObject(burst);
          return false;
        }
        burst.children.forEach((particle) => {
          const velocity = particle.userData.velocity as THREE.Vector3;
          particle.position.addScaledVector(velocity, dt);
          velocity.y -= 4.5 * dt;
          particle.rotation.x += dt * 5;
          particle.rotation.y += dt * 7;
        });
        return true;
      });

      laneRef.current += (targetLaneRef.current - laneRef.current) * 0.15;
      if (player) player.position.x = laneRef.current;
      const baseTilt = -laneRef.current * 0.12;
      const leftArmPivot = player.userData.leftArmPivot as THREE.Group;
      const rightArmPivot = player.userData.rightArmPivot as THREE.Group;
      const headGroup = player.userData.headGroup as THREE.Group;
      const reactionTime =
        elapsed - (player.userData.reactionStartedAt ?? elapsed);
      if (elapsed < (player.userData.reactionUntil ?? 0)) {
        if (player.userData.reaction === "correct") {
          player.rotation.z = baseTilt + Math.sin(reactionTime * 18) * 0.08;
          player.rotation.x = -0.12;
          player.position.y = Math.abs(Math.sin(reactionTime * 16)) * 0.58;
          leftArmPivot.rotation.z = -1.55;
          rightArmPivot.rotation.z = 1.55;
          headGroup.rotation.x = -0.08;
        } else {
          player.rotation.z = baseTilt + 0.38 + Math.sin(reactionTime * 18) * 0.08;
          player.rotation.x = 0.28;
          player.position.y = -0.04 + Math.abs(Math.sin(reactionTime * 12)) * 0.04;
          leftArmPivot.rotation.z = 0.7;
          rightArmPivot.rotation.z = -0.7;
          headGroup.rotation.x = 0.3;
        }
      } else {
        player.rotation.z = baseTilt;
        player.rotation.x = 0;
        player.position.y = Math.abs(Math.sin(elapsed * 10)) * 0.1;
        leftArmPivot.rotation.z = Math.sin(elapsed * 10) * 0.08;
        rightArmPivot.rotation.z = -Math.sin(elapsed * 10) * 0.08;
        headGroup.rotation.x = 0;
      }

      gates.forEach((g) => {
        if (g.position.z > -1 && g.position.z < 1 && !g.userData.hit) {
          g.userData.hit = true;
          const chosenLeft = player.position.x < 0;
          const correctLeft = g.userData.correctLeft as boolean;
          const hitCorrect = chosenLeft === correctLeft;
          const answeredQuestion =
            questions[g.userData.questionIndex as number];
          const selectedOption = answeredQuestion?.options.find(
            (option) => option.correct === hitCorrect,
          );
          if (answeredQuestion && selectedOption) {
            attemptAnswersRef.current[answeredQuestion.id] =
              selectedOption.id;
            setSelectedOptionIds((current) => ({
              ...current,
              [answeredQuestion.id]: selectedOption.id,
            }));
          }
          const feedback = hitCorrect ? "correct" : "wrong";
          player.userData.reaction = feedback;
          player.userData.reactionStartedAt = elapsed;
          player.userData.reactionUntil = elapsed + 0.65;
          setAnswerFeedback(feedback);
          window.setTimeout(() => setAnswerFeedback(null), 650);
          const burst = new THREE.Group();
          burst.position.set(player.position.x, 1.4, player.position.z);
          burst.userData.expiresAt = elapsed + 0.65;
          for (let index = 0; index < 14; index += 1) {
            const particle = new THREE.Mesh(
              new THREE.BoxGeometry(0.12, 0.12, 0.12),
              new THREE.MeshBasicMaterial({
                color: hitCorrect ? 0x86efac : 0xfca5a5,
              }),
            );
            particle.userData.velocity = new THREE.Vector3(
              (Math.random() - 0.5) * 5,
              Math.random() * 5 + 1,
              (Math.random() - 0.5) * 2,
            );
            burst.add(particle);
          }
          scene.add(burst);
          particleBurstsRef.current.push(burst);

          g.children.forEach((child) => {
            if (!(child instanceof THREE.Mesh)) return;
            const isCorrectGate = (child.position.x < 0) === correctLeft;
            (child.material as THREE.MeshStandardMaterial).color.set(
              hitCorrect || isCorrectGate ? 0x22c55e : 0xef4444,
            );
          });

          if (hitCorrect) {
            beep(880, 0.15, "triangle");
            const txt = makeTextSprite("+100 BENAR!");
            txt.position.set(player.position.x, 2, 0);
            scene.add(txt);
            window.setTimeout(() => {
              scene.remove(txt);
              disposeSceneObject(txt);
            }, 1000);
            setScore((s) => s + 100);
            setCorrect((c) => c + 1);
          } else {
            beep(220, 0.2, "sawtooth");
            const txt = makeTextSprite("SALAH!");
            txt.position.set(player.position.x, 2, 0);
            scene.add(txt);
            window.setTimeout(() => {
              scene.remove(txt);
              disposeSceneObject(txt);
            }, 1000);
            setWrong((w) => w + 1);
          }
          const next = (g.userData.questionIndex as number) + 1;
          if (next >= questions.length) {
            window.setTimeout(() => void submitArcadeAttempt(), 700);
          } else {
            setQIndex(next);
            spawnGate(scene, questions[next], next);
          }
          window.setTimeout(() => {
            scene.remove(g);
            gatesRef.current = gatesRef.current.filter((gate) => gate !== g);
            disposeSceneObject(g);
          }, 650);
        }
      });

      renderer.render(scene, camera);
    };
    loop();

    return () => {
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("keydown", onKey);
      mount.removeEventListener("touchstart", onTouchStart);
      mount.removeEventListener("touchend", onTouchEnd);
      disposeSceneObject(scene);
      renderer.dispose();
      if (mount.contains(renderer.domElement)) mount.removeChild(renderer.domElement);
    };
  }, [
    phase,
    questions,
    beep,
    spawnGate,
    makeTextSprite,
    character,
    submitArcadeAttempt,
  ]);

  async function loadQuizQuestions(quizId: string): Promise<number> {
    const { data, error } = await supabase.rpc("get_arcade_quiz_questions", {
      p_quiz_id: quizId,
    });
    if (error) throw error;
    if (!isArcadeQuestionList(data)) {
      throw new Error("Data soal Arcade tidak sesuai format.");
    }
    setQuestions(data);
    return data.length;
  }

  function handleSourceFileChange(file: File | null) {
    setGenerationFeedback(null);
    if (!file) {
      setSourceFile(null);
      return;
    }

    const validationError = getSourceFileValidationError(file);
    if (validationError) {
      setSourceFile(null);
      if (sourceFileInput.current) {
        sourceFileInput.current.value = "";
      }
      setGenerationFeedback({ kind: "error", text: validationError });
      return;
    }
    setSourceFile(file);
  }

  async function handleGenerateArcadeQuestions() {
    if (!sourceFile) {
      setGenerationFeedback({
        kind: "error",
        text: "Pilih file materi terlebih dahulu.",
      });
      return;
    }

    const count = Number(sourceQuestionCount);
    const existingQuestions = questionDrafts.filter(hasQuestionDraftContent);
    const remainingQuestionCount = 50 - existingQuestions.length;
    if (
      !Number.isInteger(count) ||
      count < 1 ||
      count > remainingQuestionCount
    ) {
      setGenerationFeedback({
        kind: "error",
        text: `Jumlah soal harus antara 1 sampai ${remainingQuestionCount}.`,
      });
      return;
    }

    setGeneratingQuestions(true);
    setGenerationFeedback(null);
    try {
      const fileBase64 = await fileToBase64(sourceFile);
      const { data, error } = await supabase.functions.invoke(
        "generate-manual-quiz-questions",
        {
          body: {
            fileName: sourceFile.name,
            mimeType: sourceFile.type,
            fileBase64,
            questionCount: count,
            quizMode: "arcade",
          },
        },
      );

      if (error) {
        throw new Error(await getFunctionErrorMessage(error));
      }
      if (
        !isRecord(data) ||
        !isGeneratedQuestionList(data.questions) ||
        data.questions.length !== count
      ) {
        throw new Error("Respons soal dari AI tidak sesuai format.");
      }
      if (data.questions.some((question) => question.prompt.length > 140)) {
        throw new Error(
          "Ada pertanyaan hasil AI yang terlalu panjang untuk Arcade. Coba gunakan materi yang lebih ringkas.",
        );
      }

      const generatedDrafts = data.questions.map((question) => {
        const correctOption = question.options.find(
          (option) => option.isCorrect,
        );
        if (!correctOption || correctOption.text.length > 60) {
          throw new Error(
            "Jawaban benar hasil AI terlalu panjang untuk gate Arcade. Coba generate lagi dengan materi yang lebih ringkas.",
          );
        }
        const incorrectOptions = question.options.filter(
          (option) =>
            !option.isCorrect &&
            option.text.length <= 60 &&
            option.text.trim() !== correctOption?.text.trim(),
        );
        if (incorrectOptions.length === 0) {
          throw new Error(
            "AI belum menghasilkan pilihan pengecoh pendek yang berbeda. Coba generate lagi.",
          );
        }

        const incorrectOption =
          incorrectOptions[Math.floor(Math.random() * incorrectOptions.length)];
        const correctChoice = Math.random() < 0.5 ? "left" : "right";
        return {
          id: crypto.randomUUID(),
          prompt: question.prompt,
          leftText:
            correctChoice === "left"
              ? correctOption.text
              : incorrectOption.text,
          rightText:
            correctChoice === "right"
              ? correctOption.text
              : incorrectOption.text,
          correctChoice,
        } satisfies QuestionDraft;
      });

      setQuestionDrafts((current) => [
        ...current.filter(hasQuestionDraftContent),
        ...generatedDrafts,
      ]);
      setGenerationFeedback({
        kind: "success",
        text: `${count} soal AI ditambahkan. Periksa dan edit soal sebelum menyimpan quiz Arcade.`,
      });
    } catch (error) {
      setGenerationFeedback({
        kind: "error",
        text: await getFunctionErrorMessage(error),
      });
    } finally {
      setGeneratingQuestions(false);
    }
  }

  async function handleSelectQuiz(quizId: string) {
    setSelectingQuizId(quizId);
    setSelectionError(null);
    try {
      const questionCount = await loadQuizQuestions(quizId);
      if (questionCount === 0) {
        setSelectionError(
          "Quiz ini belum memiliki soal dengan tepat dua pilihan jawaban. Sesuaikan pilihan di editor quiz, lalu coba lagi.",
        );
        return;
      }
      setSelectedQuizId(quizId);
      selectedQuizIdRef.current = quizId;
      setSelectedQuizTitle(
        quizzes.find((quiz) => quiz.id === quizId)?.title ?? "",
      );
      setPhase("character");
    } catch (error) {
      setSelectionError(
        error instanceof Error
          ? `Soal quiz gagal dimuat: ${error.message}`
          : "Soal quiz gagal dimuat. Coba lagi.",
      );
    } finally {
      setSelectingQuizId(null);
    }
  }

  async function handleSaveArcadeQuiz(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaveError(null);
    setGenerationFeedback(null);
    const normalizedTitle = quizTitle.trim();
    const normalizedQuestions = questionDrafts.map((question) => ({
      id: question.id,
      prompt: question.prompt.trim(),
      options: [
        {
          id: `${question.id}-left`,
          text: question.leftText.trim(),
          correct: question.correctChoice === "left",
        },
        {
          id: `${question.id}-right`,
          text: question.rightText.trim(),
          correct: question.correctChoice === "right",
        },
      ],
    }));

    if (
      !normalizedTitle ||
      normalizedQuestions.some(
        (question) =>
          !question.prompt ||
          question.options.some((option) => !option.text),
      )
    ) {
      setSaveError("Isi judul quiz, soal, dan kedua pilihan jawaban.");
      return;
    }

    setSavingQuiz(true);
    try {
      const { data, error } = await supabase.rpc("create_arcade_quiz", {
        p_title: normalizedTitle,
        p_questions: normalizedQuestions,
      });
      if (error) throw error;
      if (typeof data !== "string") {
        throw new Error("Quiz tersimpan tetapi ID respons tidak valid.");
      }

      setQuizzes((current) => [
        {
          id: data,
          title: normalizedTitle,
          question_count: normalizedQuestions.length,
        },
        ...current,
      ]);
      setQuizTitle("");
      setQuestionDrafts([createQuestionDraft()]);
      setPhase("select");
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? `Quiz Arcade gagal disimpan: ${error.message}`
          : "Quiz Arcade gagal disimpan. Coba lagi.",
      );
    } finally {
      setSavingQuiz(false);
    }
  }

  if (phase === "create") {
    const existingQuestionCount = questionDrafts.filter(
      hasQuestionDraftContent,
    ).length;
    const remainingQuestionCount = 50 - existingQuestionCount;
    return (
      <LocalizedContent>{<form className="arcade-container arcade-creator" onSubmit={(event) => void handleSaveArcadeQuiz(event)}>
        <div className="arcade-section-heading">
          <div>
            <p className="classroom-panel-label">BANK SOAL ARCADE</p>
            <h2>Buat quiz baru</h2>
          </div>
          <p>
            Bank ini khusus Arcade dan terpisah dari quiz pilihan ganda,
            Hyper Runner, Puzzle, maupun Classroom. Setiap soal memiliki dua
            pilihan.
          </p>
        </div>
        <p className="arcade-writing-note">
          Arcade melatih kecepatan berpikir. Buat pertanyaan langsung dan
          pilihan jawaban singkat: maksimal 140 karakter untuk soal dan 60
          karakter untuk tiap pilihan.
        </p>

        <section
          aria-labelledby="arcade-ai-generator-title"
          className="quiz-ai-generator"
        >
          <div className="quiz-ai-generator-heading">
            <p className="classroom-panel-label">BUAT DARI MATERI ARCADE</p>
            <h3 id="arcade-ai-generator-title">Generate soal dengan AI</h3>
            <p>
              Unggah materi untuk membuat draf soal Arcade dengan tepat dua
              pilihan. Materi diproses oleh Google Gemini dan tidak disimpan
              di QuizHub.
            </p>
          </div>
          <div className="quiz-ai-controls">
            <label className="quiz-ai-file-field" htmlFor="arcade-ai-source-file">
              File materi{" "}
              <span>PDF, DOCX, PPTX, TXT, atau Markdown · maks. 4 MB</span>
              <input
                accept={SOURCE_FILE_ACCEPT}
                disabled={generatingQuestions || savingQuiz}
                id="arcade-ai-source-file"
                onChange={(event) =>
                  handleSourceFileChange(event.currentTarget.files?.[0] ?? null)
                }
                ref={sourceFileInput}
                type="file"
              />
            </label>
            <label
              className="quiz-ai-count-field"
              htmlFor="arcade-ai-question-count"
            >
              Jumlah soal
              <input
                disabled={
                  generatingQuestions ||
                  savingQuiz ||
                  remainingQuestionCount === 0
                }
                id="arcade-ai-question-count"
                max={Math.max(1, remainingQuestionCount)}
                min={1}
                onChange={(event) =>
                  setSourceQuestionCount(event.target.value)
                }
                type="number"
                value={sourceQuestionCount}
              />
            </label>
            <button
              className="arcade-start-btn quiz-ai-generate-button"
              disabled={
                !sourceFile ||
                generatingQuestions ||
                savingQuiz ||
                remainingQuestionCount === 0
              }
              onClick={() => void handleGenerateArcadeQuestions()}
              type="button"
            >
              {generatingQuestions && (
                <span aria-hidden="true" className="quiz-ai-spinner" />
              )}
              {generatingQuestions ? "Membuat draf..." : "Generate soal"}
            </button>
          </div>
          {generationFeedback && (
            <p
              className={`arcade-feedback arcade-feedback-${generationFeedback.kind}`}
              role={generationFeedback.kind === "error" ? "alert" : "status"}
            >
              {generationFeedback.text}
            </p>
          )}
          {generatingQuestions && (
            <div aria-live="polite" className="quiz-ai-loading" role="status">
              <p>AI sedang membaca materi dan menyusun draf soal Arcade...</p>
              <div aria-hidden="true" className="quiz-ai-loading-track">
                <span />
              </div>
            </div>
          )}
          <p className="quiz-ai-disclosure">
            File sumber hanya dikirim untuk proses generate. Periksa dan edit
            semua draf sebelum menyimpan bank soal Arcade.
            {remainingQuestionCount > 0 &&
              ` Sisa kapasitas ${remainingQuestionCount} soal.`}
          </p>
        </section>

        <label className="arcade-form-field">
          Judul quiz
          <input
            autoComplete="off"
            disabled={generatingQuestions || savingQuiz}
            maxLength={120}
            onChange={(event) => setQuizTitle(event.target.value)}
            required
            value={quizTitle}
          />
        </label>

        {questionDrafts.map((question, index) => (
          <fieldset
            className="arcade-question-editor"
            disabled={generatingQuestions || savingQuiz}
            key={question.id}
          >
            <legend>Soal {index + 1}</legend>
            <label className="arcade-form-field">
              Pertanyaan (maks. 140 karakter)
              <textarea
                maxLength={140}
                onChange={(event) =>
                  setQuestionDrafts((current) =>
                    current.map((item) =>
                      item.id === question.id
                        ? { ...item, prompt: event.target.value }
                        : item,
                    ),
                  )
                }
                required
                rows={3}
                value={question.prompt}
              />
              <span className="arcade-char-count">
                {question.prompt.length}/140
              </span>
            </label>
            <div className="arcade-answer-editor-grid">
              {(["left", "right"] as const).map((side) => {
                const textKey = side === "left" ? "leftText" : "rightText";
                return (
                  <div className="arcade-answer-editor" key={side}>
                    <label className="arcade-form-field">
                      Pilihan {side === "left" ? "kiri" : "kanan"} (maks. 60 karakter)
                      <input
                        maxLength={60}
                        onChange={(event) =>
                          setQuestionDrafts((current) =>
                            current.map((item) =>
                              item.id === question.id
                                ? { ...item, [textKey]: event.target.value }
                                : item,
                            ),
                          )
                        }
                        required
                        value={question[textKey]}
                      />
                      <span className="arcade-char-count">
                        {question[textKey].length}/60
                      </span>
                    </label>
                    <label className="arcade-correct-choice">
                      <input
                        checked={question.correctChoice === side}
                        name={`correct-${question.id}`}
                        onChange={() =>
                          setQuestionDrafts((current) =>
                            current.map((item) =>
                              item.id === question.id
                                ? { ...item, correctChoice: side }
                                : item,
                            ),
                          )
                        }
                        type="radio"
                      />
                      Jawaban benar
                    </label>
                  </div>
                );
              })}
            </div>
            {questionDrafts.length > 1 && (
              <button
                className="arcade-remove-question"
                disabled={generatingQuestions || savingQuiz}
                onClick={() =>
                  setQuestionDrafts((current) =>
                    current.filter((item) => item.id !== question.id),
                  )
                }
                type="button"
              >
                Hapus soal
              </button>
            )}
          </fieldset>
        ))}

        {saveError && (
          <p className="arcade-feedback arcade-feedback-error" role="alert">
            {saveError}
          </p>
        )}

        <div className="arcade-creator-actions">
          <button
            className="arcade-secondary-btn"
            disabled={questionDrafts.length >= 50 || generatingQuestions || savingQuiz}
            onClick={() => setQuestionDrafts((current) => [...current, createQuestionDraft()])}
            type="button"
          >
            + Tambah soal
          </button>
          <button
            className="arcade-start-btn"
            disabled={savingQuiz || generatingQuestions}
            type="submit"
          >
            {savingQuiz ? "Menyimpan..." : "Simpan quiz"}
          </button>
        </div>
        <button
          className="arcade-cancel-btn"
          disabled={savingQuiz || generatingQuestions}
          onClick={() => {
            setSaveError(null);
            setPhase("select");
          }}
          type="button"
        >
          Batal
        </button>
      </form>}</LocalizedContent>
    );
  }

  if (phase === "select") {
    return (
      <LocalizedContent>{<div className="arcade-container">
        <div className="arcade-section-heading">
          <div>
            <p className="classroom-panel-label">MODE PERMAINAN</p>
            <h2>Pilih kuis untuk dimainkan</h2>
          </div>
          <p>
            Arcade Quiz menggunakan dua gerbang jawaban. Pilih quiz yang setiap
            soalnya memiliki tepat dua pilihan.
          </p>
          <button
            className="arcade-start-btn"
            onClick={() => {
              setSaveError(null);
              setPhase("create");
            }}
            type="button"
          >
            + Buat quiz
          </button>
        </div>
        {selectionError && (
          <p className="arcade-feedback arcade-feedback-error" role="alert">
            {selectionError}
          </p>
        )}
        {loadingQuizzes ? (
          <p className="classroom-empty" role="status">Memuat daftar quiz...</p>
        ) : quizListError ? (
          <p className="arcade-feedback arcade-feedback-error" role="alert">
            {quizListError}
          </p>
        ) : quizzes.length > 0 ? (
          <div className="arcade-quiz-list">
            {quizzes.map((quiz) => (
              <button
                className="arcade-quiz-btn"
                disabled={selectingQuizId !== null}
                key={quiz.id}
                onClick={() => void handleSelectQuiz(quiz.id)}
                type="button"
              >
                <span>{quiz.title}</span>
                <span>{quiz.question_count} soal</span>
                <span aria-hidden="true">
                  {selectingQuizId === quiz.id ? "Memuat..." : "Pilih →"}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="arcade-empty-state">
            <h3>Belum ada quiz untuk dimainkan</h3>
            <p>
              Buat quiz khusus Arcade di sini. Setiap soal memiliki tepat dua
              pilihan jawaban.
            </p>
            <button
              className="arcade-start-btn"
              onClick={() => setPhase("create")}
              type="button"
            >
              Buat quiz Arcade
            </button>
          </div>
        )}
      </div>}</LocalizedContent>
    );
  }

  if (phase === "character") {
    return (
      <LocalizedContent>{<div className="arcade-container">
        <h2>Pilih Karakter</h2>
        <div className="arcade-char-grid">
          <button
            className="arcade-char-btn"
            onClick={() => {
              setCharacter("male");
              setPhase("intro");
            }}
            type="button"
          >
            <ArcadeCharacterPreview character="male" />
            <span>Laki-laki</span>
            <span className="arcade-character-description">Rambut pendek</span>
          </button>
          <button
            className="arcade-char-btn"
            onClick={() => {
              setCharacter("female");
              setPhase("intro");
            }}
            type="button"
          >
            <ArcadeCharacterPreview character="female" />
            <span>Perempuan</span>
            <span className="arcade-character-description">Rambut panjang</span>
          </button>
        </div>
      </div>}</LocalizedContent>
    );
  }

  if (phase === "intro") {
    return (
      <LocalizedContent>{<div className="arcade-container">
        <h2>Cara Bermain</h2>
        <p>Gunakan ← / A untuk kiri, → / D untuk kanan (swipe di HP). Tekan atau sentuh untuk mulai.</p>
        <label className="quiz-ai-consent arcade-ai-consent">
          <input
            checked={useAiAnalysis}
            onChange={(event) => setUseAiAnalysis(event.target.checked)}
            type="checkbox"
          />
          <span>
            Buat analisis belajar AI setelah permainan selesai. Soal, jawaban,
            kunci, dan skor diproses Google Gemini; nama dan akun tidak dikirim.
          </span>
        </label>
        <button
          className="arcade-start-btn"
          onClick={() => {
            attemptIdRef.current = crypto.randomUUID();
            selectedQuizIdRef.current = selectedQuizId;
            attemptAnswersRef.current = {};
            saveRequestInFlight.current = false;
            setSelectedOptionIds({});
            setSavedAttempt(null);
            setAttemptSaveError(null);
            setQIndex(0);
            setScore(0);
            setCorrect(0);
            setWrong(0);
            setPhase("playing");
          }}
          type="button"
        >
          Mulai Berlari
        </button>
      </div>}</LocalizedContent>
    );
  }

  if (phase === "saving") {
    return (
      <LocalizedContent>{<div aria-live="polite" className="arcade-container" role="status">
        <h2>Menyimpan hasil Arcade...</h2>
        <p>Hasilmu sedang disimpan ke Progres Saya.</p>
      </div>}</LocalizedContent>
    );
  }

  if (phase === "result") {
    const total = questions.length;
    const attemptResult: ArcadeAttemptResult = savedAttempt ?? {
      attemptId: null,
      quizId: selectedQuizId ?? "",
      title: selectedQuizTitle,
      score: correct,
      totalQuestions: total,
      percentage: total
        ? Math.round((correct / total) * 1000) / 10
        : 0,
      submittedAt: new Date().toISOString(),
      character,
      questions: questions.map((question) => ({
        id: question.id,
        prompt: question.prompt,
        options: question.options.map((option) => ({
          id: option.id,
          text: option.text,
          isCorrect: option.correct,
          selected: selectedOptionIds[question.id] === option.id,
        })),
      })),
    };
    return (
      <LocalizedContent>{<>
        {attemptSaveError && (
          <div className="arcade-container">
            <p className="classroom-feedback classroom-feedback-error" role="alert">
              {attemptSaveError}
            </p>
            <button
              className="arcade-start-btn"
              disabled={savingAttempt}
              onClick={() => void submitArcadeAttempt()}
              type="button"
            >
              Coba simpan lagi
            </button>
          </div>
        )}
        <ArcadeQuizResult
          attempt={attemptResult}
          autoAnalyze={useAiAnalysis && savedAttempt !== null}
        />
      </>}</LocalizedContent>
    );
  }

  const q = questions[qIndex];
  return (
    <LocalizedContent>{<div className="arcade-game-wrap">
      <div ref={mountRef} className="arcade-canvas" />
      {answerFeedback && (
        <div
          aria-hidden="true"
          className={`arcade-screen-flash arcade-screen-flash-${answerFeedback}`}
        />
      )}
      <div className="arcade-hud">
        <div className="arcade-qbanner">{q?.prompt ?? ""}</div>
        <div className="arcade-hud-tools">
          <div className="arcade-hud-row">
            <span>Soal {qIndex + 1} / {questions.length}</span>
            <span>Skor {score}</span>
            <span>✓{correct} ✗{wrong}</span>
          </div>
          <div className="arcade-hud-btns">
            <button onClick={() => setPaused((p) => !p)}>{paused ? "Lanjut" : "Pause"}</button>
            <button onClick={() => setSlow((s) => !s)}>{slow ? "Normal" : "Slow"}</button>
            <button onClick={() => setMuted((m) => !m)}>{muted ? "Unmute" : "Mute"}</button>
          </div>
        </div>
      </div>
    </div>}</LocalizedContent>
  );
}
