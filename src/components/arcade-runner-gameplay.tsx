"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import {
  createArcadeAnswerGate,
  createArcadeTextSprite,
} from "@/lib/arcade-runner-visuals";

export type ArcadeRunnerOption = {
  id: string;
  text: string;
  correct: boolean | null;
};

export type ArcadeRunnerQuestion = {
  id: string;
  prompt: string;
  options: ArcadeRunnerOption[];
};

type ArcadeRunnerAnswerResult = boolean | null | void;

type ArcadeRunnerGameplayProps = {
  character: "male" | "female";
  questions: ArcadeRunnerQuestion[];
  questionIndex: number;
  score: number;
  correct: number;
  wrong: number;
  muted: boolean;
  paused: boolean;
  slow: boolean;
  onAnswer: (
    question: ArcadeRunnerQuestion,
    option: ArcadeRunnerOption,
  ) => ArcadeRunnerAnswerResult | Promise<ArcadeRunnerAnswerResult>;
  onQuestionIndexChange: (index: number) => void;
  onComplete: () => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onToggleSlow: () => void;
};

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

function createCharacter(character: "male" | "female") {
  const player = new THREE.Group();
  const bodyMaterial = new THREE.MeshStandardMaterial({ color: 0x6154e8 });
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.6, 1.2, 0.4),
    bodyMaterial,
  );
  body.position.y = 0.6;
  player.add(body);

  const headGroup = new THREE.Group();
  headGroup.position.y = 1.5;
  headGroup.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xffd9b3 }),
    ),
  );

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
  return player;
}

