import * as THREE from "three";
import type { TrenchRun } from "../game/trench";
import { createTie, createTurret, createXWing, disposeObject } from "./models";
import { makePanelMaps, makeStarTexture } from "./textures";

export class TrenchRenderer {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(62, 1, 0.1, 220);
  private root = new THREE.Group();
  private player = createXWing();
  private wingmen: THREE.Group[] = [];
  private foes = new Map<object, THREE.Group>();
  private bolts = new Map<object, THREE.Mesh>();
  private sparks: THREE.Mesh[] = [];
  private trench: THREE.Group | null = null;
  private port: THREE.Mesh | null = null;
  private textures: THREE.Texture[] = [];
  private boltGeo = new THREE.CapsuleGeometry(0.05, 0.45, 3, 6);
  private built = false;
  private scroll = 0;

  constructor() {
    this.scene.add(this.root);
    this.scene.background = new THREE.Color("#070b16");
    this.scene.fog = new THREE.Fog("#070b16", 55, 170);
  }

  resize(w: number, h: number): void {
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  sync(game: TrenchRun, dt: number): void {
    if (!this.built) this.build(game);
    this.scroll += game.speed * dt * 0.35;
    if (this.trench) {
      this.trench.position.z = (this.scroll % 8) - 4;
    }

    this.player.position.set(game.x, game.y + 0.15, 2.4);
    this.player.rotation.z = THREE.MathUtils.clamp(-game.vx * 0.08, -0.55, 0.55);
    this.player.rotation.x = THREE.MathUtils.clamp(game.vy * 0.06, -0.35, 0.35);

    while (this.wingmen.length < game.wingmen.length) {
      const wing = createXWing();
      wing.scale.setScalar(0.82);
      this.root.add(wing);
      this.wingmen.push(wing);
    }
    game.wingmen.forEach((w, i) => {
      const mesh = this.wingmen[i]!;
      mesh.position.set(game.x + w.x, game.y + w.y, 3.4);
      mesh.rotation.z = this.player.rotation.z * 0.7;
    });

    const seen = new Set<object>();
    for (const foe of game.foes) {
      seen.add(foe);
      let mesh = this.foes.get(foe);
      if (!mesh) {
        mesh = foe.kind === "turret" ? createTurret() : createTie(foe.kind === "vader");
        mesh.scale.setScalar(foe.kind === "turret" ? 1.7 : foe.kind === "vader" ? 2.4 : 2.1);
        this.root.add(mesh);
        this.foes.set(foe, mesh);
      }
      mesh.position.set(foe.x, foe.y, -foe.z);
      if (foe.kind !== "turret") mesh.rotation.y = Math.sin(game.time * 1.4 + foe.z) * 0.2;
    }
    for (const [foe, mesh] of this.foes) {
      if (!seen.has(foe)) {
        this.root.remove(mesh);
        disposeObject(mesh);
        this.foes.delete(foe);
      }
    }

    const liveBolts = new Set<object>(game.bolts);
    for (const bolt of game.bolts) {
      let mesh = this.bolts.get(bolt);
      if (!mesh) {
        const color = bolt.torpedo ? "#ffe08a" : bolt.team === "rebel" ? "#ff4d5a" : "#39ff7a";
        mesh = new THREE.Mesh(
          this.boltGeo,
          new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 2.2 }),
        );
        if (bolt.torpedo) mesh.scale.set(1.6, 1.8, 1.6);
        this.root.add(mesh);
        this.bolts.set(bolt, mesh);
      }
      mesh.position.set(bolt.x, bolt.y, -bolt.z);
    }
    for (const [bolt, mesh] of this.bolts) {
      if (!liveBolts.has(bolt)) {
        this.root.remove(mesh);
        (mesh.material as THREE.Material).dispose();
        this.bolts.delete(bolt);
      }
    }

