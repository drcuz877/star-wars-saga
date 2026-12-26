import * as THREE from "three";
import type { GroundMission } from "../game/ground";
import type { Actor, Fx, Shot } from "../game/ground";
import { makePanelMaps, makeSignTexture, makeStarTexture } from "./textures";
import {
  createFalcon,
  createHeroRig,
  createLeiaNpcRig,
  createOfficerRig,
  createTie,
  createTrooperRig,
  createVaderRig,
  disposeObject,
  type ActorRig,
} from "./models";

interface LiveActor {
  rig: ActorRig;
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
  private builtAct: 1 | 2 | 0 = 0;
  private boltGeo = new THREE.CapsuleGeometry(0.055, 0.32, 3, 6);
  private sparkGeo = new THREE.SphereGeometry(0.07, 6, 6);
  private smokeGeo = new THREE.SphereGeometry(1.3, 10, 8);
  private followLight: THREE.PointLight | null = null;
  private sun: THREE.DirectionalLight | null = null;
  private placard: THREE.Mesh | null = null;
  private wallSigns: THREE.Mesh[] = [];
  private waypoint: THREE.Group | null = null;
  private lockRing: THREE.Mesh | null = null;
  private highlightRing: THREE.Mesh | null = null;
  private viewW = 1280;
  private viewH = 800;

  constructor() {
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 140);
    this.scene.add(this.root);
    this.scene.background = new THREE.Color("#070b12");
    this.scene.fog = new THREE.Fog("#070b12", 36, 96);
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
    const hero = game.actors.find((a) => a.id === `p${game.active}`) ?? game.actors[0];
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
    if (this.builtAct !== game.act) this.build(game);
    const hero = game.actors.find((a) => a.id === `p${game.active}`) ?? game.actors[0];
    if (hero) {
      const target = new THREE.Vector3(hero.x, 0.55, hero.y);
      if (this.focus.lengthSq() < 0.001) this.focus.copy(target);
      else this.focus.lerp(target, Math.min(1, dt * 7));
    }
    const portrait = this.camera.aspect < 0.85;
    const compact = Math.min(this.viewW, this.viewH) <= 500 || this.viewW <= 900;
    const dist = portrait ? 10.6 : compact ? 8.8 : 5.6;
    const height = portrait ? 8.3 : compact ? 7.7 : 7.4;
    const cam = new THREE.Vector3(this.focus.x + dist, height, this.focus.z + dist * 0.96);
    this.camera.position.copy(cam);
    this.camera.lookAt(this.focus.x - 0.15, 1.15, this.focus.z - 0.25);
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
    const floorMaps = makePanelMaps("floor");
    const wallMaps = makePanelMaps("wall");
    const grateMaps = makePanelMaps("grate");
    this.textures.push(
      floorMaps.map,
      floorMaps.roughnessMap,
      floorMaps.normalMap,
      wallMaps.map,
      wallMaps.roughnessMap,
      wallMaps.normalMap,
      grateMaps.map,
      grateMaps.roughnessMap,
      grateMaps.normalMap,
    );
    floorMaps.map.repeat.set(1, 1);
    wallMaps.map.repeat.set(1, 2);

    const floorMat = new THREE.MeshStandardMaterial({
      map: floorMaps.map,
      roughnessMap: floorMaps.roughnessMap,
      normalMap: floorMaps.normalMap,
      metalness: 0.52,
      roughness: 0.38,
      color: game.act === 2 ? "#d5deea" : "#e0e7f2",
    });
    const grateMat = new THREE.MeshStandardMaterial({
      map: grateMaps.map,
      roughnessMap: grateMaps.roughnessMap,
      normalMap: grateMaps.normalMap,
      metalness: 0.72,
      roughness: 0.32,
      color: "#b7c8be",
    });
    const wallMat = new THREE.MeshStandardMaterial({
      map: wallMaps.map,
      roughnessMap: wallMaps.roughnessMap,
      normalMap: wallMaps.normalMap,
      metalness: 0.58,
      roughness: 0.34,
      color: game.act === 2 ? "#e4ebf5" : "#e8eef8",
    });