function shuffleOptions(options: ArcadeRunnerOption[]) {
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

export function ArcadeRunnerGameplay(props: ArcadeRunnerGameplayProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const propsRef = useRef(props);
  const questionIndexRef = useRef(props.questionIndex);
  const answerPendingRef = useRef(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const [answerFeedback, setAnswerFeedback] = useState<
    "correct" | "wrong" | null
  >(null);
  const [answerError, setAnswerError] = useState<string | null>(null);

  useEffect(() => {
    propsRef.current = props;
  }, [props]);

  useEffect(() => {
    questionIndexRef.current = props.questionIndex;
  }, [props.questionIndex]);

  useEffect(
    () => () => {
      const context = audioContextRef.current;
      audioContextRef.current = null;
      if (context && context.state !== "closed") {
        void context.close();
      }
    },
    [],
  );

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x87ceeb);
    scene.fog = new THREE.Fog(0x87ceeb, 20, 80);

    const camera = new THREE.PerspectiveCamera(
      60,
      mount.clientWidth / mount.clientHeight,
      0.1,
      200,
    );
    camera.position.set(0, 3, 6);
    camera.lookAt(0, 1, -10);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    mount.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 0.6));
    const directionLight = new THREE.DirectionalLight(0xffffff, 0.8);
    directionLight.position.set(5, 10, 5);
    scene.add(directionLight);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 200),
      new THREE.MeshStandardMaterial({ color: 0x444444 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, -90);
    scene.add(ground);

    const divider = new THREE.Mesh(
      new THREE.PlaneGeometry(0.16, 200),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
    );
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

    for (let index = 0; index < 40; index += 1) {
      const height = 3 + Math.random() * 6;
      const building = new THREE.Mesh(
        new THREE.BoxGeometry(2, height, 2),
        new THREE.MeshStandardMaterial({
          color: new THREE.Color().setHSL(
            Math.random() * 0.1 + 0.6,
            0.3,
            0.5,
          ),
        }),
      );
      const side = index % 2 === 0 ? -7 : 7;
      building.position.set(
        side + (Math.random() - 0.5),
        height / 2,
        -index * 5,
      );
      scene.add(building);
    }

    const player = createCharacter(props.character);
    scene.add(player);

    const gates: THREE.Group[] = [];
    const particleBursts: THREE.Group[] = [];
    const timers = new Set<number>();
    let targetLane = 0;
    let currentLane = 0;
    let frameId = 0;
    let active = true;
    const clock = new THREE.Clock();

    const schedule = (callback: () => void, delay: number) => {
      const timerId = window.setTimeout(() => {
        timers.delete(timerId);
        if (active) callback();
      }, delay);
      timers.add(timerId);
    };

    const spawnGate = (questionIndex: number) => {
      const question = propsRef.current.questions[questionIndex];
      if (!question || question.options.length !== 2) return;

      const options = shuffleOptions(question.options);
      const gate = createArcadeAnswerGate(
        options[0].text,
        options[1].text,
      );
      gate.userData = { questionIndex, options, hit: false };
      gate.position.z = -68;
      scene.add(gate);
      gates.push(gate);
    };

    const playTone = (
      frequency: number,
      duration: number,
      type: OscillatorType,
    ) => {
      if (propsRef.current.muted) return;
      try {
        const context =
          audioContextRef.current ??
          (audioContextRef.current = new AudioContext());
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = type;
        oscillator.frequency.value = frequency;
        gain.gain.value = 0.15;
        oscillator.connect(gain).connect(context.destination);
        oscillator.start();
        gain.gain.exponentialRampToValueAtTime(
          0.0001,
          context.currentTime + duration,
        );
        oscillator.stop(context.currentTime + duration);
      } catch {
        return;
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") {
        targetLane = -2.4;
        event.preventDefault();
      }
      if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") {
        targetLane = 2.4;
        event.preventDefault();
      }
      if (event.key === "Escape") {
        propsRef.current.onTogglePause();
      }
    };

    let touchStartX = 0;
    const handleTouchStart = (event: TouchEvent) => {
      touchStartX = event.touches[0]?.clientX ?? 0;
    };
    const handleTouchEnd = (event: TouchEvent) => {
      const endX = event.changedTouches[0]?.clientX ?? touchStartX;
      const distance = endX - touchStartX;
      if (Math.abs(distance) > 30) {
        targetLane = distance < 0 ? -0.5 : 0.5;
      }
    };

    const resize = () => {
      const width = mount.clientWidth;
      const height = mount.clientHeight;
      if (!width || !height) return;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    };
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(mount);
    window.addEventListener("resize", resize);
    window.addEventListener("keydown", handleKeyDown);
    mount.addEventListener("touchstart", handleTouchStart);
    mount.addEventListener("touchend", handleTouchEnd);
    spawnGate(questionIndexRef.current);
    clock.start();

    const loop = () => {
      frameId = window.requestAnimationFrame(loop);
      const current = propsRef.current;
      if (current.paused || answerPendingRef.current) {
        renderer.render(scene, camera);
        return;
      }

      const delta = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;
      const speed = current.slow ? 4 : 8;
      gates.forEach((gate) => {
        gate.position.z += speed * delta;
      });
      roadMarkers.forEach((marker) => {
        marker.position.z += speed * delta;
        if (marker.position.z > 3) marker.position.z -= 126;
      });

      for (let index = particleBursts.length - 1; index >= 0; index -= 1) {
        const burst = particleBursts[index];
        if (elapsed >= burst.userData.expiresAt) {
          scene.remove(burst);
          disposeSceneObject(burst);
          particleBursts.splice(index, 1);
          continue;
        }
        burst.children.forEach((particle) => {
          if (!(particle instanceof THREE.Mesh)) return;
          const velocity = particle.userData.velocity as THREE.Vector3;
          particle.position.addScaledVector(velocity, delta);
          velocity.y -= 4.5 * delta;
          particle.rotation.x += delta * 5;
          particle.rotation.y += delta * 7;
        });
      }

      currentLane += (targetLane - currentLane) * 0.15;
      player.position.x = currentLane;
      const baseTilt = -currentLane * 0.12;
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
          player.rotation.z =
            baseTilt + 0.38 + Math.sin(reactionTime * 18) * 0.08;
          player.rotation.x = 0.28;
          player.position.y =
            -0.04 + Math.abs(Math.sin(reactionTime * 12)) * 0.04;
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

      gates.forEach((gate) => {
        if (
          gate.position.z <= -1 ||
          gate.position.z >= 1 ||
          gate.userData.hit
        ) {
          return;
        }
        gate.userData.hit = true;

        const questionIndex = gate.userData.questionIndex as number;
        const question = current.questions[questionIndex];
        const options = gate.userData.options as ArcadeRunnerOption[];
        const laneIndex = player.position.x < 0 ? 0 : 1;
        const selectedOption = options[laneIndex];
        if (!question || !selectedOption) return;
        answerPendingRef.current = true;

        void (async () => {
          let answerFeedback = selectedOption.correct;
          try {
            const resolvedAnswer = await current.onAnswer(
              question,
              selectedOption,
            );
            if (
              answerFeedback === null &&
              typeof resolvedAnswer === "boolean"
            ) {
              answerFeedback = resolvedAnswer;
            }
          } catch (error) {
            if (active) {
              setAnswerError(
                error instanceof Error
                  ? error.message
                  : "Jawaban belum dapat disimpan. Muat ulang quiz untuk mencoba lagi.",
              );
            }
            return;
          }
          if (!active) return;

          answerPendingRef.current = false;
          setAnswerError(null);
          if (answerFeedback !== null) {
            const feedbackStartedAt = clock.getElapsedTime();
            const feedback = answerFeedback ? "correct" : "wrong";
            player.userData.reaction = feedback;
            player.userData.reactionStartedAt = feedbackStartedAt;
            player.userData.reactionUntil = feedbackStartedAt + 0.65;
            setAnswerFeedback(feedback);
            schedule(() => setAnswerFeedback(null), 650);

            const burst = new THREE.Group();
            burst.position.set(player.position.x, 1.4, player.position.z);
            burst.userData.expiresAt = feedbackStartedAt + 0.65;
            for (
              let particleIndex = 0;
              particleIndex < 14;
              particleIndex += 1
            ) {
              const particle = new THREE.Mesh(
                new THREE.BoxGeometry(0.12, 0.12, 0.12),
                new THREE.MeshBasicMaterial({
                  color: answerFeedback ? 0x86efac : 0xfca5a5,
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
            particleBursts.push(burst);
            playTone(
              answerFeedback ? 880 : 220,
              answerFeedback ? 0.15 : 0.2,
              answerFeedback ? "triangle" : "sawtooth",
            );
          }

          gate.children.forEach((child) => {
            if (!(child instanceof THREE.Mesh)) return;
            const optionIndex = child.position.x < 0 ? 0 : 1;
            const correctness =
              options[optionIndex]?.correct ??
              (optionIndex === laneIndex ? answerFeedback : null);
            const color =
              correctness === true
                ? 0x22c55e
                : correctness === false
                  ? 0xef4444
                  : 0x6154e8;
            (child.material as THREE.MeshStandardMaterial).color.set(color);
          });

          const text =
            answerFeedback === true
              ? "+100 BENAR!"
              : answerFeedback === false
                ? "SALAH!"
                : "TERCATAT!";
          const resultSprite = createArcadeTextSprite(text);
          resultSprite.position.set(player.position.x, 2, 0);
          scene.add(resultSprite);
          schedule(() => {
            scene.remove(resultSprite);
            disposeSceneObject(resultSprite);
          }, 1000);

          const nextQuestionIndex = questionIndex + 1;
          questionIndexRef.current = nextQuestionIndex;
          current.onQuestionIndexChange(nextQuestionIndex);
          if (nextQuestionIndex >= current.questions.length) {
            schedule(() => propsRef.current.onComplete(), 700);
          } else {
            spawnGate(nextQuestionIndex);
          }

          schedule(() => {
            scene.remove(gate);
            const gateIndex = gates.indexOf(gate);
            if (gateIndex !== -1) gates.splice(gateIndex, 1);
            disposeSceneObject(gate);
          }, 650);
        })();
      });

      renderer.render(scene, camera);
    };
    loop();

    return () => {
      active = false;
      window.cancelAnimationFrame(frameId);
      timers.forEach((timerId) => window.clearTimeout(timerId));
      window.removeEventListener("resize", resize);
      window.removeEventListener("keydown", handleKeyDown);
      mount.removeEventListener("touchstart", handleTouchStart);
      mount.removeEventListener("touchend", handleTouchEnd);
      resizeObserver.disconnect();
      disposeSceneObject(scene);
      renderer.dispose();
      if (mount.contains(renderer.domElement)) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [props.character, props.questions]);

  return (
    <div className="arcade-game-wrap">
      <div className="arcade-canvas" ref={mountRef} />
      {answerFeedback && (
        <div
          aria-hidden="true"
          className={`arcade-screen-flash arcade-screen-flash-${answerFeedback}`}
        />
      )}
      {answerError && (
        <p className="arcade-answer-error" role="alert">
          {answerError}
        </p>
      )}
      <div className="arcade-hud">
        <div className="arcade-qbanner">
          {props.questions[props.questionIndex]?.prompt ?? ""}
        </div>
        <div className="arcade-hud-tools">
          <div className="arcade-hud-row">
            <span>
              Soal {props.questionIndex + 1} / {props.questions.length}
            </span>
            <span>Skor {props.score}</span>
            <span>✓{props.correct} ✗{props.wrong}</span>
          </div>
          <div className="arcade-hud-btns">
            <button
              aria-label={
                props.paused ? "Lanjutkan permainan" : "Jeda permainan"
              }
              onClick={props.onTogglePause}
              type="button"
            >
              {props.paused ? "Lanjut" : "Pause"}
            </button>
            <button
              aria-label={
                props.slow
                  ? "Kembali ke kecepatan normal"
                  : "Perlambat permainan"
              }
              aria-pressed={props.slow}
              onClick={props.onToggleSlow}
              type="button"
            >
              {props.slow ? "Normal" : "Slow"}
            </button>
            <button
              aria-label={props.muted ? "Aktifkan suara" : "Matikan suara"}
              aria-pressed={props.muted}
              onClick={props.onToggleMute}
              type="button"
            >
              {props.muted ? "Unmute" : "Mute"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