    for (const spark of this.sparks) {
      this.root.remove(spark);
      (spark.material as THREE.Material).dispose();
    }
    this.sparks = [];
    for (const s of game.sparks) {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.12, 6, 6),
        new THREE.MeshStandardMaterial({ color: s.color, emissive: s.color, emissiveIntensity: 1.8 }),
      );
      mesh.position.set(s.x, s.y, -s.z);
      this.root.add(mesh);
      this.sparks.push(mesh);
    }

    if (this.port) {
      const z = Math.max(18, Math.min(120, game.distance / 160));
      this.port.position.set(0, 0.2, -z);
      const mat = this.port.material as THREE.MeshStandardMaterial;
      mat.emissive.set(game.locked ? "#ff5a4a" : "#ffbf4a");
      mat.emissiveIntensity = game.locked ? 2.2 : 1.1;
      if (game.won) this.port.scale.setScalar(1.6);
    }

    this.camera.position.set(game.x * 0.35, game.y * 0.25 + 1.15, 5.4);
    this.camera.lookAt(game.x * 0.2, game.y * 0.15 - 0.2, -10);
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
    ctx.fillStyle = "#5dff8a";
    ctx.beginPath();
    ctx.moveTo(46, 40);
    ctx.lineTo(51, 52);
    ctx.lineTo(41, 52);
    ctx.closePath();
    ctx.fill();
    for (const foe of game.foes) {
      const rx = 46 + (foe.x - game.x) * 8;
      const ry = 46 - foe.z * 0.22;
      ctx.fillStyle = "#ffbf4a";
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
  }

  private build(game: TrenchRun): void {
    this.built = true;
    const maps = makePanelMaps("trench");
    const stars = makeStarTexture();
    this.textures.push(maps.map, maps.roughnessMap, maps.normalMap, stars);
    maps.map.repeat.set(2, 18);
    maps.normalMap.repeat.set(2, 18);
    maps.roughnessMap.repeat.set(2, 18);

    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(160, 24, 16),
      new THREE.MeshBasicMaterial({ map: stars, side: THREE.BackSide }),
    );
    this.root.add(sky);

    const hemi = new THREE.HemisphereLight("#d5e4ff", "#1a120c", 0.7);
    const sun = new THREE.DirectionalLight("#fff1d2", 1.45);
    sun.position.set(6, 10, 4);
    this.root.add(hemi, sun);

    const wallMat = new THREE.MeshStandardMaterial({
      map: maps.map,
      roughnessMap: maps.roughnessMap,
      normalMap: maps.normalMap,
      metalness: 0.62,
      roughness: 0.4,
      color: "#b7c2d0",
    });
    const floorMat = wallMat.clone();
    floorMat.color = new THREE.Color("#6d7888");

    this.trench = new THREE.Group();
    const floor = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.4, 180), floorMat);
    floor.position.set(0, -2.6, -80);
    const left = new THREE.Mesh(new THREE.BoxGeometry(0.7, 7.2, 180), wallMat);
    left.position.set(-4.2, 0.8, -80);
    const right = new THREE.Mesh(new THREE.BoxGeometry(0.7, 7.2, 180), wallMat);
    right.position.set(4.2, 0.8, -80);
    this.trench.add(floor, left, right);
    const greebleMat = new THREE.MeshStandardMaterial({ color: "#6d7888", metalness: 0.5, roughness: 0.4 });
    for (let z = -6; z > -170; z -= 6) {
      const boxL = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.7, 1.4), greebleMat);
      boxL.position.set(-3.7, -0.4 + ((Math.abs(z) / 6) % 3) * 0.5, z);
      const boxR = boxL.clone();
      boxR.position.x = 3.7;
      this.trench.add(boxL, boxR);
    }

    const stripMat = new THREE.MeshStandardMaterial({ color: "#dfe7f5", emissive: "#cfe0ff", emissiveIntensity: 1.4 });
    for (let z = -8; z > -160; z -= 8) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.4, 0.08), stripMat);
      l.position.set(-3.8, 1.1, z);
      const r = l.clone();
      r.position.x = 3.8;
      this.trench.add(l, r);
    }
    this.root.add(this.trench);

    this.port = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.55, 0.18, 20),
      new THREE.MeshStandardMaterial({ color: "#1a1f28", emissive: "#ffbf4a", emissiveIntensity: 1.1 }),
    );
    this.port.rotation.x = Math.PI / 2;
    this.root.add(this.port);
    this.root.add(this.player);

    const engineLight = new THREE.PointLight("#7ad0ff", 0.6, 20);
    engineLight.position.set(0, 2, 4);
    this.root.add(engineLight);
    void game;
  }
}
