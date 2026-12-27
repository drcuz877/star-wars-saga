import * as THREE from "three";
import type { GroundMission } from "../game/ground";
import type { Actor, Fx, Shot } from "../game/ground";
import { makeSignTexture, makeStarTexture } from "./textures";
import { createFalcon, createTie, disposeObject } from "./models";
import { createSpriteRig, loadArtTexture, preloadCombatArt, type SpriteRig } from "./art";

interface LiveActor {
  rig: SpriteRig;
  lastX: number;
  lastY: number;
  swing: number;
  down: boolean;
}

export class GroundRenderer {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private root = new THREE.Group();
  private actors = new Map<string, LiveActor>();
  private shots = new Map<number, THREE.Mesh>();
  private shotPool: THREE.Mesh[] = [];
  private fxPool = new Map<number, THREE.Object3D>();
  private fxFree = new Map<string, THREE.Object3D[]>();
  private smokePool: THREE.Mesh[] = [];
  private sensePool: THREE.Mesh[] = [];
  private slashGeo = new THREE.TorusGeometry(1.22, 0.075, 8, 22, Math.PI * 1.05);
  private slashGlowGeo = new THREE.TorusGeometry(1.22, 0.16, 6, 18, Math.PI * 1.05);
  private beamGeo = new THREE.CylinderGeometry(0.07, 0.07, 1, 6);
  private sparkBurstGeo = new THREE.SphereGeometry(0.07, 6, 6);
  private terminals: THREE.Mesh[] = [];
  private doors: THREE.Mesh[] = [];
  private textures: THREE.Texture[] = [];
  private focus = new THREE.Vector3();
  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private builtAct: 1 | 2 | 3 | 0 = 0;
  private builtEpisode: "ep4" | "ep5" | "ep6" | "" = "";
  private boltGeo = new THREE.CapsuleGeometry(0.055, 0.32, 3, 6);
  private smokeGeo = new THREE.SphereGeometry(1.3, 10, 8);
  private followLight: THREE.PointLight | null = null;
  private sun: THREE.DirectionalLight | null = null;
  private placard: THREE.Mesh | null = null;
  private wallSigns: THREE.Mesh[] = [];
  private walls: { mesh: THREE.InstancedMesh; index: number; x: number; y: number; cutaway: boolean; h: number; hidden: boolean }[] = [];
  private strips: { mesh: THREE.InstancedMesh; index: number; x: number; y: number; sy: number; hidden: boolean }[] = [];
  private wallDummy = new THREE.Object3D();
  private waypoint: THREE.Group | null = null;
  private lockRing: THREE.Mesh | null = null;
  private highlightRing: THREE.Mesh | null = null;
  private viewW = 1280;
  private viewH = 800;
  private artFloor: THREE.Texture | null = null;
  private artWall: THREE.Texture | null = null;
  private artReady: Promise<void>;

