"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { createArcadeAnswerGate } from "@/lib/arcade-runner-visuals";

type SceneOption = {
  id: string;
  text: string;
  isCorrect: boolean | null;
};

type SceneState = {
  scene: THREE.Scene;
  player: THREE.Group;
  gate: THREE.Group | null;
};

function disposeObject(object: THREE.Object3D) {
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
  return player;
}

export function HyperRunnerScene({
  character,
  lane,
  progress,
  options,
  feedback,
  paused,
  slow,
}: {
  character: "male" | "female";
  lane: number;
  progress: number;
  options: SceneOption[];
  feedback: "correct" | "wrong" | null;
  paused: boolean;
  slow: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<SceneState | null>(null);
  const propsRef = useRef({ lane, progress, options, feedback, paused, slow });

  useEffect(() => {
    propsRef.current = { lane, progress, options, feedback, paused, slow };
  }, [feedback, lane, options, paused, progress, slow]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x87ceeb);
    scene.fog = new THREE.Fog(0x87ceeb, 20, 80);

    const camera = new THREE.PerspectiveCamera(
      60,
      canvas.clientWidth / canvas.clientHeight,
      0.1,
      200,
    );
    camera.position.set(0, 3, 6);
    camera.lookAt(0, 1, -10);

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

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
      building.position.set(side + (Math.random() - 0.5), height / 2, -index * 5);
      scene.add(building);
    }

    const player = createCharacter(character);
    scene.add(player);

    const state: SceneState = {
      scene,
      player,
      gate: null,
    };
    sceneRef.current = state;

    const resize = () => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width === 0 || height === 0) return;
      renderer.setSize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
    window.addEventListener("resize", resize);

    const clock = new THREE.Clock();
    let frameId = 0;
    let previousFeedback: "correct" | "wrong" | null = null;
    const animate = () => {
      frameId = window.requestAnimationFrame(animate);
      const delta = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;
      const current = propsRef.current;
      if (current.paused) {
        renderer.render(scene, camera);
        return;
      }

      const targetX = current.lane === 0 ? -2.4 : 2.4;
      player.position.x += (targetX - player.position.x) * 0.15;

      if (state.gate) {
        state.gate.position.z = -68 + current.progress * 0.68;
      }
      const speed = current.slow ? 4 : 8;
      roadMarkers.forEach((marker) => {
        marker.position.z += speed * delta;
        if (marker.position.z > 3) marker.position.z -= 126;
      });

      const leftArmPivot = player.userData.leftArmPivot as THREE.Group;
      const rightArmPivot = player.userData.rightArmPivot as THREE.Group;
      const headGroup = player.userData.headGroup as THREE.Group;
      const reactionTime =
        elapsed - (player.userData.reactionStartedAt ?? elapsed);
      if (current.feedback && current.feedback !== previousFeedback) {
        previousFeedback = current.feedback;
        player.userData.reaction = current.feedback;
        player.userData.reactionStartedAt = elapsed;
        player.userData.reactionUntil = elapsed + 0.65;
      } else if (!current.feedback) {
        previousFeedback = null;
      }

      if (elapsed < (player.userData.reactionUntil ?? 0)) {
        if (player.userData.reaction === "correct") {
          player.rotation.z =
            -player.position.x * 0.12 + Math.sin(reactionTime * 18) * 0.08;
          player.rotation.x = -0.12;
          player.position.y = Math.abs(Math.sin(reactionTime * 16)) * 0.58;
          leftArmPivot.rotation.z = -1.55;
          rightArmPivot.rotation.z = 1.55;
          headGroup.rotation.x = -0.08;
        } else {
          player.rotation.z =
            -player.position.x * 0.12 +
            0.38 +
            Math.sin(reactionTime * 18) * 0.08;
          player.rotation.x = 0.28;
          player.position.y = -0.04 + Math.abs(Math.sin(reactionTime * 12)) * 0.04;
          leftArmPivot.rotation.z = 0.7;
          rightArmPivot.rotation.z = -0.7;
          headGroup.rotation.x = 0.3;
        }
      } else {
        player.rotation.z = -player.position.x * 0.12;
        player.rotation.x = 0;
        player.position.y = Math.abs(Math.sin(elapsed * 10)) * 0.1;
        leftArmPivot.rotation.z = Math.sin(elapsed * 10) * 0.08;
        rightArmPivot.rotation.z = -Math.sin(elapsed * 10) * 0.08;
        headGroup.rotation.x = 0;
      }

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener("resize", resize);
      resizeObserver.disconnect();
      disposeObject(scene);
      renderer.dispose();
      sceneRef.current = null;
    };
  }, [character]);

  useEffect(() => {
    const state = sceneRef.current;
    if (!state || options.length !== 2) return;

    if (state.gate) {
      state.scene.remove(state.gate);
      disposeObject(state.gate);
    }

    const gate = createArcadeAnswerGate(options[0].text, options[1].text);
    state.scene.add(gate);
    state.gate = gate;

    return () => {
      state.scene.remove(gate);
      disposeObject(gate);
      if (state.gate === gate) state.gate = null;
    };
  }, [options]);

  useEffect(() => {
    const gate = sceneRef.current?.gate;
    if (!gate) return;

    gate.children.forEach((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const optionIndex = child.position.x < 0 ? 0 : 1;
      const isCorrect = options[optionIndex]?.isCorrect === true;
      const color =
        feedback === null
          ? 0x6154e8
          : feedback === "correct" || isCorrect
            ? 0x22c55e
            : 0xef4444;
      (child.material as THREE.MeshStandardMaterial).color.set(color);
    });
  }, [feedback, options]);

  return (
    <canvas
      aria-label="Lintasan 3D Hyper Runner"
      className="hyper-three-canvas"
      ref={canvasRef}
    />
  );
}
