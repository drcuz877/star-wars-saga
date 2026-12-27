import * as THREE from "three";
import type { TrenchRun } from "../game/trench";
import { applyXWingHull, createFalcon, createTie, createTurret, createXWing, disposeObject } from "./models";
import { makeStarTexture } from "./textures";
import { loadArtTexture } from "./art";

export class TrenchRenderer {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(58, 1, 0.1, 420);
  private root = new THREE.Group();
  private player = createXWing();
  private wingmen: THREE.Group[] = [];
  private foes = new Map<string, THREE.Group>();
  private bolts = new Map<number, THREE.Mesh>();
  private boltPool: THREE.Mesh[] = [];
  private sparks: THREE.Mesh[] = [];
  private trench: THREE.Group | null = null;
  private port: THREE.Group | null = null;
  private sky: THREE.Mesh | null = null;
  private starField: THREE.Points | null = null;
  private textures: THREE.Texture[] = [];
  private boltGeo = new THREE.CapsuleGeometry(0.085, 0.72, 4, 8);
  private sparkGeo = new THREE.SphereGeometry(0.14, 6, 6);
  private built = false;
  private scroll = 0;
  private artWall: THREE.Texture | null = null;
  private artHull: THREE.Texture | null = null;
  private artReady: Promise<void>;

  constructor() {
    this.scene.add(this.root);
    this.scene.background = new THREE.Color("#050814");
    this.scene.fog = new THREE.Fog("#070b16", 96, 280);
    this.artReady = Promise.all([
      loadArtTexture("./art/textures/trench_wall.png", true),
      loadArtTexture("./art/textures/xwing_hull.png", true),
    ]).then(([wall, hull]) => {
      wall.repeat.set(4, 28);
      hull.repeat.set(1, 1);
      this.artWall = wall;
      this.artHull = hull;
      applyXWingHull(this.player, hull);
    });
  }

  project(x: number, y: number, z: number, viewW: number, viewH: number): { x: number; y: number; visible: boolean } {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return {
      x: (v.x * 0.5 + 0.5) * viewW,
      y: (-v.y * 0.5 + 0.5) * viewH,
      visible: v.z > -1 && v.z < 1,
    };
  }

  resize(w: number, h: number): void {
    this.camera.aspect = w / Math.max(1, h);
    const portrait = w < h;
    this.camera.fov = portrait ? 70 : w <= 900 ? 64 : 58;
    this.camera.updateProjectionMatrix();
  }

