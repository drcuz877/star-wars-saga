import * as THREE from "three";
import type { GroundMission } from "../game/ground";
import type { Actor, Fx, Shot } from "../game/ground";
import { makePanelMaps, makeSignTexture } from "./textures";
import {
  createHeroRig,
  createLeiaNpcRig,
  createOfficerRig,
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
  private boltGeo = new THREE.CapsuleGeometry(0.06, 0.28, 3, 6);
  private sparkGeo = new THREE.SphereGeometry(0.08, 6, 6);

  constructor() {
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 120);
    this.scene.add(this.root);
    this.scene.background = new THREE.Color("#070b12");
    this.scene.fog = new THREE.Fog("#070b12", 28, 64);
  }

  resize(w: number, h: number): void {
    this.camera.aspect = w / Math.max(1, h);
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
      const target = new THREE.Vector3(hero.x, 0.4, hero.y);
      if (this.focus.lengthSq() < 0.001) this.focus.copy(target);
      else this.focus.lerp(target, Math.min(1, dt * 8));
    }
    const camX = Math.min(game.w - 1.6, Math.max(1.6, this.focus.x + 6.4));
    const camZ = Math.min(game.h - 1.6, Math.max(1.6, this.focus.z + 6.4));
    this.camera.position.set(camX, 11.2, camZ);
    this.camera.lookAt(this.focus.x - 0.4, 0.7, this.focus.z - 0.8);

    const seen = new Set<string>();
    for (const actor of game.actors) {
      seen.add(actor.id);
      let live = this.actors.get(actor.id);
      if (!live) {
        live = { rig: this.makeRig(actor), lastX: actor.x, lastY: actor.y, swing: 0 };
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

  private build(game: GroundMission): void {
    this.clearRoot();
    this.builtAct = game.act;
    const floorMaps = makePanelMaps("floor");
    const wallMaps = makePanelMaps("wall");
    const grateMaps = makePanelMaps("grate");
    this.textures.push(floorMaps.map, floorMaps.roughnessMap, floorMaps.normalMap, wallMaps.map, wallMaps.roughnessMap, wallMaps.normalMap, grateMaps.map, grateMaps.roughnessMap, grateMaps.normalMap);

    const floorMat = new THREE.MeshStandardMaterial({
      map: floorMaps.map,
      roughnessMap: floorMaps.roughnessMap,
      normalMap: floorMaps.normalMap,
      metalness: 0.55,
      roughness: 0.42,
      color: game.act === 2 ? "#9aa6b8" : "#a8b4c6",
    });
    const grateMat = new THREE.MeshStandardMaterial({
      map: grateMaps.map,
      roughnessMap: grateMaps.roughnessMap,
      normalMap: grateMaps.normalMap,
      metalness: 0.7,
      roughness: 0.35,
      color: "#8aa090",
    });
    const wallMat = new THREE.MeshStandardMaterial({
      map: wallMaps.map,
      roughnessMap: wallMaps.roughnessMap,
      normalMap: wallMaps.normalMap,
      metalness: 0.62,
      roughness: 0.38,
      color: game.act === 2 ? "#b7c2d2" : "#c0cad8",
    });
    floorMaps.map.repeat.set(1, 1);

    const hemi = new THREE.HemisphereLight("#e7f0ff", "#2a2218", 0.85);
    const sun = new THREE.DirectionalLight("#fff4dc", 1.7);
    sun.position.set(10, 18, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 50;
    sun.shadow.camera.left = -24;
    sun.shadow.camera.right = 24;
    sun.shadow.camera.top = 24;
    sun.shadow.camera.bottom = -24;
    this.root.add(hemi, sun);

    const floorGeo = new THREE.BoxGeometry(1, 0.12, 1);
    const wallGeo = new THREE.BoxGeometry(1, 3.4, 1);
    const crateGeo = new THREE.BoxGeometry(0.78, 0.7, 0.78);
    let floors = 0;
    let walls = 0;
    for (let y = 0; y < game.h; y++) {
      for (let x = 0; x < game.w; x++) {
        const t = game.map[y]![x]!;
        if (t === 1) walls++;
        else floors++;
      }
    }
    const floorMesh = new THREE.InstancedMesh(floorGeo, floorMat, floors);
    const grateMesh = new THREE.InstancedMesh(floorGeo, grateMat, Math.max(1, floors));
    const wallMesh = new THREE.InstancedMesh(wallGeo, wallMat, Math.max(1, walls));
    floorMesh.receiveShadow = true;
    grateMesh.receiveShadow = true;
    wallMesh.castShadow = true;
    wallMesh.receiveShadow = true;
    const dummy = new THREE.Object3D();
    let fi = 0;
    let gi = 0;
    let wi = 0;
    for (let y = 0; y < game.h; y++) {
      for (let x = 0; x < game.w; x++) {
        const t = game.map[y]![x]!;
        dummy.position.set(x + 0.5, 0, y + 0.5);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        if (t === 1) {
          dummy.position.y = 1.7;
          dummy.updateMatrix();
          wallMesh.setMatrixAt(wi++, dummy.matrix);
          if ((x + y) % 3 === 0) {
            const strip = new THREE.Mesh(
              new THREE.BoxGeometry(0.1, 2.4, 0.1),
              new THREE.MeshStandardMaterial({ color: "#f4f7ff", emissive: "#e8f1ff", emissiveIntensity: 2.8 }),
            );
            strip.position.set(x + 0.5, 1.7, y + 0.5);
            this.root.add(strip);
          }
        } else if (t === 5) {
          grateMesh.setMatrixAt(gi++, dummy.matrix);
        } else {
          floorMesh.setMatrixAt(fi++, dummy.matrix);
        }
        if (t === 2) {
          const crate = new THREE.Mesh(crateGeo, new THREE.MeshStandardMaterial({ color: "#8b95a6", metalness: 0.4, roughness: 0.45 }));
          crate.position.set(x + 0.5, 0.4, y + 0.5);
          crate.castShadow = true;
          this.root.add(crate);
        }
        if (t === 3) {
          const term = new THREE.Mesh(
            new THREE.BoxGeometry(0.55, 1.1, 0.4),
            new THREE.MeshStandardMaterial({ color: "#12384a", emissive: "#1d6f99", emissiveIntensity: 0.8, metalness: 0.4, roughness: 0.35 }),
          );
          term.position.set(x + 0.5, 0.6, y + 0.5);
          term.castShadow = true;
          this.root.add(term);
          this.terminals.push(term);
          const glow = new THREE.PointLight("#3ec6ff", 0.8, 3.5);
          glow.position.set(x + 0.5, 1.1, y + 0.5);
          this.root.add(glow);
        }
        if (t === 4) {
          const door = new THREE.Mesh(
            new THREE.BoxGeometry(0.2, 2.1, 0.9),
            new THREE.MeshStandardMaterial({ color: "#5a3040", emissive: "#7a2030", emissiveIntensity: 0.45, metalness: 0.5, roughness: 0.35 }),
          );
          door.position.set(x + 0.5, 1.05, y + 0.5);
          this.root.add(door);
          this.doors.push(door);
        }
        if (t === 6) {
          const cell = new THREE.Mesh(
            new THREE.BoxGeometry(0.9, 1.8, 0.9),
            new THREE.MeshStandardMaterial({ color: "#3a2030", emissive: "#ff6b7a", emissiveIntensity: 0.25, transparent: true, opacity: 0.55 }),
          );
          cell.position.set(x + 0.5, 0.9, y + 0.5);
          this.root.add(cell);
        }
      }
    }
    floorMesh.count = fi;
    grateMesh.count = gi;
    wallMesh.count = wi;
    this.root.add(floorMesh, grateMesh, wallMesh);

    const signText = game.act === 2 ? "DETENTION BLOCK AA-23" : "HANGAR BAY 327";
    const signTex = makeSignTexture(signText);
    this.textures.push(signTex);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(game.act === 2 ? 8 : 6, 0.9),
      new THREE.MeshStandardMaterial({ map: signTex, emissive: "#88aacc", emissiveIntensity: 0.25 }),
    );
    sign.position.set(game.act === 2 ? 8 : 14, 2.5, game.act === 2 ? 2.2 : 2.2);
    sign.scale.setScalar(1.05);
    this.root.add(sign);
    if (game.act === 2) {
      const warnTex = makeSignTexture("AA-23 AUTHORIZED PERSONNEL ONLY", "#f5d76e");
      this.textures.push(warnTex);
      const warn = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 0.7), new THREE.MeshStandardMaterial({ map: warnTex }));
      warn.position.set(game.w - 4.2, 1.8, 6.2);
      warn.rotation.y = -Math.PI / 2;
      this.root.add(warn);
    } else {
      const ship = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.SphereGeometry(1.6, 16, 12), new THREE.MeshStandardMaterial({ color: "#9aa3b2", metalness: 0.55, roughness: 0.32 }));
      hull.scale.set(2.4, 0.62, 1.15);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 10), new THREE.MeshStandardMaterial({ color: "#d5dbe6", metalness: 0.45, roughness: 0.3 }));
      nose.position.set(1.7, 0.12, 0.15);
      const cockpit = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), new THREE.MeshStandardMaterial({ color: "#7ec8ff", emissive: "#3a88b8", emissiveIntensity: 0.5, transparent: true, opacity: 0.75 }));
      cockpit.position.set(1.15, 0.42, 0.1);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.45), new THREE.MeshStandardMaterial({ color: "#7d8796", metalness: 0.4, roughness: 0.4 }));
      wing.position.set(-0.2, 0.05, 0);
      ship.add(hull, nose, cockpit, wing);
      ship.position.set(8.5, 0.7, 16.5);
      ship.rotation.y = -0.5;
      this.root.add(ship);
    }

    const fill = new THREE.PointLight("#9ecbff", 1.1, 22);
    fill.position.set(game.w * 0.4, 5, game.h * 0.4);
    this.root.add(fill);
    const rim = new THREE.PointLight("#ffe6c2", 0.7, 16);
    rim.position.set(game.w * 0.7, 4.5, game.h * 0.3);
    this.root.add(rim);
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
    live.rig.root.scale.setScalar(actor.kind === "vader" ? 1.85 : 1.65);
    live.rig.root.rotation.y = Math.atan2(Math.cos(actor.facing), Math.sin(actor.facing));
    const bob = moving ? Math.sin(time * 10) * 0.05 : Math.sin(time * 2) * 0.015;
    live.rig.body.position.y = bob;
    const stride = moving ? Math.sin(time * 10) * 0.45 : 0;
    live.rig.leftLeg.rotation.x = stride;
    live.rig.rightLeg.rotation.x = -stride;
    if (actor.attackCd > 0.18) live.swing = 0.22;
    live.swing = Math.max(0, live.swing - dt);
    if (live.rig.weapon) live.rig.weapon.rotation.x = live.swing > 0 ? -0.9 : 0;
    if (live.rig.saber) {
      live.rig.saber.rotation.z = live.swing > 0 ? -0.8 : 0.15;
    }
    live.rig.root.visible = true;
    live.rig.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.material && "opacity" in m.material) {
        const mat = m.material as THREE.MeshStandardMaterial;
        mat.transparent = actor.down;
        mat.opacity = actor.down ? 0.35 : 1;
      }
    });
    if (live.rig.saberLight) live.rig.saberLight.intensity = actor.down ? 0 : actor.deflect > 0 ? 2.6 : 1.5;
  }

  private syncShots(shots: Shot[]): void {
    const live = new Set(shots);
    for (const shot of shots) {
      let mesh = this.shots.get(shot);
      if (!mesh) {
        mesh = new THREE.Mesh(
          this.boltGeo,
          new THREE.MeshStandardMaterial({ color: shot.color, emissive: shot.color, emissiveIntensity: 2.2, roughness: 0.3 }),
        );
        this.root.add(mesh);
        this.shots.set(shot, mesh);
      }
      mesh.position.set(shot.x, 0.7, shot.y);
      mesh.lookAt(shot.x + shot.vx, 0.7, shot.y + shot.vy);
    }
    for (const [shot, mesh] of this.shots) {
      if (!live.has(shot)) {
        this.root.remove(mesh);
        (mesh.material as THREE.Material).dispose();
        this.shots.delete(shot);
      }
    }
  }

  private syncFx(game: GroundMission): void {
    for (const node of this.fxNodes) {
      this.root.remove(node);
      disposeObject(node);
    }
    this.fxNodes = [];
    for (const f of game.fx) this.fxNodes.push(this.makeFx(f));
    for (const s of game.smoke) {
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(1.3, 10, 8),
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
      const start = new THREE.Vector3(f.x, 0.8, f.y);
      const end = new THREE.Vector3(f.tx, 0.9, f.ty);
      const dir = end.clone().sub(start);
      const len = dir.length();
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.04, len, 6),
        new THREE.MeshStandardMaterial({ color: f.color, emissive: f.color, emissiveIntensity: 2 }),
      );
      beam.position.copy(start).add(end).multiplyScalar(0.5);
      beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      this.root.add(beam);
      return beam;
    }
    const group = new THREE.Group();
    const count = f.kind === "boom" ? 10 : 6;
    for (let i = 0; i < count; i++) {
      const spark = new THREE.Mesh(
        this.sparkGeo,
        new THREE.MeshStandardMaterial({ color: f.color, emissive: f.color, emissiveIntensity: 1.6, transparent: true, opacity: t }),
      );
      const ang = (i / count) * Math.PI * 2;
      const rad = (1 - t) * (f.kind === "boom" ? 1.4 : 0.7);
      spark.position.set(Math.cos(ang) * rad, 0.4 + (1 - t) * 0.5, Math.sin(ang) * rad);
      group.add(spark);
    }
    group.position.set(f.x, 0.2, f.y);
    this.root.add(group);
    return group;
  }

  private syncObjectives(game: GroundMission): void {
    game.terminals.forEach((term, i) => {
      const mesh = this.terminals[i];
      if (!mesh) return;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.emissive.set(term.done ? "#1f8a55" : "#1d6f99");
      mat.color.set(term.done ? "#1f6f4a" : "#12384a");
    });
    for (const door of this.doors) {
      const mat = door.material as THREE.MeshStandardMaterial;
      mat.color.set(game.doorOpen ? "#1d5a3a" : "#5a3040");
      mat.emissive.set(game.doorOpen ? "#2f8a55" : "#7a2030");
      door.position.y = game.doorOpen ? 2.2 : 1.05;
    }
  }

  private clearRoot(): void {
    for (const live of this.actors.values()) disposeObject(live.rig.root);
    this.actors.clear();
    this.shots.clear();
    this.fxNodes = [];
    this.terminals = [];
    this.doors = [];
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