  constructor(episode: "ep4" | "ep5" | "ep6" = "ep4", act: 1 | 2 | 3 = 1) {
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 140);
    this.scene.add(this.root);
    const theme = episode === "ep6" ? (act === 1 ? "tatooine" : act === 2 ? "endor" : "throne") : episode === "ep5" ? (act === 1 ? "hoth" : act === 2 ? "bespin" : "carbon") : "ds";
    const bg = theme === "hoth" ? "#d7e6f2" : theme === "bespin" ? "#f4efe4" : theme === "carbon" ? "#1a120c" : theme === "tatooine" ? "#e2b56a" : theme === "endor" ? "#1d3a24" : theme === "throne" ? "#12080c" : "#070b12";
    this.scene.background = new THREE.Color(bg);
    this.scene.fog = new THREE.Fog(bg, theme === "hoth" || theme === "endor" ? 28 : 36, theme === "hoth" ? 78 : 96);
    const floorFile = theme === "ds" ? "ds_floor" : `${theme}_floor`;
    const wallFile = theme === "ds" ? "ds_wall" : `${theme}_wall`;
    this.artReady = Promise.all([
      loadArtTexture(`./art/textures/${floorFile}.png`, true),
      loadArtTexture(`./art/textures/${wallFile}.png`, true),
      preloadCombatArt(),
    ]).then(([floor, wall]) => {
      floor.repeat.set(8, 8);
      wall.repeat.set(2, 3);
      this.artFloor = floor;
      this.artWall = wall;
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

  snapToHero(game: GroundMission): void {
    const hero = game.actors.find((a) => a.id === `p${game.localHero || game.active}`) ?? game.actors[0];
    if (!hero) return;
    this.focus.set(hero.x, 0.55, hero.y);
  }

  resize(w: number, h: number): void {
    this.viewW = w;
    this.viewH = h;
    this.camera.aspect = w / Math.max(1, h);
    const portrait = w < h;
    const compact = Math.min(w, h) <= 500 || w <= 900;
    this.camera.fov = portrait ? 68 : compact ? 58 : 42;
    this.camera.far = 180;
    this.camera.updateProjectionMatrix();
  }

  aim(sx: number, sy: number, viewW: number, viewH: number): { x: number; y: number } {
    const ndc = new THREE.Vector2((sx / viewW) * 2 - 1, -(sy / viewH) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    const ok = this.raycaster.ray.intersectPlane(this.groundPlane, hit);
    if (!ok) return { x: this.focus.x, y: this.focus.z };
    return { x: hit.x, y: hit.z };
  }

  move(mx: number, my: number): { x: number; y: number } {
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() < 0.001) forward.set(0, 0, -1);
    forward.normalize();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const x = right.x * mx + forward.x * -my;
    const y = right.z * mx + forward.z * -my;
    const len = Math.hypot(x, y) || 1;
    return { x: x / len, y: y / len };
  }

  sync(game: GroundMission, dt: number): void {
    if (this.builtAct !== game.act || this.builtEpisode !== game.episode) {
      if (!this.artFloor || !this.artWall) {
        void this.artReady.then(() => {
          if (this.builtAct !== game.act || this.builtEpisode !== game.episode) this.build(game);
        });
        return;
      }
      this.build(game);
    }
    const hero = game.actors.find((a) => a.id === `p${game.localHero || game.active}`) ?? game.actors[0];
    if (hero) {
      const hx = Math.max(1.2, Math.min(game.w - 1.2, hero.x));
      const hy = Math.max(1.2, Math.min(game.h - 1.2, hero.y));
      const target = new THREE.Vector3(hx, 0.7, hy);
      if (this.focus.lengthSq() < 0.001 || this.focus.distanceTo(target) > 3.2) this.focus.copy(target);
      else this.focus.lerp(target, Math.min(1, dt * 14));
    }
    const portrait = this.camera.aspect < 0.85;
    const compact = Math.min(this.viewW, this.viewH) <= 500 || this.viewW <= 900;
    const nearSouth = hero ? hero.y > (game.h - 4.2) : false;
    const dist = (portrait ? 11.4 : compact ? 9.4 : 6.6) + (nearSouth ? 1.4 : 0);
    const height = (portrait ? 9.8 : compact ? 8.8 : 8.4) + (nearSouth ? 1.6 : 0);
    const cam = new THREE.Vector3(this.focus.x + dist, height, this.focus.z + dist * 0.92);
    this.camera.position.copy(cam);
    this.camera.lookAt(this.focus.x, 1.05, this.focus.z);
    this.camera.updateMatrixWorld();
    this.fadeOccludingWalls(hero);
    this.syncGuides(game);
    if (this.placard) {
      const portrait = this.camera.aspect < 0.85;
      const short = this.camera.aspect > 1.9;
      const detention = this.builtAct === 2;
      this.placard.visible = !detention || portrait;
      if (detention) {
        this.placard.position.set(this.focus.x - 1.15, 1.95, this.focus.z - 3.3);
      } else {
        this.placard.position.set(
          this.focus.x + (portrait ? -2.4 : short ? 3.4 : -3.6),
          portrait ? 1.65 : short ? 1.85 : 2.55,
          this.focus.z - (portrait ? 4.4 : short ? 2.6 : 2.4),
        );
      }
      this.placard.lookAt(this.camera.position);
    }
    const hideWallSigns = this.builtAct === 2 && this.camera.aspect < 0.85;
    for (const sign of this.wallSigns) sign.visible = !hideWallSigns;
    if (this.sun) {
      this.sun.position.set(this.focus.x + 10, 16, this.focus.z + 8);
      this.sun.target.position.set(this.focus.x, 0, this.focus.z);
      this.sun.target.updateMatrixWorld();
    }
    if (!this.followLight) {
      this.followLight = new THREE.PointLight("#fff1d2", 1.15, 11);
      this.root.add(this.followLight);
    }
    this.followLight.position.set(this.focus.x + 1.2, 3.4, this.focus.z + 1.4);

    const seen = new Set<string>();
    for (const actor of game.actors) {
      if (actor.kind === "hero" && !actor.onField) continue;
      seen.add(actor.id);
      let live = this.actors.get(actor.id);
      if (!live) {
        live = { rig: this.makeRig(actor), lastX: actor.x, lastY: actor.y, swing: 0, down: actor.down };
        this.root.add(live.rig.root);
        this.actors.set(actor.id, live);
      }
      this.pose(live, actor, game.time, dt);
    }
    for (const [id, live] of this.actors) {
      if (!seen.has(id)) {
        this.root.remove(live.rig.root);
        disposeObject(live.rig.root);
        this.actors.delete(id);
      }
    }

    this.syncShots(game.shots);
    this.syncFx(game);
    this.syncObjectives(game);
  }

  debugMeshStats(): { shots: number; fx: number; pooledShots: number } {
    return { shots: this.shots.size, fx: this.fxPool.size, pooledShots: this.shotPool.length };
  }

  dispose(): void {
    this.clearRoot();
    this.builtAct = 0;
    this.builtEpisode = "";
  }

  private addSign(text: string, x: number, y: number, z: number, rotY: number, w: number, color?: string, wall = true): THREE.Mesh {
    const tex = makeSignTexture(text, color);
    this.textures.push(tex);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(w, Math.max(0.72, w * 0.18)),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, toneMapped: false }),
    );
    sign.position.set(x, y, z);
    sign.rotation.y = rotY;
    this.root.add(sign);
    if (wall) this.wallSigns.push(sign);
    return sign;
  }

  private build(game: GroundMission): void {
    this.clearRoot();
    this.builtAct = game.act;
    this.builtEpisode = game.episode;
    const floorMap = this.artFloor!.clone();
    const wallMap = this.artWall!.clone();
    floorMap.repeat.set(Math.max(4, game.w / 4), Math.max(4, game.h / 4));
    wallMap.repeat.set(1.4, game.act === 2 ? 1.6 : 2.4);
    floorMap.needsUpdate = true;
    wallMap.needsUpdate = true;
    this.textures.push(floorMap, wallMap);

    const floorMat = new THREE.MeshStandardMaterial({
      map: floorMap,
      metalness: 0.62,
      roughness: 0.34,
      color: game.episode === "ep6" ? (game.act === 1 ? "#f0d2a0" : game.act === 2 ? "#d7efd4" : "#d8c8d4") : game.episode === "ep5" ? (game.act === 1 ? "#f4fbff" : game.act === 2 ? "#fff6e4" : "#c8b8a4") : game.act === 2 ? "#c5d4e8" : "#d5e2f2",
    });
    const grateMat = new THREE.MeshStandardMaterial({
      map: floorMap,
      metalness: 0.74,
      roughness: 0.28,
      color: "#9eb0c4",
    });
    const wallMat = new THREE.MeshStandardMaterial({
      map: wallMap,
      metalness: 0.66,
      roughness: 0.3,
      color: game.act === 2 ? "#d5e2f2" : "#e4eefc",
    });

    const hemi = new THREE.HemisphereLight(
      game.episode === "ep6" && game.act === 3 ? "#8eb4ff" : game.episode === "ep6" && game.act === 1 ? "#ffe2a8" : game.episode === "ep6" ? "#d8f0c8" : game.episode === "ep5" && game.act === 3 ? "#ffb070" : game.episode === "ep5" && game.act === 2 ? "#fff1d2" : "#c9dcff",
      game.episode === "ep6" && game.act === 3 ? "#3a1018" : game.episode === "ep5" && game.act === 3 ? "#3a2418" : "#1a2433",
      1.15,
    );
    const sun = new THREE.DirectionalLight(game.episode === "ep6" && game.act === 1 ? "#ffd089" : game.episode === "ep6" && game.act === 3 ? "#c9d8ff" : game.episode === "ep5" && game.act === 3 ? "#ffc48a" : "#d7e7ff", 1.55);
    sun.position.set(12, 16, 10);
    sun.castShadow = false;
    sun.shadow.mapSize.set(512, 512);
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.035;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 48;
    sun.shadow.camera.left = -18;
    sun.shadow.camera.right = 18;
    sun.shadow.camera.top = 18;
    sun.shadow.camera.bottom = -18;
    this.sun = sun;
    this.root.add(hemi, sun, sun.target);

    const floorGeo = new THREE.BoxGeometry(1, 0.12, 1);
    const wallH = game.act === 2 ? 3.2 : 4.4;
    const cutawayH = 1.15;
    const wallGeo = new THREE.BoxGeometry(1, wallH, 1);
    const cutawayGeo = new THREE.BoxGeometry(1, cutawayH, 1);
    const cutawayMat = wallMat.clone();
    cutawayMat.transparent = true;
    cutawayMat.opacity = 0.55;
    const crateGeo = new THREE.BoxGeometry(0.78, 0.7, 0.78);
    const stripH = game.act === 2 ? 2.4 : 3.2;
    const stripGeoX = new THREE.BoxGeometry(0.08, stripH, 0.62);
    const stripGeoZ = new THREE.BoxGeometry(0.62, stripH, 0.08);
    const stripMat = new THREE.MeshStandardMaterial({ color: "#d5e8ff", emissive: "#b9d7ff", emissiveIntensity: 0.85 });
    let floors = 0;
    let grates = 0;
    let fullWalls = 0;
    let cutWalls = 0;
    let stripX = 0;
    let stripZ = 0;
    for (let y = 0; y < game.h; y++) {
      for (let x = 0; x < game.w; x++) {
        const t = game.map[y]![x]!;
        if (t === 5) grates++;
        else if (t !== 1) floors++;
        if (t !== 1) continue;
        const cutaway = y >= game.h - 2 || x >= game.w - 2;
        if (cutaway) cutWalls++;
        else fullWalls++;
        const dirs: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (const [dx, dy] of dirs) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= game.w || ny >= game.h) continue;
          if (game.map[ny]![nx] === 1) continue;
          if ((x + y) % 2 !== 0) continue;
          if (game.act === 2 && y <= 1 && x >= 2 && x <= 8) continue;
          if (game.act === 1 && x === 0 && y >= 16 && y <= 20) continue;
          if (dx !== 0) stripX++;
          else stripZ++;
        }
      }
    }
    const wallMesh = new THREE.InstancedMesh(wallGeo, wallMat, Math.max(1, fullWalls));
    const cutMesh = new THREE.InstancedMesh(cutawayGeo, cutawayMat, Math.max(1, cutWalls));
    const stripMeshX = new THREE.InstancedMesh(stripGeoX, stripMat, Math.max(1, stripX));
    const stripMeshZ = new THREE.InstancedMesh(stripGeoZ, stripMat, Math.max(1, stripZ));
    wallMesh.castShadow = true;
    wallMesh.receiveShadow = true;
    let wi = 0;
    let ci = 0;
    let sxi = 0;
    let szi = 0;
    const floorMesh = new THREE.InstancedMesh(floorGeo, floorMat, Math.max(1, floors));
    const grateMesh = new THREE.InstancedMesh(floorGeo, grateMat, Math.max(1, grates));
    floorMesh.receiveShadow = true;
    grateMesh.receiveShadow = true;
    const dummy = new THREE.Object3D();
    let fi = 0;
    let gi = 0;
    for (let y = 0; y < game.h; y++) {
      for (let x = 0; x < game.w; x++) {
        const t = game.map[y]![x]!;
        dummy.position.set(x + 0.5, 0, y + 0.5);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        if (t === 1) {
          const cutaway = y >= game.h - 2 || x >= game.w - 2;
          const h = cutaway ? cutawayH : wallH;
          dummy.position.set(x + 0.5, h / 2, y + 0.5);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          if (cutaway) {
            cutMesh.setMatrixAt(ci, dummy.matrix);
            this.walls.push({ mesh: cutMesh, index: ci, x, y, cutaway, h, hidden: false });
            ci++;
          } else {
            wallMesh.setMatrixAt(wi, dummy.matrix);
            this.walls.push({ mesh: wallMesh, index: wi, x, y, cutaway, h, hidden: false });
            wi++;
          }
          const dirs: [number, number][] = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ];
          for (const [dx, dy] of dirs) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= game.w || ny >= game.h) continue;
            if (game.map[ny]![nx] === 1) continue;
            if ((x + y) % 2 !== 0) continue;
            if (game.act === 2 && y <= 1 && x >= 2 && x <= 8) continue;
            if (game.act === 1 && x === 0 && y >= 16 && y <= 20) continue;
            const sx = x + 0.5 + dx * 0.54;
            const sz = y + 0.5 + dy * 0.54;
            dummy.position.set(sx, stripH * 0.52, sz);
            dummy.updateMatrix();
            if (dx !== 0) {
              stripMeshX.setMatrixAt(sxi, dummy.matrix);
              this.strips.push({ mesh: stripMeshX, index: sxi, x: sx, y: sz, sy: stripH * 0.52, hidden: false });
              sxi++;
            } else {
              stripMeshZ.setMatrixAt(szi, dummy.matrix);
              this.strips.push({ mesh: stripMeshZ, index: szi, x: sx, y: sz, sy: stripH * 0.52, hidden: false });
              szi++;
            }
          }
        } else if (t === 5) {
          grateMesh.setMatrixAt(gi++, dummy.matrix);
        } else {
          floorMesh.setMatrixAt(fi++, dummy.matrix);
        }
        if (t === 2) {
          const crate = new THREE.Mesh(
            crateGeo,
            new THREE.MeshStandardMaterial({ color: "#7f8b9c", metalness: 0.45, roughness: 0.42 }),
          );
          crate.position.set(x + 0.5, 0.4, y + 0.5);
          crate.castShadow = true;
          this.root.add(crate);
          const band = new THREE.Mesh(
            new THREE.BoxGeometry(0.82, 0.08, 0.82),
            new THREE.MeshStandardMaterial({ color: "#c9a227", metalness: 0.4, roughness: 0.4 }),
          );
          band.position.set(x + 0.5, 0.4, y + 0.5);
          this.root.add(band);
        }
        if (t === 3) {
          const term = new THREE.Mesh(
            new THREE.BoxGeometry(0.58, 1.15, 0.42),
            new THREE.MeshStandardMaterial({
              color: "#12384a",
              emissive: "#1d6f99",
              emissiveIntensity: 0.95,
              metalness: 0.42,
              roughness: 0.32,
            }),
          );
          term.position.set(x + 0.5, 0.62, y + 0.5);
          term.castShadow = true;
          this.root.add(term);
          this.terminals.push(term);
          const screen = new THREE.Mesh(
            new THREE.PlaneGeometry(0.38, 0.28),
            new THREE.MeshStandardMaterial({ color: "#7ee7ff", emissive: "#3ec6ff", emissiveIntensity: 1.6 }),
          );
          screen.position.set(x + 0.5, 0.95, y + 0.72);
          this.root.add(screen);
        }
        if (t === 4) {
          const door = new THREE.Mesh(
            new THREE.BoxGeometry(0.22, 2.3, 0.95),
            new THREE.MeshStandardMaterial({
              color: "#5a3040",
              emissive: "#7a2030",
              emissiveIntensity: 0.55,
              metalness: 0.55,
              roughness: 0.32,
            }),
          );
          door.position.set(x + 0.5, 1.15, y + 0.5);
          door.userData.tx = x;
          door.userData.ty = y;
          this.root.add(door);
          this.doors.push(door);
        }
        if (t === 6) {
          const cell = new THREE.Mesh(
            new THREE.BoxGeometry(0.95, 1.9, 0.95),
            new THREE.MeshStandardMaterial({
              color: "#3a2030",
              emissive: "#ff6b7a",
              emissiveIntensity: 0.35,
              transparent: true,
              opacity: 0.5,
            }),
          );
          cell.position.set(x + 0.5, 0.95, y + 0.5);
          this.root.add(cell);
        }
      }
    }
    floorMesh.count = fi;
    grateMesh.count = gi;
    wallMesh.count = wi;
    cutMesh.count = ci;
    stripMeshX.count = sxi;
    stripMeshZ.count = szi;
    wallMesh.instanceMatrix.needsUpdate = true;
    cutMesh.instanceMatrix.needsUpdate = true;
    stripMeshX.instanceMatrix.needsUpdate = true;
    stripMeshZ.instanceMatrix.needsUpdate = true;
    this.root.add(floorMesh, grateMesh, wallMesh, cutMesh, stripMeshX, stripMeshZ);

    const under = new THREE.Mesh(new THREE.PlaneGeometry(game.w + 28, game.h + 28), floorMat);
    under.rotation.x = -Math.PI / 2;
    under.position.set(game.w / 2, -0.08, game.h / 2);
    under.receiveShadow = true;
    this.root.add(under);

    if (game.episode === "ep6") {
      const label = game.act === 1 ? "JABBA'S PALACE" : game.act === 2 ? "ENDOR" : "THRONE ROOM";
      this.placard = this.addSign(label, game.act === 1 ? 6.5 : 4.2, 2.4, game.act === 1 ? 12.5 : 5.4, 0, 3.1, undefined, false);
    } else if (game.episode === "ep5") {
      const label = game.act === 1 ? "ECHO BASE" : game.act === 2 ? "CLOUD CITY" : "CARBON CHAMBER";
      this.placard = this.addSign(label, game.act === 1 ? 6.5 : 4.2, 2.4, game.act === 1 ? 12.5 : 5.4, 0, 3.1, undefined, false);
    } else if (game.act === 2) {
      this.addSign("DETENTION BLOCK AA-23", 3.8, 2.42, 2.1, 0, 3.7);
      this.addSign("AA-23 AUTHORIZED ONLY", 0.58, 2.28, 7.2, Math.PI / 2, 3.2, "#f5d76e");
      this.placard = this.addSign("DETENTION BLOCK AA-23", 4.2, 2.2, 5.4, 0, 2.35, undefined, false);
    } else {
      this.placard = this.addSign("HANGAR BAY 327", 6.5, 2.7, 12.5, 0, 3.4, undefined, false);
      const stars = makeStarTexture();
      this.textures.push(stars);
      const mouth = new THREE.Mesh(
        new THREE.PlaneGeometry(10, 3.4),
        new THREE.MeshBasicMaterial({ map: stars }),
      );
      mouth.position.set(18, 2.2, 0.52);
      this.root.add(mouth);
      const falcon = createFalcon();
      falcon.position.set(8.2, 0.05, 16.6);
      falcon.rotation.y = 1.05;
      falcon.scale.setScalar(0.92);
      this.root.add(falcon);
      const tieA = createTie(false);
      tieA.scale.setScalar(1.35);
      tieA.position.set(20, 1.15, 10);
      tieA.rotation.y = 0.4;
      this.root.add(tieA);
      const tieB = createTie(false);
      tieB.scale.setScalar(1.25);
      tieB.position.set(18.4, 1.15, 20.2);
      tieB.rotation.y = -0.8;
      this.root.add(tieB);
      const pad = new THREE.Mesh(
        new THREE.RingGeometry(2.4, 2.7, 32),
        new THREE.MeshStandardMaterial({ color: "#d4af37", emissive: "#8a7020", emissiveIntensity: 0.35, side: THREE.DoubleSide }),
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(8.2, 0.08, 16.6);
      this.root.add(pad);
    }

    if (game.act === 1) {
      const ceiling = new THREE.Mesh(
        new THREE.PlaneGeometry(game.w - 1.2, game.h - 1.2),
        new THREE.MeshStandardMaterial({ color: "#1a2230", metalness: 0.4, roughness: 0.55, side: THREE.DoubleSide }),
      );
      ceiling.rotation.x = Math.PI / 2;
      ceiling.position.set(game.w / 2, 10.1, game.h / 2);
      this.root.add(ceiling);
      for (let i = 0; i < 5; i++) {
        const panel = new THREE.Mesh(
          new THREE.BoxGeometry(2.4, 0.08, 0.42),
          new THREE.MeshStandardMaterial({ color: "#f4f8ff", emissive: "#dce8ff", emissiveIntensity: 2.4 }),
        );
        panel.position.set(6 + i * 6, 9.85, 8 + (i % 2) * 8);
        this.root.add(panel);
      }
    }

  }

  private makeRig(actor: Actor): SpriteRig {
    const pending = createSpriteRig(actor.kind, actor.charId);
    const placeholder: SpriteRig = {
      root: new THREE.Group(),
      sprite: new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, opacity: 0 })),
      shadow: new THREE.Mesh(),
      height: 1.8,
    };
    placeholder.root.userData.pending = pending;
    return placeholder;
  }

  private pose(live: LiveActor, actor: Actor, time: number, dt: number): void {
    const pending = live.rig.root.userData.pending as Promise<SpriteRig> | undefined;
    if (pending) {
      live.rig.root.userData.pending = undefined;
      void pending.then((rig) => {
        this.root.remove(live.rig.root);
        disposeObject(live.rig.root);
        live.rig = rig;
        this.root.add(rig.root);
      }).catch((err) => {
        console.error(err);
      });
      return;
    }
    const moving = Math.hypot(actor.x - live.lastX, actor.y - live.lastY) > 0.01;
    live.lastX = actor.x;
    live.lastY = actor.y;
    live.rig.root.position.set(actor.x, 0, actor.y);
    const faceLeft = Math.cos(actor.facing) * this.camera.matrixWorld.elements[0]! + Math.sin(actor.facing) * this.camera.matrixWorld.elements[8]! < 0;
    const flip = faceLeft ? -1 : 1;
    live.rig.sprite.scale.set(live.rig.height * flip, live.rig.height, 1);
    const bob = moving ? Math.sin(time * 10) * 0.06 : Math.sin(time * 2) * 0.02;
    if (actor.attackCd > 0.16) live.swing = 0.26;
    live.swing = Math.max(0, live.swing - dt);
    const swingT = live.swing > 0 ? live.swing / 0.26 : 0;
    const lunge = swingT * 0.34;
    live.rig.sprite.position.set(Math.cos(actor.facing) * lunge, 0.02 + bob + swingT * 0.08, Math.sin(actor.facing) * lunge);
    live.rig.sprite.material.rotation = live.swing > 0 ? (0.55 - swingT) * 0.7 * flip : moving ? Math.sin(time * 10) * 0.06 * flip : 0;
    const mat = live.rig.sprite.material;
    mat.color.set(live.swing > 0 ? "#d9f6ff" : "#ffffff");
    mat.opacity = actor.down ? Math.max(0.05, (actor.fade ?? 1.2) / 1.2) * 0.45 : 1;
    live.rig.shadow.scale.setScalar(actor.down ? 0.7 : 1);
    live.down = actor.down;
  }

  private syncShots(shots: Shot[]): void {
    const live = new Set<number>();
    for (const shot of shots) {
      live.add(shot.id);
      let bolt = this.shots.get(shot.id);
      if (!bolt) {
        bolt = this.shotPool.pop() ?? new THREE.Mesh(
          this.boltGeo,
          new THREE.MeshStandardMaterial({ color: shot.color, emissive: shot.color, emissiveIntensity: 2.6, roughness: 0.25 }),
        );
        const mat = bolt.material as THREE.MeshStandardMaterial;
        mat.color.set(shot.color);
        mat.emissive.set(shot.color);
        bolt.visible = true;
        this.root.add(bolt);
        this.shots.set(shot.id, bolt);
      }
      bolt.position.set(shot.x, 0.78, shot.y);
      bolt.lookAt(shot.x + shot.vx, 0.78, shot.y + shot.vy);
    }
    for (const [id, bolt] of this.shots) {
      if (!live.has(id)) {
        bolt.visible = false;
        this.shots.delete(id);
        this.shotPool.push(bolt);
      }
    }
  }

  private syncFx(game: GroundMission): void {
    const live = new Set<number>();
    for (const f of game.fx) {
      live.add(f.id);
      let node = this.fxPool.get(f.id);
      if (!node) {
        node = this.fxFree.get(f.kind)?.pop() ?? this.makeFx(f);
        node.visible = true;
        this.fxPool.set(f.id, node);
        this.root.add(node);
      }
      this.poseFx(node, f);
    }
    for (const [id, node] of this.fxPool) {
      if (live.has(id)) continue;
      node.visible = false;
      this.fxPool.delete(id);
      const kind = String(node.userData.kind ?? "spark");
      const bucket = this.fxFree.get(kind) ?? [];
      bucket.push(node);
      this.fxFree.set(kind, bucket);
    }
    while (this.smokePool.length < game.smoke.length) {
      const puff = new THREE.Mesh(
        this.smokeGeo,
        new THREE.MeshStandardMaterial({ color: "#c5cedb", transparent: true, opacity: 0.28, roughness: 1 }),
      );
      this.root.add(puff);
      this.smokePool.push(puff);
    }
    this.smokePool.forEach((puff, i) => {
      const smoke = game.smoke[i];
      puff.visible = Boolean(smoke);
      if (smoke) puff.position.set(smoke.x, 0.8, smoke.y);
    });
    const senseCount = game.senseT > 0 ? game.terminals.length : 0;
    while (this.sensePool.length < senseCount) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.55, 0.04, 8, 20),
        new THREE.MeshStandardMaterial({ color: "#7ee7ff", emissive: "#7ee7ff", emissiveIntensity: 1.5 }),
      );
      ring.rotation.x = Math.PI / 2;
      this.root.add(ring);
      this.sensePool.push(ring);
    }
    this.sensePool.forEach((ring, i) => {
      const term = game.terminals[i];
      ring.visible = game.senseT > 0 && Boolean(term);
      if (term) ring.position.set(term.x + 0.5, 1.3, term.y + 0.5);
    });
  }

  private makeFx(f: Fx): THREE.Object3D {
    if (f.kind === "slash") {
      const group = new THREE.Group();
      group.userData.kind = "slash";
      const arc = new THREE.Mesh(this.slashGeo, new THREE.MeshBasicMaterial({ color: f.color, transparent: true, opacity: 1, toneMapped: false }));
      const glow = new THREE.Mesh(this.slashGlowGeo, new THREE.MeshBasicMaterial({ color: f.color, transparent: true, opacity: 0.4, toneMapped: false }));
      arc.rotation.x = Math.PI / 2;
      glow.rotation.x = Math.PI / 2;
      group.add(arc, glow);
      return group;
    }
    if (f.kind === "beam") {
      const beam = new THREE.Mesh(this.beamGeo, new THREE.MeshBasicMaterial({ color: f.color, toneMapped: false }));
      beam.userData.kind = "beam";
      return beam;
    }
    const group = new THREE.Group();
    group.userData.kind = f.kind;
    const mat = new THREE.MeshStandardMaterial({ color: f.color, emissive: f.color, emissiveIntensity: 1.8, transparent: true, opacity: 1 });
    for (let i = 0; i < 8; i++) group.add(new THREE.Mesh(this.sparkBurstGeo, mat));
    return group;
  }

  private poseFx(node: THREE.Object3D, f: Fx): void {
    const t = f.max <= 0 ? 0 : f.life / f.max;
    node.position.set(f.x, f.kind === "slash" ? 1.05 : f.kind === "beam" ? 0 : 0.2, f.y);
    if (f.kind === "slash") {
      const arc = node.children[0] as THREE.Mesh;
      const glow = node.children[1] as THREE.Mesh;
      const rot = (f.facing ?? 0) - 0.7 + (1 - t) * 1.35;
      arc.rotation.z = rot;
      glow.rotation.z = rot;
      (arc.material as THREE.MeshBasicMaterial).opacity = 0.35 + t * 0.65;
      (glow.material as THREE.MeshBasicMaterial).color.set(f.color);
      (glow.material as THREE.MeshBasicMaterial).opacity = t * 0.4;
      (arc.material as THREE.MeshBasicMaterial).color.set(f.color);
      return;
    }
    if (f.kind === "beam" && f.tx !== undefined && f.ty !== undefined) {
      const start = new THREE.Vector3(f.x, 0.85, f.y);
      const end = new THREE.Vector3(f.tx, 0.95, f.ty);
      const dir = end.clone().sub(start);
      const len = Math.max(0.05, dir.length());
      node.scale.set(1, len, 1);
      node.position.copy(start).add(end).multiplyScalar(0.5);
      node.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      return;
    }
    node.children.forEach((child, i) => {
      const ang = (i / Math.max(1, node.children.length)) * Math.PI * 2;
      const rad = (1 - t) * (f.kind === "boom" ? 1.6 : 0.75);
      child.position.set(Math.cos(ang) * rad, 0.45 + (1 - t) * 0.7, Math.sin(ang) * rad);
      const mat = (child as THREE.Mesh).material as THREE.MeshStandardMaterial;
      mat.opacity = t;
      mat.color.set(f.color);
      mat.emissive.set(f.color);
    });
  }

  private syncGuides(game: GroundMission): void {
    const guide = game.missionGuide();
    const hero = game.actors.find((a) => a.id === `p${game.localHero || game.active}`) ?? game.actors[0];
    if (!this.waypoint) {
      this.waypoint = new THREE.Group();
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.11, 1.45, 8),
        new THREE.MeshStandardMaterial({ color: "#f5d76e", emissive: "#f5d76e", emissiveIntensity: 1.8 }),
      );
      shaft.rotation.z = Math.PI / 2;
      shaft.position.x = 0.45;
      const head = new THREE.Mesh(
        new THREE.ConeGeometry(0.32, 0.62, 10),
        new THREE.MeshStandardMaterial({ color: "#ffe9a0", emissive: "#f5d76e", emissiveIntensity: 2 }),
      );
      head.rotation.z = -Math.PI / 2;
      head.position.x = 1.35;
      this.waypoint.add(shaft, head);
      this.root.add(this.waypoint);
    }
    if (!this.lockRing) {
      this.lockRing = new THREE.Mesh(
        new THREE.RingGeometry(0.42, 0.58, 28),
        new THREE.MeshBasicMaterial({ color: "#ff5a4a", transparent: true, opacity: 0.9, side: THREE.DoubleSide }),
      );
      this.lockRing.rotation.x = -Math.PI / 2;
      this.root.add(this.lockRing);
    }
    if (!this.highlightRing) {
      this.highlightRing = new THREE.Mesh(
        new THREE.RingGeometry(0.62, 0.82, 28),
        new THREE.MeshBasicMaterial({ color: "#7ee7ff", transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
      );
      this.highlightRing.rotation.x = -Math.PI / 2;
      this.root.add(this.highlightRing);
    }
    if (hero && guide.waypoint) {
      const dx = guide.waypoint.x - hero.x;
      const dy = guide.waypoint.y - hero.y;
      this.waypoint.visible = Math.hypot(dx, dy) > 1.1;
      this.waypoint.position.set(hero.x, 2.85, hero.y);
      this.waypoint.rotation.y = Math.atan2(dx, dy) - Math.PI / 2;
    } else {
      this.waypoint.visible = false;
    }
    const locked = game.actors.find((a) => a.id === game.lockId && !a.down);
    if (locked) {
      this.lockRing.visible = true;
      this.lockRing.position.set(locked.x, 0.08, locked.y);
    } else {
      this.lockRing.visible = false;
    }
    const mark = guide.highlight;
    if (mark) {
      this.highlightRing.visible = true;
      this.highlightRing.position.set(mark.x, 0.07, mark.y);
      const pulse = 0.92 + Math.sin(game.time * 5) * 0.08;
      this.highlightRing.scale.setScalar(pulse);
    } else {
      this.highlightRing.visible = false;
    }
  }

  private syncObjectives(game: GroundMission): void {
    game.terminals.forEach((term, i) => {
      const mesh = this.terminals[i];
      if (!mesh) return;
      const material = mesh.material as THREE.MeshStandardMaterial;
      material.emissive.set(term.done ? "#1f8a55" : "#1d6f99");
      material.color.set(term.done ? "#1f6f4a" : "#12384a");
    });
    for (const door of this.doors) {
      const idx = game.doorIndex(Number(door.userData.tx), Number(door.userData.ty));
      const open = idx >= 0 ? Boolean(game.doorsOpen[idx]) : game.doorOpen;
      const material = door.material as THREE.MeshStandardMaterial;
      material.color.set(open ? "#1d5a3a" : "#5a3040");
      material.emissive.set(open ? "#2f8a55" : "#7a2030");
      door.position.y = open ? 2.4 : 1.15;
    }
  }

  heroView(game: GroundMission, viewW: number, viewH: number): { x: number; y: number; visible: boolean; onScreen: boolean } {
    const hero = game.actors.find((a) => a.id === `p${game.localHero || game.active}`) ?? game.actors[0];
    if (!hero) return { x: 0, y: 0, visible: false, onScreen: false };
    const p = this.project(hero.x, 1.2, hero.y, viewW, viewH);
    const margin = 18;
    return {
      ...p,
      onScreen: p.visible && p.x > margin && p.y > margin && p.x < viewW - margin && p.y < viewH - margin,
    };
  }

  private fadeOccludingWalls(hero: Actor | undefined): void {
    if (!hero) return;
    const cam = this.camera.position;
    const hx = hero.x;
    const hz = hero.y;
    const camHero = Math.hypot(cam.x - hx, cam.z - hz) || 1;
    const heroScreen = this.project(hx, 1.1, hz, this.viewW, this.viewH);
    let wallsDirty = false;
    for (const wall of this.walls) {
      const wx = wall.x + 0.5;
      const wz = wall.y + 0.5;
      const camWall = Math.hypot(cam.x - wx, cam.z - wz);
      const heroWall = Math.hypot(hx - wx, hz - wz);
      const vx = hx - cam.x;
      const vz = hz - cam.z;
      const t = ((wx - cam.x) * vx + (wz - cam.z) * vz) / (camHero * camHero);
      const px = cam.x + vx * t;
      const pz = cam.z + vz * t;
      const lateral = Math.hypot(wx - px, wz - pz);
      const wallScreen = this.project(wx, 1.1, wz, this.viewW, this.viewH);
      const screenDist = Math.hypot(wallScreen.x - heroScreen.x, wallScreen.y - heroScreen.y);
      const southOfHero = wz > hz - 0.35;
      const nearForeground = camWall + 0.15 < camHero && heroWall < 3.2;
      const screenBlock = camWall < camHero && screenDist < 78;
      const occluding = nearForeground || screenBlock || (t > 0.02 && t < 0.98 && lateral < 2.8 && camWall <= camHero + 0.8) || (southOfHero && heroWall < 5.5);
      const hidden = occluding && screenDist < 42;
      if (hidden === wall.hidden) continue;
      wall.hidden = hidden;
      this.wallDummy.position.set(wx, wall.h / 2, wz);
      this.wallDummy.scale.setScalar(hidden ? 0 : 1);
      this.wallDummy.updateMatrix();
      wall.mesh.setMatrixAt(wall.index, this.wallDummy.matrix);
      wallsDirty = true;
    }
    if (wallsDirty) {
      for (const wall of this.walls) wall.mesh.instanceMatrix.needsUpdate = true;
    }
    let stripsDirty = false;
    for (const strip of this.strips) {
      const camStrip = Math.hypot(cam.x - strip.x, cam.z - strip.y);
      const heroStrip = Math.hypot(hx - strip.x, hz - strip.y);
      const stripScreen = this.project(strip.x, 1.1, strip.y, this.viewW, this.viewH);
      const screenDist = Math.hypot(stripScreen.x - heroScreen.x, stripScreen.y - heroScreen.y);
      const hidden = (camStrip < camHero && screenDist < 86) || heroStrip < 2.6;
      if (hidden === strip.hidden) continue;
      strip.hidden = hidden;
      this.wallDummy.position.set(strip.x, strip.sy, strip.y);
      this.wallDummy.scale.setScalar(hidden ? 0 : 1);
      this.wallDummy.updateMatrix();
      strip.mesh.setMatrixAt(strip.index, this.wallDummy.matrix);
      stripsDirty = true;
    }
    if (stripsDirty) {
      for (const strip of this.strips) strip.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private clearRoot(): void {
    for (const live of this.actors.values()) disposeObject(live.rig.root);
    this.actors.clear();
    this.shots.clear();
    this.shotPool = [];
    this.fxPool.clear();
    this.fxFree.clear();
    this.smokePool = [];
    this.sensePool = [];
    this.terminals = [];
    this.doors = [];
    this.followLight = null;
    this.sun = null;
    this.placard = null;
    this.wallSigns = [];
    this.walls = [];
    this.strips = [];
    this.waypoint = null;
    this.lockRing = null;
    this.highlightRing = null;
    while (this.root.children.length) {
      const child = this.root.children[0]!;
      this.root.remove(child);
      disposeObject(child);
    }
    for (const tex of this.textures) tex.dispose();
    this.textures = [];
    this.scene.add(this.root);
  }
}