  sync(game: TrenchRun, dt: number): void {
    if (!this.built) {
      if (!this.artWall || !this.artHull) {
        void this.artReady.then(() => {
          if (!this.built) this.build(game);
        });
        return;
      }
      this.build(game);
    }
    this.scroll += game.speed * dt * 0.35;
    if (this.trench) this.trench.position.z = (this.scroll % 8) - 4;

    const speederZ = game.mode === "hoth" ? game.speederZ : 2.2;
    this.player.position.set(game.x, game.y + 0.05, speederZ);
    this.player.rotation.y = game.mode === "hoth" && game.hothPhase >= 2 ? -game.orbitAngle + Math.PI / 2 : 0;
    this.player.rotation.z = THREE.MathUtils.clamp(-game.vx * 0.09, -0.55, 0.55);
    this.player.rotation.x = THREE.MathUtils.clamp(game.vy * 0.07, -0.35, 0.35);

    while (this.wingmen.length < game.wingmen.length) {
      const wing = createXWing();
      wing.scale.setScalar(0.78);
      if (this.artHull) applyXWingHull(wing, this.artHull);
      this.root.add(wing);
      this.wingmen.push(wing);
    }
    game.wingmen.forEach((w, i) => {
      const mesh = this.wingmen[i]!;
      mesh.position.set(game.x + w.x, game.y + w.y, 3.6);
      mesh.rotation.z = this.player.rotation.z * 0.7;
    });

    const seen = new Set<string>();
    for (const foe of game.foes) {
      seen.add(foe.id);
      let mesh = this.foes.get(foe.id);
      if (!mesh) {
        mesh = foe.kind === "turret" || foe.kind === "snow" ? createTurret() : createTie(foe.kind === "vader");
        mesh.scale.setScalar(foe.kind === "turret" ? 1.55 : foe.kind === "snow" ? 1.15 : foe.kind === "vader" ? 2.35 : 2.15);
        this.root.add(mesh);
        this.foes.set(foe.id, mesh);
      }
      mesh.position.set(foe.x, foe.y, -foe.z);
      if (foe.kind === "turret" || foe.kind === "snow") mesh.rotation.y = foe.x < 0 ? Math.PI / 2 : -Math.PI / 2;
      else {
        mesh.rotation.y = Math.sin(game.time * 1.4 + foe.z) * 0.18;
        mesh.rotation.z = Math.sin(game.time * 1.1 + foe.x) * 0.12;
      }
    }
    for (const [foe, mesh] of this.foes) {
      if (!seen.has(foe)) {
        this.root.remove(mesh);
        disposeObject(mesh);
        this.foes.delete(foe);
      }
    }

    const liveBolts = new Set<number>();
    for (const bolt of game.bolts) {
      liveBolts.add(bolt.id);
      let mesh = this.bolts.get(bolt.id);
      if (!mesh) {
        const color = bolt.torpedo ? "#ffe08a" : bolt.team === "rebel" ? "#ff4d6a" : "#39ff7a";
        mesh = this.boltPool.pop() ?? new THREE.Mesh(
          this.boltGeo,
          new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 3.2 }),
        );
        const mat = mesh.material as THREE.MeshStandardMaterial;
        mat.color.set(color);
        mat.emissive.set(color);
        if (bolt.torpedo) mesh.scale.set(2.1, 2.4, 2.1);
        else if (bolt.team === "rebel") mesh.scale.set(1.35, 1.45, 1.35);
        else mesh.scale.set(1, 1, 1);
        mesh.visible = true;
        this.root.add(mesh);
        this.bolts.set(bolt.id, mesh);
      }
      mesh.position.set(bolt.x, bolt.y, -bolt.z);
      mesh.rotation.x = Math.PI / 2;
    }
    for (const [id, mesh] of this.bolts) {
      if (!liveBolts.has(id)) {
        mesh.visible = false;
        this.bolts.delete(id);
        this.boltPool.push(mesh);
      }
    }

    while (this.sparks.length < game.sparks.length) {
      const mesh = new THREE.Mesh(
        this.sparkGeo,
        new THREE.MeshStandardMaterial({ color: "#ffe08a", emissive: "#ffe08a", emissiveIntensity: 3.2 }),
      );
      this.root.add(mesh);
      this.sparks.push(mesh);
    }
    this.sparks.forEach((mesh, i) => {
      const spark = game.sparks[i];
      mesh.visible = Boolean(spark);
      if (!spark) return;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.color.set(spark.color);
      mat.emissive.set(spark.color);
      mesh.position.set(spark.x, spark.y, -spark.z);
    });

    if (this.port && game.mode === "hoth") {
      this.port.visible = true;
      const z = game.hothPhase === 1 ? -Math.min(70, Math.max(16, game.distance / 280)) : 0;
      this.port.position.set(0, 0, z);
      this.port.scale.setScalar(1.7);
      const topple = game.hothPhase === 3 ? Math.min(1, game.cutsceneT / 2.4) : 0;
      this.port.rotation.x = topple * 1.15;
      this.port.rotation.z = topple * 0.35;
      this.port.position.y = topple * -0.4;
      this.syncHothFx(game);
    } else if (this.port) {
      const z = Math.max(18, Math.min(128, game.distance / 150));
      this.port.position.set(0, 0.2, -z);
      const core = this.port.getObjectByName("core") as THREE.Mesh | undefined;
      if (core) {
        const mat = core.material as THREE.MeshStandardMaterial;
        mat.emissive.set(game.locked ? "#5dff8a" : "#ffbf4a");
        mat.emissiveIntensity = game.locked ? 2.8 : 1.8;
      }
      const glow = this.port.getObjectByName("glow") as THREE.PointLight | undefined;
      if (glow) glow.intensity = game.locked ? 3.4 : 1.8;
      if (game.won) this.port.scale.setScalar(2.1);
    }

    const portrait = this.camera.aspect < 0.85;
    if (game.mode === "hoth" && game.hothPhase >= 2) {
      if (game.hothPhase === 3) {
        this.camera.position.set(12, 2.4, 15);
        this.camera.lookAt(0, 1.4, 0);
      } else {
        const rx = Math.sin(game.orbitAngle);
        const rz = Math.cos(game.orbitAngle);
        this.camera.position.set(game.x + rx * 6.5, game.y + 3.1, game.speederZ + rz * 6.5);
        this.camera.lookAt(0, 1.8, 0);
      }
    } else {
      this.camera.position.set(game.x * 0.22, game.y * 0.18 + (portrait ? 1.55 : 1.25), portrait ? 8.8 : 7.2);
      this.camera.lookAt(game.x * 0.14, game.y * 0.1 - 0.05, portrait ? -16 : -14);
    }
    if (this.sky) this.sky.position.copy(this.camera.position);
    if (this.starField) this.starField.position.copy(this.camera.position);
  }

  private syncHothFx(game: TrenchRun): void {
    if (!this.port) return;
    const pulse = 1 + Math.sin(game.time * 6) * 0.12;
    this.port.traverse((obj) => {
      if (obj.name === "leg-ring") {
        obj.visible = game.hothPhase === 1 || game.locked;
        obj.scale.setScalar(pulse);
      }
      if (obj.name === "leg" && game.hothPhase === 3) {
        obj.rotation.z = Math.min(0.8, game.cutsceneT * 0.4);
      }
    });
    const wraps = this.port.getObjectByName("cable-wraps");
    if (wraps) {
      while (wraps.children.length < game.wraps) {
        const loop = new THREE.Mesh(
          new THREE.TorusGeometry(1.35 + wraps.children.length * 0.08, 0.045, 6, 22),
          new THREE.MeshStandardMaterial({ color: "#9be7ff", emissive: "#7ee7ff", emissiveIntensity: 1.6, toneMapped: false }),
        );
        loop.rotation.x = Math.PI / 2;
        loop.position.y = 0.55 + wraps.children.length * 0.12;
        wraps.add(loop);
      }
    }
    let cable = this.root.getObjectByName("tow-cable");
    if (game.cableT > 0) {
      if (!cable) {
        cable = new THREE.Mesh(
          new THREE.CylinderGeometry(0.035, 0.035, 1, 6),
          new THREE.MeshStandardMaterial({ color: "#d7f6ff", emissive: "#7ee7ff", emissiveIntensity: 1.4 }),
        );
        cable.name = "tow-cable";
        this.root.add(cable);
      }
      cable.visible = true;
      const from = this.player.position;
      const to = this.port.position;
      cable.position.set((from.x + to.x) / 2, (from.y + to.y) / 2 + 0.4, (from.z + to.z) / 2);
      cable.scale.y = Math.max(1, from.distanceTo(to));
      cable.lookAt(to);
      cable.rotateX(Math.PI / 2);
    } else if (cable) {
      cable.visible = false;
    }
  }

  drawRadar(game: TrenchRun): void {
    const host = document.querySelector<HTMLElement>("[data-radar]");
    if (!host) return;
    let canvas = host.querySelector("canvas");
    if (!canvas) {
      canvas = document.createElement("canvas");
      canvas.width = 92;
      canvas.height = 92;
      host.appendChild(canvas);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, 92, 92);
    ctx.strokeStyle = "rgba(255,191,74,0.35)";
    ctx.beginPath();
    ctx.arc(46, 46, 28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#5dff8a";
    ctx.beginPath();
    ctx.moveTo(46, 40);
    ctx.lineTo(51, 52);
    ctx.lineTo(41, 52);
    ctx.closePath();
    ctx.fill();
    for (const foe of game.foes) {
      const rx = 46 + (foe.x - game.x) * 7;
      const ry = 50 - (foe.z / 160) * 38;
      ctx.fillStyle = foe.kind === "turret" ? "#ffbf4a" : foe.kind === "vader" ? "#ff4d5a" : "#ffe08a";
      ctx.fillRect(rx, ry, 3, 3);
    }
  }

  dispose(): void {
    this.built = false;
    this.foes.clear();
    this.bolts.clear();
    this.wingmen = [];
    while (this.root.children.length) {
      const child = this.root.children[0]!;
      this.root.remove(child);
      disposeObject(child);
    }
    for (const tex of this.textures) tex.dispose();
    this.textures = [];
    this.player = createXWing();
    if (this.artHull) applyXWingHull(this.player, this.artHull);
    this.sky = null;
    this.starField = null;
    this.boltGeo.dispose();
    this.sparkGeo.dispose();
    this.boltGeo = new THREE.CapsuleGeometry(0.055, 0.5, 3, 6);
    this.sparkGeo = new THREE.SphereGeometry(0.14, 6, 6);
  }

  private build(game: TrenchRun): void {
    if (game.mode === "hoth") {
      this.scene.background = new THREE.Color("#d5e7f4");
      this.scene.fog = new THREE.Fog("#d5e7f4", 70, 220);
    }
    this.built = true;
    const stars = makeStarTexture();
    this.textures.push(stars);
    const wallMap = this.artWall!;

    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(300, 32, 20),
      new THREE.MeshBasicMaterial({ map: stars, side: THREE.BackSide, fog: false, toneMapped: false }),
    );
    this.sky = sky;
    this.root.add(sky);
    const starCount = 700;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 40 + Math.random() * 90;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.55;
      starPos[i * 3] = Math.cos(theta) * Math.sin(phi) * r;
      starPos[i * 3 + 1] = Math.cos(phi) * r * 0.55 + 8;
      starPos[i * 3 + 2] = Math.sin(theta) * Math.sin(phi) * r - 20;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    this.starField = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: "#f4f7ff", size: 0.55, sizeAttenuation: true, fog: false, toneMapped: false }),
    );
    this.root.add(this.starField);

    const hemi = new THREE.HemisphereLight("#dce8ff", "#1a140e", 1.05);
    const sun = new THREE.DirectionalLight("#fff4e0", 1.85);
    sun.position.set(6, 14, 5);
    this.root.add(hemi, sun);

    const wallMat = new THREE.MeshStandardMaterial({
      map: wallMap,
      metalness: 0.66,
      roughness: 0.36,
      color: "#d5deea",
    });
    const floorMat = wallMat.clone();
    floorMat.color = new THREE.Color("#7d8a9c");
    const deckMat = wallMat.clone();
    deckMat.color = new THREE.Color("#9aa8ba");

    this.trench = new THREE.Group();
    const floor = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.4, 220), floorMat);
    floor.position.set(0, -3.15, -96);
    const left = new THREE.Mesh(new THREE.BoxGeometry(0.9, 11.4, 220), wallMat);
    left.position.set(-4.4, 2.2, -96);
    const right = new THREE.Mesh(new THREE.BoxGeometry(0.9, 11.4, 220), wallMat);
    right.position.set(4.4, 2.2, -96);
    const lipL = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.42, 220), wallMat);
    lipL.position.set(-6.7, 7.85, -96);
    const lipR = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.42, 220), wallMat);
    lipR.position.set(6.7, 7.85, -96);
    const deckL = new THREE.Mesh(new THREE.BoxGeometry(22, 0.55, 220), deckMat);
    deckL.position.set(-16.2, 8.05, -96);
    const deckR = new THREE.Mesh(new THREE.BoxGeometry(22, 0.55, 220), deckMat);
    deckR.position.set(16.2, 8.05, -96);
    this.trench.add(floor, left, right, lipL, lipR, deckL, deckR);

    const greebleMat = new THREE.MeshStandardMaterial({ color: "#5c6776", metalness: 0.52, roughness: 0.38 });
    const ribMat = new THREE.MeshStandardMaterial({ color: "#3e4856", metalness: 0.5, roughness: 0.4 });
    const greebleGeo = new THREE.BoxGeometry(0.48, 0.95, 1.6);
    const ribGeo = new THREE.BoxGeometry(0.14, 9.2, 0.2);
    const towerGeo = new THREE.BoxGeometry(1.4, 1.4, 1.8);
    const stripGeo = new THREE.BoxGeometry(0.08, 2.1, 0.08);
    const slots = Math.ceil((200 - 6) / 5);
    const greebles = new THREE.InstancedMesh(greebleGeo, greebleMat, slots * 2);
    const ribs = new THREE.InstancedMesh(ribGeo, ribMat, slots * 2);
    const towers = new THREE.InstancedMesh(towerGeo, greebleMat, slots * 2);
    const stripSlots = Math.ceil((196 - 8) / 7);
    const strips = new THREE.InstancedMesh(stripGeo, new THREE.MeshStandardMaterial({ color: "#dfe7f5", emissive: "#cfe0ff", emissiveIntensity: 1.85, toneMapped: false }), stripSlots * 2);
    const dummy = new THREE.Object3D();
    let gi = 0;
    for (let z = -6; z > -200; z -= 5) {
      const y = -0.55 + ((Math.abs(z) / 5) % 5) * 0.7;
      dummy.position.set(-3.82, y, z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      greebles.setMatrixAt(gi, dummy.matrix);
      dummy.position.x = 3.82;
      dummy.updateMatrix();
      greebles.setMatrixAt(gi + 1, dummy.matrix);
      dummy.position.set(-3.88, 2.1, z + 2.2);
      dummy.updateMatrix();
      ribs.setMatrixAt(gi, dummy.matrix);
      dummy.position.x = 3.88;
      dummy.updateMatrix();
      ribs.setMatrixAt(gi + 1, dummy.matrix);
      dummy.position.set(-9.4, 8.7, z);
      dummy.scale.set(1, (1.1 + ((Math.abs(z) / 5) % 3) * 0.45) / 1.4, 1);
      dummy.updateMatrix();
      towers.setMatrixAt(gi, dummy.matrix);
      dummy.position.x = 9.4;
      dummy.updateMatrix();
      towers.setMatrixAt(gi + 1, dummy.matrix);
      gi += 2;
    }
    let si = 0;
    for (let z = -8; z > -196; z -= 7) {
      dummy.scale.set(1, 1, 1);
      dummy.position.set(-3.86, 1.6, z);
      dummy.updateMatrix();
      strips.setMatrixAt(si++, dummy.matrix);
      dummy.position.x = 3.86;
      dummy.updateMatrix();
      strips.setMatrixAt(si++, dummy.matrix);
    }
    greebles.instanceMatrix.needsUpdate = true;
    ribs.instanceMatrix.needsUpdate = true;
    towers.instanceMatrix.needsUpdate = true;
    strips.instanceMatrix.needsUpdate = true;
    this.trench.add(greebles, ribs, towers, strips);
    this.root.add(this.trench);
    if (game.mode === "hoth") {
      this.trench.visible = false;
      sky.visible = false;
      this.starField.visible = false;
      const snow = new THREE.Mesh(
        new THREE.PlaneGeometry(80, 240),
        new THREE.MeshStandardMaterial({ color: "#eef6fb", roughness: 0.92, metalness: 0.02 }),
      );
      snow.rotation.x = -Math.PI / 2;
      snow.position.set(0, -2.4, -90);
      this.root.add(snow);
    }

    this.port = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.78, 0.78, 0.24, 22),
      new THREE.MeshStandardMaterial({ color: "#1a1f28", emissive: "#ffbf4a", emissiveIntensity: 1.8, toneMapped: false }),
    );
    core.name = "core";
    core.rotation.x = Math.PI / 2;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.98, 0.08, 8, 24),
      new THREE.MeshStandardMaterial({ color: "#ffbf4a", emissive: "#ffbf4a", emissiveIntensity: 1.5, toneMapped: false }),
    );
    const glow = new THREE.PointLight("#ffbf4a", 1.2, 12);
    glow.name = "glow";
    this.port.add(core, ring, glow);
    if (game.mode === "hoth") {
      this.port.clear();
      const hull = new THREE.MeshStandardMaterial({ color: "#c5ced6", metalness: 0.35, roughness: 0.48 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.6, 3.8), hull);
      body.position.y = 3.3;
      const head = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.85, 1.5), hull);
      head.position.set(0, 3.4, 2.5);
      this.port.add(body, head);
      for (const x of [-0.95, 0.95]) {
        for (const z of [-1.15, 1.15]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.34, 3.2, 0.34), hull);
          leg.name = "leg";
          leg.position.set(x, 1.5, z);
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(0.42, 0.06, 8, 18),
            new THREE.MeshStandardMaterial({ color: "#ffe08a", emissive: "#ffbf4a", emissiveIntensity: 1.8, toneMapped: false }),
          );
          ring.name = "leg-ring";
          ring.rotation.x = Math.PI / 2;
          ring.position.set(x, 0.7, z);
          this.port.add(leg, ring);
        }
      }
      const wraps = new THREE.Group();
      wraps.name = "cable-wraps";
      this.port.add(wraps);
    }
    this.root.add(this.port);
    if (game.mode === "hoth") {
      this.root.remove(this.player);
      this.player = createSnowspeeder();
    } else if (game.mode === "falcon") {
      this.root.remove(this.player);
      this.player = createFalcon();
      this.player.scale.setScalar(0.72);
    }
    this.root.add(this.player);

    const trenchLight = new THREE.PointLight("#cfe0ff", 1.15, 32);
    trenchLight.position.set(0, 4.2, -10);
    this.root.add(trenchLight);
    void game;
  }
}

function createSnowspeeder(): THREE.Group {
  const ship = new THREE.Group();
  const hull = new THREE.MeshStandardMaterial({ color: "#e7eef4", metalness: 0.28, roughness: 0.42 });
  const dark = new THREE.MeshStandardMaterial({ color: "#6d7c8c", metalness: 0.35, roughness: 0.4 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.28, 1.8), hull);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.7, 8), hull);
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = -1.15;
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshStandardMaterial({ color: "#8fd0ff", transparent: true, opacity: 0.8 }));
  canopy.position.set(0, 0.18, -0.15);
  ship.add(body, nose, canopy);
  for (const x of [-0.85, 0.85]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 0.38), hull);
    wing.position.set(x, 0, 0.15);
    const skid = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.3), dark);
    skid.position.set(x, -0.22, 0.1);
    ship.add(wing, skid);
  }
  return ship;
}