    const hemi = new THREE.HemisphereLight("#f2f7ff", "#3a3228", 1.35);
    const sun = new THREE.DirectionalLight("#fff4e4", 1.85);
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
    const wallGeo = new THREE.BoxGeometry(1, game.act === 2 ? 3.6 : 8.8, 1);
    const crateGeo = new THREE.BoxGeometry(0.78, 0.7, 0.78);
    const stripH = game.act === 2 ? 2.7 : 5.6;
    const stripGeoX = new THREE.BoxGeometry(0.08, stripH, 0.62);
    const stripGeoZ = new THREE.BoxGeometry(0.62, stripH, 0.08);
    const stripMat = new THREE.MeshStandardMaterial({ color: "#d5e8ff", emissive: "#b9d7ff", emissiveIntensity: 0.85 });
    let floors = 0;
    let walls = 0;
    let grates = 0;
    for (let y = 0; y < game.h; y++) {
      for (let x = 0; x < game.w; x++) {
        const t = game.map[y]![x]!;
        if (t === 1) walls++;
        else if (t === 5) grates++;
        else floors++;
      }
    }
    const floorMesh = new THREE.InstancedMesh(floorGeo, floorMat, Math.max(1, floors));
    const grateMesh = new THREE.InstancedMesh(floorGeo, grateMat, Math.max(1, grates));
    const wallMesh = new THREE.InstancedMesh(wallGeo, wallMat, Math.max(1, walls));
    floorMesh.receiveShadow = true;
    grateMesh.receiveShadow = true;
    wallMesh.castShadow = true;
    wallMesh.receiveShadow = true;
    const dummy = new THREE.Object3D();
    let fi = 0;
    let gi = 0;
    let wi = 0;
    const wallH = game.act === 2 ? 3.6 : 8.8;
    for (let y = 0; y < game.h; y++) {
      for (let x = 0; x < game.w; x++) {
        const t = game.map[y]![x]!;
        dummy.position.set(x + 0.5, 0, y + 0.5);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        if (t === 1) {
          dummy.position.y = wallH / 2;
          dummy.updateMatrix();
          wallMesh.setMatrixAt(wi++, dummy.matrix);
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
            const strip = new THREE.Mesh(dx !== 0 ? stripGeoX : stripGeoZ, stripMat);
            strip.position.set(x + 0.5 + dx * 0.54, stripH * 0.52, y + 0.5 + dy * 0.54);
            this.root.add(strip);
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
    this.root.add(floorMesh, grateMesh, wallMesh);

    const under = new THREE.Mesh(new THREE.PlaneGeometry(game.w + 28, game.h + 28), floorMat);
    under.rotation.x = -Math.PI / 2;
    under.position.set(game.w / 2, -0.08, game.h / 2);
    under.receiveShadow = true;
    this.root.add(under);

    if (game.act === 2) {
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

  private makeRig(actor: Actor): ActorRig {
    if (actor.kind === "trooper") return createTrooperRig();
    if (actor.kind === "officer") return createOfficerRig();
    if (actor.kind === "vader") return createVaderRig();
    if (actor.kind === "leia") return createLeiaNpcRig();
    return createHeroRig(actor.charId ?? "luke");
  }

  private pose(live: LiveActor, actor: Actor, time: number, dt: number): void {
    const moving = Math.hypot(actor.x - live.lastX, actor.y - live.lastY) > 0.01;
    live.lastX = actor.x;
    live.lastY = actor.y;
    live.rig.root.position.set(actor.x, 0.06, actor.y);
    live.rig.root.scale.setScalar(actor.kind === "vader" ? 2.05 : actor.charId === "r2" ? 1.75 : actor.charId === "chewie" ? 1.55 : 1.82);
    live.rig.root.rotation.y = Math.atan2(Math.cos(actor.facing), Math.sin(actor.facing));
    const bob = moving ? Math.sin(time * 10) * 0.045 : Math.sin(time * 2) * 0.014;
    live.rig.body.position.y = bob;
    const stride = moving ? Math.sin(time * 10) * 0.5 : 0;
    live.rig.leftLeg.rotation.x = stride;
    live.rig.rightLeg.rotation.x = -stride;
    live.rig.leftArm.rotation.x = -stride * 0.7;
    live.rig.rightArm.rotation.x = stride * 0.55;
    if (actor.attackCd > 0.18) live.swing = 0.24;
    live.swing = Math.max(0, live.swing - dt);
    if (live.rig.weapon) live.rig.weapon.rotation.z = live.swing > 0 ? -1.15 : 0;
    const trail = live.rig.weapon?.getObjectByName("trail");
    if (trail) trail.visible = live.swing > 0 && !actor.down;
    if (live.rig.saber) {
      live.rig.rightArm.rotation.x = live.swing > 0 ? -1.25 : -0.42 + stride * 0.35;
      live.rig.weapon!.rotation.x = live.swing > 0 ? 0.15 : 0.42;
    }
    if (live.down !== actor.down) {
      live.down = actor.down;
      live.rig.root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m.material && "opacity" in m.material) {
          const material = m.material as THREE.MeshStandardMaterial;
          material.transparent = actor.down || material.opacity < 1;
          material.opacity = actor.down ? 0.35 : material.userData.baseOpacity ?? 1;
        }
      });
    }
    if (live.rig.saberLight) live.rig.saberLight.intensity = actor.down ? 0 : actor.deflect > 0 ? 3.1 : 2.1;
    if (live.rig.saberGlow) live.rig.saberGlow.visible = !actor.down;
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
    const hero = game.actors.find((a) => a.id === `p${game.active}`) ?? game.actors[0];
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
      const material = door.material as THREE.MeshStandardMaterial;
      material.color.set(game.doorOpen ? "#1d5a3a" : "#5a3040");
      material.emissive.set(game.doorOpen ? "#2f8a55" : "#7a2030");
      door.position.y = game.doorOpen ? 2.4 : 1.15;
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
