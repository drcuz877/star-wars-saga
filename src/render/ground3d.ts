import * as THREE from "three";
import type { GroundMission } from "../game/ground";
import type { Actor, Fx, Shot } from "../game/ground";
import { makeSignTexture, makeStarTexture } from "./textures";
import { createFalcon, createTie, disposeObject } from "./models";
import { createSpriteRig, loadArtTexture, type SpriteRig } from "./art";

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
  private shots = new Map<Shot, THREE.Mesh>();
  private fxNodes: THREE.Object3D[] = [];
  private terminals: THREE.Mesh[] = [];
  private doors: THREE.Mesh[] = [];
  private textures: THREE.Texture[] = [];
  private focus = new THREE.Vector3();
  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private builtAct: 1 | 2 | 3 | 0 = 0;
  private builtEpisode: "ep4" | "ep5" | "ep6" | "" = "";
  private boltGeo = new THREE.CapsuleGeometry(0.055, 0.32, 3, 6);
  private sparkGeo = new THREE.SphereGeometry(0.07, 6, 6);
  private smokeGeo = new THREE.SphereGeometry(1.3, 10, 8);
  private followLight: THREE.PointLight | null = null;
  private sun: THREE.DirectionalLight | null = null;
  private placard: THREE.Mesh | null = null;
  private wallSigns: THREE.Mesh[] = [];
  private walls: { mesh: THREE.Mesh; x: number; y: number; cutaway: boolean }[] = [];
  private strips: { mesh: THREE.Mesh; x: number; y: number }[] = [];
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
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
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
    const crateGeo = new THREE.BoxGeometry(0.78, 0.7, 0.78);
    const stripH = game.act === 2 ? 2.4 : 3.2;
    const stripGeoX = new THREE.BoxGeometry(0.08, stripH, 0.62);
    const stripGeoZ = new THREE.BoxGeometry(0.62, stripH, 0.08);
    const stripMat = new THREE.MeshStandardMaterial({ color: "#d5e8ff", emissive: "#b9d7ff", emissiveIntensity: 0.85 });
    let floors = 0;
    let grates = 0;
    for (let y = 0; y < game.h; y++) {
      for (let x = 0; x < game.w; x++) {
        const t = game.map[y]![x]!;
        if (t === 5) grates++;
        else if (t !== 1) floors++;
      }
    }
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
          const wall = new THREE.Mesh(
            new THREE.BoxGeometry(1, h, 1),
            wallMat.clone(),
          );
          wall.position.set(x + 0.5, h / 2, y + 0.5);
          wall.castShadow = !cutaway;
          wall.receiveShadow = true;
          this.root.add(wall);
          this.walls.push({ mesh: wall, x, y, cutaway });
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
            const strip = new THREE.Mesh(dx !== 0 ? stripGeoX : stripGeoZ, stripMat.clone());
            strip.position.set(x + 0.5 + dx * 0.54, stripH * 0.52, y + 0.5 + dy * 0.54);
            this.root.add(strip);
            this.strips.push({ mesh: strip, x: strip.position.x, y: strip.position.z });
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
          const glow = new THREE.PointLight("#3ec6ff", 1.05, 4);
          glow.position.set(x + 0.5, 1.2, y + 0.5);
          this.root.add(glow);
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
    this.root.add(floorMesh, grateMesh);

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
        const lamp = new THREE.PointLight("#dce8ff", 1.35, 18);
        lamp.position.set(6 + i * 6, 8.8, 8 + (i % 2) * 8);
        this.root.add(lamp);
        const panel = new THREE.Mesh(
          new THREE.BoxGeometry(2.4, 0.08, 0.42),
          new THREE.MeshStandardMaterial({ color: "#f4f8ff", emissive: "#dce8ff", emissiveIntensity: 2.4 }),
        );
        panel.position.set(6 + i * 6, 9.85, 8 + (i % 2) * 8);
        this.root.add(panel);
      }
    }

    const fill = new THREE.PointLight("#9ecbff", 1.45, 26);
    fill.position.set(game.w * 0.4, 5.2, game.h * 0.4);
    this.root.add(fill);
    const rim = new THREE.PointLight("#ffe6c2", 1.05, 20);
    rim.position.set(game.w * 0.7, 4.6, game.h * 0.3);
    this.root.add(rim);
    const heroLight = new THREE.PointLight("#fff4dc", 1.05, 12);
    heroLight.position.set(game.act === 1 ? 12 : 4, 3.6, game.act === 1 ? 15 : 8);
    this.root.add(heroLight);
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
    mat.opacity = actor.down ? 0.35 : 1;
    live.rig.shadow.scale.setScalar(actor.down ? 0.7 : 1);
    live.down = actor.down;
  }

  private syncShots(shots: Shot[]): void {
    const live = new Set(shots);
    for (const shot of shots) {
      let bolt = this.shots.get(shot);
      if (!bolt) {
        bolt = new THREE.Mesh(
          this.boltGeo,
          new THREE.MeshStandardMaterial({ color: shot.color, emissive: shot.color, emissiveIntensity: 2.6, roughness: 0.25 }),
        );
        this.root.add(bolt);
        this.shots.set(shot, bolt);
      }
      bolt.position.set(shot.x, 0.78, shot.y);
      bolt.lookAt(shot.x + shot.vx, 0.78, shot.y + shot.vy);
    }
    for (const [shot, bolt] of this.shots) {
      if (!live.has(shot)) {
        this.root.remove(bolt);
        (bolt.material as THREE.Material).dispose();
        this.shots.delete(shot);
      }
    }
  }

  private syncFx(game: GroundMission): void {
    for (const node of this.fxNodes) {
      this.root.remove(node);
      node.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        if (mesh.geometry !== this.sparkGeo && mesh.geometry !== this.smokeGeo) mesh.geometry.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const material of mats) material.dispose();
      });
    }
    this.fxNodes = [];
    for (const f of game.fx) this.fxNodes.push(this.makeFx(f));
    for (const s of game.smoke) {
      const puff = new THREE.Mesh(
        this.smokeGeo,
        new THREE.MeshStandardMaterial({ color: "#c5cedb", transparent: true, opacity: 0.28, roughness: 1 }),
      );
      puff.position.set(s.x, 0.8, s.y);
      this.root.add(puff);
      this.fxNodes.push(puff);
    }
    if (game.senseT > 0) {
      for (const t of game.terminals) {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(0.55, 0.04, 8, 20),
          new THREE.MeshStandardMaterial({ color: "#7ee7ff", emissive: "#7ee7ff", emissiveIntensity: 1.5 }),
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.set(t.x + 0.5, 1.3, t.y + 0.5);
        this.root.add(ring);
        this.fxNodes.push(ring);
      }
    }
  }

  private makeFx(f: Fx): THREE.Object3D {
    const t = f.life / f.max;
    if (f.kind === "slash") {
      const arc = new THREE.Mesh(
        new THREE.TorusGeometry(1.22, 0.075, 8, 22, Math.PI * 1.05),
        new THREE.MeshBasicMaterial({ color: f.color, transparent: true, opacity: 0.35 + t * 0.65, toneMapped: false }),
      );
      arc.rotation.x = Math.PI / 2;
      arc.rotation.z = (f.facing ?? 0) - 0.7 + (1 - t) * 1.35;
      arc.position.set(f.x, 1.05, f.y);
      this.root.add(arc);
      const glow = new THREE.Mesh(
        new THREE.TorusGeometry(1.22, 0.16, 6, 18, Math.PI * 1.05),
        new THREE.MeshBasicMaterial({ color: f.color, transparent: true, opacity: t * 0.4, toneMapped: false }),
      );
      glow.rotation.copy(arc.rotation);
      glow.position.copy(arc.position);
      this.root.add(glow);
      const group = new THREE.Group();
      group.add(arc, glow);
      this.root.remove(arc);
      this.root.remove(glow);
      this.root.add(group);
      return group;
    }
    if (f.kind === "beam" && f.tx !== undefined && f.ty !== undefined) {
      const start = new THREE.Vector3(f.x, 0.85, f.y);
      const end = new THREE.Vector3(f.tx, 0.95, f.ty);
      const dir = end.clone().sub(start);
      const len = dir.length();
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.07, 0.07, len, 8),
        new THREE.MeshBasicMaterial({ color: f.color, toneMapped: false }),
      );
      beam.position.copy(start).add(end).multiplyScalar(0.5);
      beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      this.root.add(beam);
      return beam;
    }
    const group = new THREE.Group();
    const count = f.kind === "boom" ? 14 : 8;
    for (let i = 0; i < count; i++) {
      const spark = new THREE.Mesh(
        this.sparkGeo,
        new THREE.MeshStandardMaterial({ color: f.color, emissive: f.color, emissiveIntensity: 1.8, transparent: true, opacity: t }),
      );
      const ang = (i / count) * Math.PI * 2;
      const rad = (1 - t) * (f.kind === "boom" ? 1.6 : 0.75);
      spark.position.set(Math.cos(ang) * rad, 0.45 + (1 - t) * 0.7, Math.sin(ang) * rad);
      group.add(spark);
    }
    group.position.set(f.x, 0.2, f.y);
    this.root.add(group);
    return group;
  }

  private syncGuides(game: GroundMission): void {
    const hud = game.hud();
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
    if (hero && hud.waypoint) {
      const dx = hud.waypoint.x - hero.x;
      const dy = hud.waypoint.y - hero.y;
      this.waypoint.visible = Math.hypot(dx, dy) > 1.1;
      this.waypoint.position.set(hero.x, 2.85, hero.y);
      this.waypoint.rotation.y = Math.atan2(dx, dy) - Math.PI / 2;
    } else {
      this.waypoint.visible = false;
    }
    if (hud.lock) {
      this.lockRing.visible = true;
      this.lockRing.position.set(hud.lock.x, 0.08, hud.lock.y);
    } else {
      this.lockRing.visible = false;
    }
    const mark = game.missionGuide().highlight;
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
      const mat = wall.mesh.material as THREE.MeshStandardMaterial;
      if (occluding) {
        mat.transparent = true;
        mat.opacity = 0.08;
        mat.depthWrite = false;
        wall.mesh.visible = screenDist >= 42;
      } else if (wall.cutaway) {
        wall.mesh.visible = true;
        mat.transparent = true;
        mat.opacity = 0.55;
        mat.depthWrite = true;
      } else {
        wall.mesh.visible = true;
        mat.transparent = false;
        mat.opacity = 1;
        mat.depthWrite = true;
      }
    }
    for (const strip of this.strips) {
      const camStrip = Math.hypot(cam.x - strip.x, cam.z - strip.y);
      const heroStrip = Math.hypot(hx - strip.x, hz - strip.y);
      const stripScreen = this.project(strip.x, 1.1, strip.y, this.viewW, this.viewH);
      const screenDist = Math.hypot(stripScreen.x - heroScreen.x, stripScreen.y - heroScreen.y);
      const block = (camStrip < camHero && screenDist < 86) || heroStrip < 2.6;
      const mat = strip.mesh.material as THREE.MeshStandardMaterial;
      strip.mesh.visible = !block;
      mat.transparent = block;
      mat.opacity = block ? 0.05 : 1;
    }
  }

  private clearRoot(): void {
    for (const live of this.actors.values()) disposeObject(live.rig.root);
    this.actors.clear();
    this.shots.clear();
    this.fxNodes = [];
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
