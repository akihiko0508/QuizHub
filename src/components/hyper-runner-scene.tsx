"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

type SceneOption = {
  id: string;
  text: string;
  isCorrect: boolean | null;
};

function createTextTexture(text: string, selected: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 768;
  const context = canvas.getContext("2d");
  if (!context) return null;

  context.fillStyle = selected ? "#d3f36b" : "#fffefa";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = "#171717";
  context.lineWidth = 12;
  context.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);
  context.fillStyle = "#171717";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.lineJoin = "round";
  context.strokeStyle = "#fffefa";
  const maxTextWidth = 900;

  const wrapText = (fontSize: number) => {
    context.font = `900 ${fontSize}px Arial`;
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
      const next = line ? `${line} ${word}` : word;
      if (context.measureText(next).width > maxTextWidth && line) {
        lines.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    if (line) lines.push(line);
    return lines;
  };

  let fontSize = 72;
  let lines = wrapText(fontSize);
  let lineHeight = fontSize * 1.15;
  const verticalPadding = 64;

  while (
    fontSize > 18 &&
    lines.length * lineHeight > canvas.height - verticalPadding * 2
  ) {
    fontSize -= 2;
    lines = wrapText(fontSize);
    lineHeight = fontSize * 1.15;
  }

  const textBlockHeight = lines.length * lineHeight;
  const firstLineY = (canvas.height - textBlockHeight) / 2 + lineHeight / 2;
  context.lineWidth = Math.max(2, fontSize * 0.07);
  lines.forEach((item, index) => {
    const y = firstLineY + index * lineHeight;
    context.strokeText(item, canvas.width / 2, y, maxTextWidth);
    context.fillText(item, canvas.width / 2, y, maxTextWidth);
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function createCharacter(character: "male" | "female") {
  const group = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.8 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xe5b18d, roughness: 0.72 });
  const maleOutfit = new THREE.MeshStandardMaterial({ color: 0x6154e8, roughness: 0.68 });
  const femaleOutfit = new THREE.MeshStandardMaterial({ color: 0xdc755b, roughness: 0.68 });
  const pants = new THREE.MeshStandardMaterial({ color: 0xf7f5ef, roughness: 0.78 });
  const outfit = character === "male" ? maleOutfit : femaleOutfit;

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.72, 24),
    new THREE.MeshBasicMaterial({
      color: 0x171717,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  group.add(shadow);

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.78, 5, 10), outfit);
  body.position.y = 1.55;
  body.rotation.z = 0.02;
  body.castShadow = true;
  group.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.44, 24, 16), skin);
  head.position.y = 2.58;
  head.castShadow = true;
  group.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(
      character === "male" ? 0.46 : 0.49,
      24,
      12,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.55,
    ),
    dark,
  );
  hair.position.y = 2.68;
  hair.scale.z = 1.08;
  hair.castShadow = true;
  group.add(hair);

  if (character === "female") {
    const ponyLeft = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 12, 8),
      dark,
    );
    ponyLeft.position.set(-0.42, 2.48, -0.03);
    ponyLeft.scale.y = 1.7;
    group.add(ponyLeft);

    const ponyRight = ponyLeft.clone();
    ponyRight.position.x = 0.42;
    group.add(ponyRight);
  }

  const armLeft = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.11, 0.58, 4, 8),
    skin,
  );
  armLeft.position.set(-0.58, 1.48, 0);
  armLeft.rotation.z = -0.18;
  armLeft.castShadow = true;
  group.add(armLeft);

  const armRight = armLeft.clone();
  armRight.position.x = 0.58;
  armRight.rotation.z = 0.18;
  group.add(armRight);

  const legLeft = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.14, 0.62, 4, 8),
    pants,
  );
  legLeft.position.set(-0.24, 0.58, 0);
  legLeft.castShadow = true;
  group.add(legLeft);

  const legRight = legLeft.clone();
  legRight.position.x = 0.24;
  group.add(legRight);

  group.userData.armLeft = armLeft;
  group.userData.armRight = armRight;
  group.userData.legLeft = legLeft;
  group.userData.legRight = legRight;
  group.scale.setScalar(0.92);
  return group;
}

export function HyperRunnerScene({
  character,
  lane,
  progress,
  options,
  feedback,
}: {
  character: "male" | "female";
  lane: number;
  progress: number;
  options: SceneOption[];
  feedback: "correct" | "wrong" | null;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const feedbackRef = useRef<"correct" | "wrong" | null>(feedback);
  const sceneRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    player: THREE.Group;
    gates: THREE.Group;
  } | null>(null);

  useEffect(() => {
    feedbackRef.current = feedback;
  }, [feedback]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x78bfff);
    scene.fog = new THREE.Fog(0x78bfff, 28, 58);

    const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 100);
    camera.position.set(0, 6.4, 13.8);
    camera.lookAt(0, 1.35, -13);

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    scene.add(new THREE.HemisphereLight(0xfffefa, 0x6154e8, 2.1));
    const sun = new THREE.DirectionalLight(0xfffefa, 2.8);
    sun.position.set(-6, 12, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -10;
    sun.shadow.camera.right = 10;
    sun.shadow.camera.top = 12;
    sun.shadow.camera.bottom = -12;
    scene.add(sun);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 90),
      new THREE.MeshStandardMaterial({ color: 0xa2a5bb, roughness: 0.9 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.z = -32;
    ground.receiveShadow = true;
    scene.add(ground);

    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 86),
      new THREE.MeshStandardMaterial({ color: 0x65dfe8, roughness: 0.82 }),
    );
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.015, -34);
    road.receiveShadow = true;
    scene.add(road);

    for (let laneIndex = 1; laneIndex < 2; laneIndex += 1) {
      const divider = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.018, 86),
        new THREE.MeshStandardMaterial({ color: 0x5146ca, roughness: 0.7 }),
      );
      divider.position.set(0, 0.04, -34);
      divider.receiveShadow = true;
      scene.add(divider);
    }

    for (let stripeIndex = 0; stripeIndex < 18; stripeIndex += 1) {
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(10.02, 0.018, 2.2),
        new THREE.MeshStandardMaterial({
          color: stripeIndex % 2 === 0 ? 0x9af5f3 : 0x65dfe8,
          roughness: 0.82,
        }),
      );
      stripe.position.set(0, 0.04, 5 - stripeIndex * 4.8);
      stripe.receiveShadow = true;
      scene.add(stripe);
    }

    const gates = new THREE.Group();
    scene.add(gates);

    const player = createCharacter(character);
    player.position.set(0, 0, 3.8);
    scene.add(player);

    const resize = () => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width === 0 || height === 0) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / Math.max(height, 1);
      camera.fov = camera.aspect < 0.9 ? 58 : camera.aspect < 1.3 ? 52 : 48;
      camera.updateProjectionMatrix();
    };
    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
    window.addEventListener("resize", resize);

    sceneRef.current = { renderer, scene, camera, player, gates };

    const clock = new THREE.Clock();
    let frameId = 0;
    const animate = () => {
      const elapsed = clock.getElapsedTime();
      const armLeft = player.userData.armLeft as THREE.Object3D;
      const armRight = player.userData.armRight as THREE.Object3D;
      const legLeft = player.userData.legLeft as THREE.Object3D;
      const legRight = player.userData.legRight as THREE.Object3D;
      const runAmount = feedbackRef.current ? 0.12 : 0.32;
      armLeft.rotation.x = Math.sin(elapsed * 9) * runAmount;
      armRight.rotation.x = -Math.sin(elapsed * 9) * runAmount;
      legLeft.rotation.x = -Math.sin(elapsed * 9) * runAmount;
      legRight.rotation.x = Math.sin(elapsed * 9) * runAmount;
      player.position.y = feedbackRef.current
        ? Math.sin(elapsed * 14) * 0.08
        : Math.sin(elapsed * 9) * 0.035;
      renderer.render(scene, camera);
      frameId = window.requestAnimationFrame(animate);
    };
    animate();

    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener("resize", resize);
      resizeObserver.disconnect();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material)
            ? object.material
            : [object.material];
          materials.forEach((material) => material.dispose());
        }
      });
      renderer.dispose();
      sceneRef.current = null;
    };
  }, [character]);

  useEffect(() => {
    const sceneState = sceneRef.current;
    if (!sceneState) return;
    const { gates, player, camera } = sceneState;

    const laneCount = Math.max(1, options.length);
    const laneWidth = 8.5 / laneCount;
    const laneX = (laneIndex: number) =>
      laneCount === 1
        ? 0
        : -4.25 + laneWidth * (laneIndex + 0.5);
    player.position.x = THREE.MathUtils.lerp(
      player.position.x,
      laneX(lane),
      0.42,
    );

    while (gates.children.length > 0) {
      const child = gates.children[gates.children.length - 1];
      gates.remove(child);
    }

    const gateZ = -14 + progress * 0.19;
    options.forEach((option, index) => {
      const group = new THREE.Group();
      const selected = lane === index;
      const panelMaterial = new THREE.MeshStandardMaterial({
        color: selected
          ? feedback === "wrong"
            ? 0xffe4dc
            : feedback === "correct"
              ? 0xb7e451
              : 0xd3f36b
          : 0xb9eff4,
        roughness: 0.58,
      });
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(1.35, laneWidth * 0.98), 3.2, 0.28),
        panelMaterial,
      );
      panel.position.y = 2;
      panel.castShadow = true;
      panel.receiveShadow = true;
      group.add(panel);

      const postMaterial = new THREE.MeshStandardMaterial({
        color: 0x796ce0,
        roughness: 0.65,
      });
      [-1, 1].forEach((side) => {
        const post = new THREE.Mesh(
          new THREE.BoxGeometry(0.12, 3.3, 0.12),
          postMaterial,
        );
        post.position.set(
          side * Math.max(0.7, laneWidth * 0.46),
          1.65,
          0,
        );
        post.castShadow = true;
        group.add(post);
      });

      const texture = createTextTexture(option.text, selected);
      if (texture) {
        const label = new THREE.Mesh(
          new THREE.PlaneGeometry(
            Math.max(1.22, laneWidth * 0.94),
            2.8,
          ),
          new THREE.MeshBasicMaterial({
            map: texture,
            transparent: true,
            toneMapped: false,
          }),
        );
        label.position.set(0, 2, 0.151);
        group.add(label);
      }

      group.position.set(laneX(index), 0, gateZ);
      group.scale.setScalar(
        THREE.MathUtils.mapLinear(progress, 0, 100, 0.58, 1),
      );
      gates.add(group);
    });

    camera.position.x = THREE.MathUtils.lerp(camera.position.x, player.position.x * 0.16, 0.12);
  }, [feedback, lane, options, progress]);

  return (
    <canvas
      aria-label="Lintasan 3D Hyper Runner"
      className="hyper-three-canvas"
      ref={canvasRef}
    />
  );
}
