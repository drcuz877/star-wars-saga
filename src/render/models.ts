import * as THREE from "three";
import type { CharacterId } from "../data/types";

const geo = {
  box: new THREE.BoxGeometry(1, 1, 1),
  sphere: new THREE.SphereGeometry(1, 18, 14),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 16),
  cone: new THREE.ConeGeometry(1, 1, 14),
  dome: new THREE.SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2),
  capsule: new THREE.CapsuleGeometry(1, 1, 5, 10),
  hex: new THREE.CylinderGeometry(0.78, 0.78, 0.05, 6),
  hexFrame: new THREE.CylinderGeometry(0.84, 0.84, 0.025, 6),
};

const falconRing = new THREE.TorusGeometry(1, 0.035, 6, 28);
const falconEngine = new THREE.TorusGeometry(1, 0.08, 6, 24, Math.PI);
const sharedGeos = new Set<THREE.BufferGeometry>([...Object.values(geo), falconRing, falconEngine]);
const matCache = new Map<string, THREE.MeshStandardMaterial>();

function mat(color: string, extras: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const key = `${color}|${extras.metalness ?? ""}|${extras.roughness ?? ""}|${extras.emissive ?? ""}|${extras.emissiveIntensity ?? ""}|${extras.transparent ?? ""}|${extras.opacity ?? ""}`;
  const hit = matCache.get(key);
  if (hit && Object.keys(extras).length <= 6) return hit;
  const created = new THREE.MeshStandardMaterial({ color, roughness: 0.48, metalness: 0.14, ...extras });
  if (Object.keys(extras).length <= 6) matCache.set(key, created);
  return created;
}

function mesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  sx: number,
  sy: number,
  sz: number,
  x = 0,
  y = 0,
  z = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export interface ActorRig {
  root: THREE.Group;
  body: THREE.Group;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  weapon: THREE.Object3D | null;
  saber: THREE.Mesh | null;
  saberGlow: THREE.Mesh | null;
  saberLight: THREE.PointLight | null;
  kind: string;
}

function limb(color: string, radius: number, length: number): THREE.Group {
  const g = new THREE.Group();
  g.add(mesh(geo.capsule, mat(color), radius, length * 0.42, radius, 0, -length * 0.48, 0));
  g.add(mesh(geo.sphere, mat(color), radius * 1.2, radius * 1.15, radius * 1.2, 0, -length, 0.01));
  return g;
}

function addFace(head: THREE.Group, skin: string, y: number, z: number): void {
  const white = mat("#f7f4ee");
  const pupil = mat("#1a1410");
  head.add(mesh(geo.sphere, white, 0.038, 0.042, 0.02, -0.058, y, z));
  head.add(mesh(geo.sphere, white, 0.038, 0.042, 0.02, 0.058, y, z));
  head.add(mesh(geo.sphere, pupil, 0.02, 0.024, 0.016, -0.058, y, z + 0.016));
  head.add(mesh(geo.sphere, pupil, 0.02, 0.024, 0.016, 0.058, y, z + 0.016));
  head.add(mesh(geo.sphere, mat(skin), 0.028, 0.02, 0.022, 0, y - 0.038, z + 0.012));
  head.add(mesh(geo.box, mat("#c48478"), 0.05, 0.012, 0.012, 0, y - 0.078, z + 0.01));
}

function humanoid(opts: {
  skin: string;
  cloth: string;
  pants: string;
  boots?: string;
  scale?: number;
}): ActorRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const boots = opts.boots ?? "#2a241c";
  const leftLeg = limb(opts.pants, 0.078, 0.3);
  const rightLeg = limb(opts.pants, 0.078, 0.3);
  leftLeg.position.set(-0.11, 0.36, 0);
  rightLeg.position.set(0.11, 0.36, 0);
  leftLeg.add(mesh(geo.box, mat(boots), 0.12, 0.08, 0.18, 0, -0.34, 0.035));
  rightLeg.add(mesh(geo.box, mat(boots), 0.12, 0.08, 0.18, 0, -0.34, 0.035));

  const leftArm = limb(opts.cloth, 0.058, 0.28);
  const rightArm = limb(opts.cloth, 0.058, 0.28);
  leftArm.position.set(-0.28, 0.74, 0);
  rightArm.position.set(0.28, 0.74, 0);
  leftArm.rotation.z = 0.16;
  rightArm.rotation.z = -0.16;

  body.add(leftLeg, rightLeg, leftArm, rightArm);
  body.add(mesh(geo.box, mat(opts.cloth), 0.42, 0.4, 0.26, 0, 0.58, 0));
  body.add(mesh(geo.box, mat(opts.cloth), 0.46, 0.1, 0.28, 0, 0.76, 0));
  body.add(mesh(geo.sphere, mat(opts.skin), 0.19, 0.2, 0.18, 0, 0.98, 0.01));
  const head = new THREE.Group();
  head.position.set(0, 0.98, 0.01);
  addFace(head, opts.skin, 0.02, 0.155);
  body.add(head);
  body.add(mesh(geo.cyl, mat(opts.skin), 0.055, 0.08, 0.055, 0, 0.82, 0));

  root.scale.setScalar(opts.scale ?? 1);
  return {
    root,
    body,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    weapon: null,
    saber: null,
    saberGlow: null,
    saberLight: null,
    kind: "human",
  };
}

function glowMat(color: string, opacity: number): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  return material;
}

function attachSaber(rig: ActorRig, color: string): void {
  const glow = mesh(geo.cyl, glowMat(color, 0.55), 0.11, 1.22, 0.11);
  const halo = mesh(geo.cyl, glowMat(color, 0.28), 0.18, 1.28, 0.18);
  const bladeMat = new THREE.MeshBasicMaterial({ color: "#f4fdff", toneMapped: false });
  const blade = mesh(geo.cyl, bladeMat, 0.038, 1.16, 0.038);
  const core = mesh(geo.cyl, glowMat(color, 0.9), 0.055, 1.18, 0.055);
  const hilt = mesh(geo.cyl, mat("#d5dde8", { metalness: 0.88, roughness: 0.2 }), 0.042, 0.2, 0.042, 0, -0.64, 0);
  const emitter = mesh(geo.cyl, mat(color, { emissive: color, emissiveIntensity: 1.4, metalness: 0.4 }), 0.05, 0.05, 0.05, 0, -0.52, 0);
  const trail = mesh(geo.box, glowMat(color, 0.35), 0.04, 1.05, 0.42, 0, 0.1, -0.18);
  trail.name = "trail";
  trail.visible = false;
  const weapon = new THREE.Group();
  weapon.add(halo, glow, core, blade, hilt, emitter, trail);
  weapon.position.set(0.04, -0.2, 0.06);
  weapon.rotation.x = 0.18;
  rig.rightArm.add(weapon);
  rig.saber = blade;
  rig.saberGlow = glow;
  rig.saberLight = null;
  rig.weapon = weapon;
}

function attachBlaster(rig: ActorRig, color = "#2a2e36"): void {
  const gun = new THREE.Group();
  gun.add(mesh(geo.box, mat(color, { metalness: 0.68, roughness: 0.3 }), 0.08, 0.09, 0.3, 0, 0, 0.08));
  const barrel = mesh(geo.cyl, mat("#1a1d24", { metalness: 0.75 }), 0.028, 0.18, 0.028, 0, 0.012, 0.26);
  barrel.rotation.x = Math.PI / 2;
  gun.add(barrel);
  gun.add(mesh(geo.box, mat("#8a93a3", { metalness: 0.6 }), 0.05, 0.12, 0.06, 0, -0.08, 0.02));
  gun.position.set(0.02, -0.28, 0.08);
  rig.rightArm.add(gun);
  rig.weapon = gun;
}

function hairCap(body: THREE.Group, color: string, y = 1.12): void {
  body.add(mesh(geo.sphere, mat(color), 0.215, 0.14, 0.205, 0, y, -0.02));
  body.add(mesh(geo.sphere, mat(color), 0.1, 0.09, 0.1, -0.15, y - 0.05, 0.03));
  body.add(mesh(geo.sphere, mat(color), 0.1, 0.09, 0.1, 0.15, y - 0.05, 0.03));
  body.add(mesh(geo.sphere, mat(color), 0.12, 0.08, 0.1, 0, y - 0.02, 0.12));
}

export function createHeroRig(id: CharacterId): ActorRig {
  if (id === "r2") {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    const white = mat("#eef3fa", { metalness: 0.48, roughness: 0.28 });
    const blue = mat("#2f6fbf", { metalness: 0.4, roughness: 0.34 });
    const silver = mat("#c5d0de", { metalness: 0.62, roughness: 0.26 });
    body.add(mesh(geo.cyl, white, 0.28, 0.52, 0.28, 0, 0.42, 0));
    body.add(mesh(geo.cyl, blue, 0.285, 0.06, 0.285, 0, 0.62, 0));
    body.add(mesh(geo.dome, silver, 0.28, 0.28, 0.28, 0, 0.68, 0));
    body.add(mesh(geo.dome, blue, 0.2, 0.16, 0.2, 0, 0.78, 0));
    body.add(mesh(geo.sphere, mat("#3ec6ff", { emissive: "#3ec6ff", emissiveIntensity: 2.2 }), 0.06, 0.06, 0.045, 0, 0.82, 0.22));
    body.add(mesh(geo.box, blue, 0.2, 0.14, 0.045, 0, 0.48, 0.28));
    body.add(mesh(geo.box, blue, 0.08, 0.2, 0.045, -0.11, 0.38, 0.28));
    body.add(mesh(geo.box, silver, 0.1, 0.08, 0.045, 0.11, 0.34, 0.28));
    body.add(mesh(geo.sphere, mat("#ff4d5a", { emissive: "#ff4d5a", emissiveIntensity: 1.1 }), 0.03, 0.03, 0.02, 0.08, 0.56, 0.28));
    const left = mesh(geo.box, silver, 0.09, 0.38, 0.2, -0.32, 0.24, 0);
    const right = mesh(geo.box, silver, 0.09, 0.38, 0.2, 0.32, 0.24, 0);
    body.add(left, right);
    body.add(mesh(geo.box, silver, 0.1, 0.08, 0.22, -0.32, 0.05, 0.02));
    body.add(mesh(geo.box, silver, 0.1, 0.08, 0.22, 0.32, 0.05, 0.02));
    body.add(mesh(geo.cyl, silver, 0.055, 0.18, 0.055, 0, 0.1, 0.1));
    const dummy = new THREE.Group();
    return { root, body, leftLeg: left, rightLeg: right, leftArm: dummy, rightArm: dummy, weapon: null, saber: null, saberGlow: null, saberLight: null, kind: "r2" };
  }
  if (id === "c3po") {
    const rig = humanoid({ skin: "#e0b84a", cloth: "#d4af37", pants: "#c9a227", boots: "#b8922a", scale: 1.06 });
    rig.body.traverse((ch) => {
      const meshNode = ch as THREE.Mesh;
      if (meshNode.isMesh && meshNode.material) {
        const gold = (meshNode.material as THREE.MeshStandardMaterial).clone();
        gold.metalness = 0.9;
        gold.roughness = 0.24;
        meshNode.material = gold;
      }
    });
    rig.body.add(mesh(geo.sphere, mat("#f0d27a", { metalness: 0.85, roughness: 0.22 }), 0.2, 0.18, 0.18, 0, 1.0, 0));
    rig.body.add(mesh(geo.sphere, mat("#3a2a10"), 0.04, 0.04, 0.022, -0.06, 1.0, 0.16));
    rig.body.add(mesh(geo.sphere, mat("#3a2a10"), 0.04, 0.04, 0.022, 0.06, 1.0, 0.16));
    rig.body.add(mesh(geo.sphere, mat("#ffe08a", { emissive: "#ffe08a", emissiveIntensity: 0.8 }), 0.016, 0.016, 0.012, -0.06, 1.0, 0.178));
    rig.body.add(mesh(geo.sphere, mat("#ffe08a", { emissive: "#ffe08a", emissiveIntensity: 0.8 }), 0.016, 0.016, 0.012, 0.06, 1.0, 0.178));
    rig.body.add(mesh(geo.box, mat("#f0d27a", { metalness: 0.82, roughness: 0.24 }), 0.24, 0.18, 0.045, 0, 0.6, 0.14));
    rig.body.add(mesh(geo.cyl, mat("#c9a227", { metalness: 0.8 }), 0.07, 0.04, 0.07, -0.2, 1.0, 0));
    rig.body.add(mesh(geo.cyl, mat("#c9a227", { metalness: 0.8 }), 0.07, 0.04, 0.07, 0.2, 1.0, 0));
    return rig;
  }
  if (id === "chewie") {
    const rig = humanoid({ skin: "#8a5a32", cloth: "#6b4224", pants: "#5a341c", boots: "#4a2c16", scale: 1.32 });
    const fur = mat("#7a4a28");
    const darkFur = mat("#5c341c");
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      rig.body.add(mesh(geo.sphere, fur, 0.09, 0.12, 0.09, Math.cos(a) * 0.15, 1.06, Math.sin(a) * 0.13));
    }
    rig.body.add(mesh(geo.sphere, darkFur, 0.22, 0.18, 0.2, 0, 1.1, -0.02));
    rig.body.add(mesh(geo.sphere, fur, 0.16, 0.12, 0.1, 0, 0.9, 0.12));
    rig.body.add(mesh(geo.box, mat("#c9843a"), 0.09, 0.46, 0.3, 0.1, 0.58, 0.02));
    rig.body.children[rig.body.children.length - 1]!.rotation.z = 0.48;
    for (let i = 0; i < 5; i++) {
      rig.body.add(mesh(geo.sphere, mat("#d7b06a", { metalness: 0.45 }), 0.032, 0.032, 0.032, 0.02 + i * 0.035, 0.66 - i * 0.055, 0.15));
    }
    attachBlaster(rig, "#8a5a28");
    return rig;
  }
  if (id === "leia") {
    const rig = humanoid({ skin: "#f3d2b5", cloth: "#f4f1ea", pants: "#f4f1ea", boots: "#efe8dc" });
    hairCap(rig.body, "#5a3a28", 1.1);
    rig.body.add(mesh(geo.sphere, mat("#5a3a28"), 0.1, 0.1, 0.1, -0.2, 0.98, -0.02));
    rig.body.add(mesh(geo.sphere, mat("#5a3a28"), 0.1, 0.1, 0.1, 0.2, 0.98, -0.02));
    rig.body.add(mesh(geo.cyl, mat("#f7f4ee"), 0.22, 0.34, 0.2, 0, 0.28, 0));
    rig.body.add(mesh(geo.box, mat("#f7f4ee"), 0.28, 0.08, 0.08, 0, 0.7, 0.12));
    attachBlaster(rig);
    return rig;
  }
  if (id === "han") {
    const rig = humanoid({ skin: "#e2b892", cloth: "#d9c7a2", pants: "#2c3548", boots: "#1c1f26" });
    hairCap(rig.body, "#2a211c", 1.11);
    rig.body.add(mesh(geo.box, mat("#2a3140"), 0.44, 0.36, 0.28, 0, 0.6, 0.01));
    rig.body.add(mesh(geo.box, mat("#1c2230"), 0.13, 0.36, 0.08, -0.17, 0.6, 0.11));
    rig.body.add(mesh(geo.box, mat("#1c2230"), 0.13, 0.36, 0.08, 0.17, 0.6, 0.11));
    rig.body.add(mesh(geo.box, mat("#3a2a1c"), 0.1, 0.12, 0.08, 0.2, 0.4, 0.08));
    attachBlaster(rig, "#1c1f26");
    return rig;
  }
  if (id === "obiwan") {
    const rig = humanoid({ skin: "#e0b892", cloth: "#c4b49a", pants: "#8a7358", boots: "#5a4634" });
    hairCap(rig.body, "#e4ddd2", 1.11);
    rig.body.add(mesh(geo.sphere, mat("#ddd4c8"), 0.13, 0.09, 0.11, 0, 0.86, 0.12));
    rig.body.add(mesh(geo.box, mat("#8a7358"), 0.54, 0.78, 0.18, 0, 0.52, -0.18));
    rig.body.add(mesh(geo.box, mat("#6e5a42"), 0.44, 0.08, 0.28, 0, 0.42, 0));
    rig.body.add(mesh(geo.box, mat("#d9cbb4"), 0.2, 0.28, 0.04, 0, 0.62, 0.14));
    attachSaber(rig, "#5ec8ff");
    return rig;
  }
  const luke = humanoid({ skin: "#f0c9a0", cloth: "#e6d3a4", pants: "#c4a46a", boots: "#8a6a3a" });
  hairCap(luke.body, "#f0c14a", 1.14);
  luke.body.add(mesh(geo.sphere, mat("#f0c14a"), 0.12, 0.09, 0.11, 0, 1.18, 0.08));
  luke.body.add(mesh(geo.box, mat("#c4a46a"), 0.44, 0.08, 0.28, 0, 0.42, 0));
  luke.body.add(mesh(geo.box, mat("#f4ead0"), 0.2, 0.24, 0.045, 0, 0.62, 0.14));
  attachSaber(luke, "#4ec4ff");
  return luke;
}

export function createTrooperRig(): ActorRig {
  const rig = humanoid({ skin: "#f4f7fb", cloth: "#e8edf5", pants: "#dfe5ee", boots: "#cfd6e0" });
  rig.body.add(mesh(geo.sphere, mat("#f7f9fc", { metalness: 0.22, roughness: 0.34 }), 0.21, 0.22, 0.2, 0, 1.0, 0.01));
  rig.body.add(mesh(geo.box, mat("#f4f7fb", { metalness: 0.2 }), 0.28, 0.08, 0.16, 0, 1.08, 0.08));
  rig.body.add(mesh(geo.box, mat("#111318"), 0.26, 0.07, 0.09, 0, 1.0, 0.16));
  rig.body.add(mesh(geo.box, mat("#1a1d24"), 0.12, 0.06, 0.05, 0, 0.9, 0.17));
  rig.body.add(mesh(geo.box, mat("#d5deea"), 0.38, 0.18, 0.09, 0, 0.64, 0.13));
  rig.body.add(mesh(geo.box, mat("#111318"), 0.08, 0.08, 0.04, 0, 0.52, 0.14));
  rig.body.add(mesh(geo.box, mat("#cfd6e0"), 0.16, 0.08, 0.18, -0.28, 0.78, 0));
  rig.body.add(mesh(geo.box, mat("#cfd6e0"), 0.16, 0.08, 0.18, 0.28, 0.78, 0));
  attachBlaster(rig, "#1a1d24");
  rig.kind = "trooper";
  return rig;
}

export function createOfficerRig(): ActorRig {
  const rig = humanoid({ skin: "#d7b08a", cloth: "#4b5568", pants: "#3a4252", boots: "#1c1f26" });
  hairCap(rig.body, "#2b3344", 1.1);
  rig.body.add(mesh(geo.box, mat("#2b3344"), 0.32, 0.08, 0.3, 0, 1.16, 0));
  rig.body.add(mesh(geo.box, mat("#3a4252"), 0.34, 0.035, 0.32, 0, 1.12, 0.02));
  rig.body.add(mesh(geo.box, mat("#1c2230"), 0.18, 0.04, 0.08, 0, 1.1, 0.16));
  attachBlaster(rig);
  rig.kind = "officer";
  return rig;
}

export function createVaderRig(): ActorRig {
  const rig = humanoid({ skin: "#0b0d12", cloth: "#111318", pants: "#0d0f14", boots: "#08090c", scale: 1.22 });
  rig.body.add(mesh(geo.sphere, mat("#0b0d12", { metalness: 0.75, roughness: 0.26 }), 0.22, 0.22, 0.22, 0, 1.04, 0));
  rig.body.add(mesh(geo.box, mat("#151820", { metalness: 0.6, roughness: 0.28 }), 0.24, 0.18, 0.14, 0, 0.94, 0.13));
  rig.body.add(mesh(geo.box, mat("#1a1d24"), 0.16, 0.05, 0.06, 0, 0.9, 0.2));
  rig.body.add(mesh(geo.box, mat("#2a1014", { emissive: "#7a1822", emissiveIntensity: 0.7 }), 0.2, 0.045, 0.04, 0, 1.02, 0.2));
  rig.body.add(mesh(geo.box, mat("#0a0c10"), 0.58, 1.05, 0.07, 0, 0.55, -0.24));
  rig.body.add(mesh(geo.box, mat("#12151c"), 0.5, 0.2, 0.08, 0, 1.05, -0.2));
  rig.body.add(mesh(geo.box, mat("#1a1d24", { metalness: 0.55 }), 0.3, 0.18, 0.09, 0, 0.64, 0.14));
  rig.body.add(mesh(geo.box, mat("#3a1014", { emissive: "#5a1018", emissiveIntensity: 0.35 }), 0.08, 0.08, 0.03, 0, 0.64, 0.19));
  attachSaber(rig, "#ff3b4a");
  rig.kind = "vader";
  return rig;
}

export function createLeiaNpcRig(): ActorRig {
  return createHeroRig("leia");
}

export function createXWing(): THREE.Group {
  const ship = new THREE.Group();
  const hull = mat("#e4ebf4", { metalness: 0.5, roughness: 0.3 });
  const dark = mat("#6d788a", { metalness: 0.46, roughness: 0.36 });
  const red = mat("#d1454d", { metalness: 0.32, roughness: 0.38 });
  const nose = mesh(geo.cone, hull, 0.24, 1.45, 0.24, 0, 0, -1.2);
  nose.rotation.x = -Math.PI / 2;
  ship.add(nose);
  ship.add(mesh(geo.box, hull, 0.4, 0.28, 1.6, 0, 0, 0.05));
  ship.add(mesh(geo.box, dark, 0.32, 0.08, 0.72, 0, 0.15, -0.15));
  ship.add(mesh(geo.sphere, mat("#7ec8ff", { emissive: "#4aa0d8", emissiveIntensity: 0.7, transparent: true, opacity: 0.78 }), 0.17, 0.12, 0.28, 0, 0.17, -0.22));
  ship.add(mesh(geo.dome, mat("#3a6ea5", { metalness: 0.42 }), 0.11, 0.11, 0.11, 0, 0.17, 0.3));
  const foil = (x: number, y: number, rot: number) => {
    const wing = mesh(geo.box, hull, 1.48, 0.05, 0.42, x, y, 0.42);
    wing.rotation.z = rot;
    ship.add(wing);
    const stripe = mesh(geo.box, red, 1.26, 0.022, 0.09, x, y + 0.032, 0.42);
    stripe.rotation.z = rot;
    ship.add(stripe);
    const cannon = mesh(geo.cyl, mat("#d5dde8", { metalness: 0.72 }), 0.032, 0.58, 0.032, x + Math.sign(x) * 0.66, y, 0.02);
    cannon.rotation.x = Math.PI / 2;
    ship.add(cannon);
    ship.add(mesh(geo.box, mat("#ff4d5a", { emissive: "#ff4d5a", emissiveIntensity: 1.4 }), 0.08, 0.055, 0.11, x + Math.sign(x) * 0.82, y, 0.16));
  };
  foil(-0.9, 0.26, 0.42);
  foil(0.9, 0.26, -0.42);
  foil(-0.9, -0.26, -0.42);
  foil(0.9, -0.26, 0.42);
  const engine = (x: number, y: number) => {
    const nozzle = mesh(geo.cyl, dark, 0.12, 0.34, 0.12, x, y, 0.94);
    nozzle.rotation.x = Math.PI / 2;
    ship.add(nozzle);
    const glow = mesh(geo.cyl, mat("#ff4d8d", { emissive: "#ff4d8d", emissiveIntensity: 3.2 }), 0.085, 0.1, 0.085, x, y, 1.14);
    glow.rotation.x = Math.PI / 2;
    ship.add(glow);
  };
  engine(-0.16, 0.09);
  engine(0.16, 0.09);
  engine(-0.16, -0.09);
  engine(0.16, -0.09);
  const plume = (x: number, y: number) => {
    const flame = mesh(
      geo.cone,
      new THREE.MeshBasicMaterial({
        color: "#ff4d8d",
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      0.11,
      0.72,
      0.11,
      x,
      y,
      1.42,
    );
    flame.rotation.x = Math.PI / 2;
    flame.name = "plume";
    ship.add(flame);
  };
  plume(-0.16, 0.09);
  plume(0.16, 0.09);
  plume(-0.16, -0.09);
  plume(0.16, -0.09);
  return ship;
}

export function applyXWingHull(ship: THREE.Group, map: THREE.Texture): void {
  ship.traverse((obj) => {
    const meshObj = obj as THREE.Mesh;
    if (!meshObj.isMesh) return;
    const material = meshObj.material as THREE.MeshStandardMaterial;
    if (!material || !material.isMeshStandardMaterial || material.emissiveIntensity > 1.2) return;
    material.map = map;
    material.needsUpdate = true;
  });
}

export function createTie(vader: boolean): THREE.Group {
  const ship = new THREE.Group();
  const hull = mat(vader ? "#2a2e38" : "#e8eef6", { metalness: 0.58, roughness: 0.28 });
  const panel = mat(vader ? "#1a1016" : "#152033", { metalness: 0.32, roughness: 0.42 });
  const frame = mat(vader ? "#c45a66" : "#f4f7fb", { metalness: 0.48, roughness: 0.28 });
  const strut = mat(vader ? "#3a1820" : "#c5d0de", { metalness: 0.55, roughness: 0.3 });
  ship.add(mesh(geo.sphere, hull, 0.4, 0.4, 0.4));
  ship.add(mesh(geo.sphere, mat(vader ? "#1a1d24" : "#d5dee8", { metalness: 0.5, roughness: 0.3 }), 0.28, 0.28, 0.22, 0, 0, -0.22));
  const window = mesh(geo.cyl, mat("#8fd4ff", { emissive: "#3a88b8", emissiveIntensity: 1.15 }), 0.2, 0.08, 0.2, 0, 0, 0.34);
  window.rotation.x = Math.PI / 2;
  ship.add(window);
  const engine = mesh(geo.cyl, mat("#7ad0ff", { emissive: "#7ad0ff", emissiveIntensity: 1.8 }), 0.11, 0.08, 0.11, 0, 0, -0.4);
  engine.rotation.x = Math.PI / 2;
  ship.add(engine);
  const wing = (x: number, tilt: number) => {
    const group = new THREE.Group();
    const disc = mesh(geo.hex, panel, 1.38, 3.4, 1.38);
    disc.rotation.x = Math.PI / 2;
    group.add(disc);
    const radius = 1.08;
    for (let i = 0; i < 6; i++) {
      const a0 = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const a1 = ((i + 1) / 6) * Math.PI * 2 + Math.PI / 6;
      const x0 = Math.cos(a0) * radius;
      const y0 = Math.sin(a0) * radius;
      const x1 = Math.cos(a1) * radius;
      const y1 = Math.sin(a1) * radius;
      const bar = mesh(geo.box, frame, 0.08, Math.hypot(x1 - x0, y1 - y0) + 0.05, 0.08);
      bar.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0.09);
      bar.rotation.z = Math.atan2(y1 - y0, x1 - x0) - Math.PI / 2;
      group.add(bar);
    }
    for (let i = -2; i <= 2; i++) {
      group.add(mesh(geo.box, frame, 0.03, 1.45, 0.025, i * 0.22, 0, 0.07));
      group.add(mesh(geo.box, frame, 1.45, 0.03, 0.025, 0, i * 0.22, 0.07));
    }
    group.position.x = x;
    group.rotation.y = tilt;
    ship.add(group);
    ship.add(mesh(geo.box, strut, Math.abs(x) * 0.78, 0.1, 0.1, x * 0.4, 0, 0));
  };
  wing(-1.12, vader ? 0.46 : 0);
  wing(1.12, vader ? -0.46 : 0);
  if (vader) {
    ship.add(mesh(geo.box, mat("#4a1820", { metalness: 0.45 }), 0.62, 0.16, 0.9, 0, -0.12, -0.22));
    ship.add(mesh(geo.box, mat("#ff3b4a", { emissive: "#ff3b4a", emissiveIntensity: 1.2 }), 0.16, 0.05, 0.24, 0, 0.16, 0.28));
  }
  return ship;
}

export function createTurret(): THREE.Group {
  const g = new THREE.Group();
  const base = mat("#4e5968", { metalness: 0.58, roughness: 0.34 });
  const dark = mat("#1c222c", { metalness: 0.72, roughness: 0.28 });
  g.add(mesh(geo.box, base, 0.92, 0.22, 0.7, 0, 0.12, 0));
  g.add(mesh(geo.cyl, mat("#2c3440", { metalness: 0.64 }), 0.22, 0.28, 0.22, 0, 0.36, 0));
  g.add(mesh(geo.box, base, 0.42, 0.28, 0.5, 0, 0.5, 0.04));
  const barrelL = mesh(geo.cyl, dark, 0.05, 0.92, 0.05, -0.1, 0.52, 0.52);
  const barrelR = mesh(geo.cyl, dark, 0.05, 0.92, 0.05, 0.1, 0.52, 0.52);
  barrelL.rotation.x = Math.PI / 2;
  barrelR.rotation.x = Math.PI / 2;
  g.add(barrelL, barrelR);
  g.add(mesh(geo.sphere, mat("#39ff7a", { emissive: "#39ff7a", emissiveIntensity: 2.4 }), 0.07, 0.07, 0.07, 0, 0.58, 0.22));
  return g;
}

export function createFalcon(): THREE.Group {
  const ship = new THREE.Group();
  const hull = mat("#c8ccd0", { metalness: 0.42, roughness: 0.46 });
  const plate = mat("#adb4bc", { metalness: 0.38, roughness: 0.5 });
  const slate = mat("#3d444d", { metalness: 0.48, roughness: 0.4 });
  const crimson = mat("#7c2c2c", { metalness: 0.28, roughness: 0.48 });
  const canopy = mat("#2a333c", { metalness: 0.35, roughness: 0.32 });
  const engine = mat("#3be8ff", { emissive: "#3be8ff", emissiveIntensity: 2.4, metalness: 0.1, roughness: 0.28 });

  ship.add(mesh(geo.cyl, slate, 2.28, 0.1, 2.28, 0, 0.12, 0));
  ship.add(mesh(geo.cyl, hull, 2.16, 0.22, 2.16, 0, 0.26, 0));
  ship.add(mesh(geo.cyl, plate, 1.42, 0.08, 1.42, 0, 0.4, 0));
  ship.add(mesh(geo.cyl, hull, 0.72, 0.1, 0.72, 0, 0.48, 0));

  const ring = (radius: number, y: number, material: THREE.Material) => {
    const torus = new THREE.Mesh(falconRing, material);
    torus.rotation.x = Math.PI / 2;
    torus.scale.set(radius, radius, radius);
    torus.position.y = y;
    ship.add(torus);
  };
  ring(1.95, 0.38, plate);
  ring(1.48, 0.4, slate);
  ring(1.02, 0.46, plate);

  ship.add(mesh(geo.box, crimson, 0.72, 0.04, 0.28, -0.85, 0.4, 0.55));
  ship.add(mesh(geo.box, slate, 0.55, 0.04, 0.34, 0.95, 0.4, -0.35));
  ship.add(mesh(geo.box, crimson, 0.32, 0.035, 0.7, 0.15, 0.4, 1.15));

  const mandible = (x: number) => {
    const jaw = mesh(geo.box, hull, 0.5, 0.26, 2.7, x, 0.34, -2.7);
    jaw.rotation.y = x < 0 ? 0.08 : -0.08;
    ship.add(jaw);
    ship.add(mesh(geo.box, plate, 0.32, 0.07, 2.1, x, 0.5, -2.6));
    ship.add(mesh(geo.box, slate, 0.22, 0.1, 0.95, x, 0.32, -3.85));
  };
  mandible(-0.62);
  mandible(0.62);
  ship.add(mesh(geo.box, slate, 0.7, 0.08, 0.55, 0, 0.2, -1.35));

  const corridor = mesh(geo.cyl, plate, 0.16, 1.35, 0.16, 1.55, 0.3, -0.85);
  corridor.rotation.z = Math.PI / 2;
  corridor.rotation.y = 0.55;
  ship.add(corridor);
  const cockpit = mesh(geo.cone, canopy, 0.34, 0.78, 0.34, 2.25, 0.38, -1.45);
  cockpit.rotation.x = Math.PI / 2;
  cockpit.rotation.z = -0.55;
  ship.add(cockpit);
  ship.add(mesh(geo.box, slate, 0.34, 0.08, 0.08, 2.05, 0.4, -1.28));
  ship.add(mesh(geo.box, slate, 0.08, 0.08, 0.28, 2.22, 0.4, -1.42));

  ship.add(mesh(geo.cyl, slate, 0.05, 0.28, 0.05, -1.15, 0.58, -1.15));
  const dish = mesh(geo.cyl, plate, 0.42, 0.05, 0.42, -1.15, 0.76, -1.15);
  dish.rotation.z = 0.7;
  dish.rotation.x = -0.35;
  ship.add(dish);
  ship.add(mesh(geo.cyl, slate, 0.06, 0.08, 0.06, -1.15, 0.8, -1.15));

  ship.add(mesh(geo.cyl, slate, 0.28, 0.12, 0.28, 0, 0.58, 0.05));
  ship.add(mesh(geo.box, plate, 0.42, 0.1, 0.22, 0, 0.66, 0.05));
  for (const x of [-0.12, -0.04, 0.04, 0.12]) {
    const barrel = mesh(geo.cyl, slate, 0.025, 0.55, 0.025, x, 0.68, -0.28);
    barrel.rotation.x = Math.PI / 2;
    ship.add(barrel);
  }

  const vents: [number, number][] = [
    [-0.55, 1.15],
    [0.55, 1.15],
    [-0.95, 0.72],
    [0.95, 0.72],
    [-0.42, 1.55],
    [0.42, 1.55],
  ];
  for (const [x, z] of vents) ship.add(mesh(geo.cyl, slate, 0.24, 0.05, 0.24, x, 0.41, z));

  const engineStrip = new THREE.Mesh(falconEngine, engine);
  engineStrip.rotation.x = Math.PI / 2;
  engineStrip.position.set(0, 0.28, 2.02);
  engineStrip.scale.set(1.85, 0.55, 1);
  ship.add(engineStrip);
  ship.add(mesh(geo.box, engine, 2.4, 0.08, 0.12, 0, 0.26, 2.12));

  ship.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh) return;
    m.castShadow = false;
    m.receiveShadow = false;
  });
  return ship;
}

export function disposeObject(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh) return;
    if (m.userData.shared) return;
    if (m.geometry && !sharedGeos.has(m.geometry)) m.geometry.dispose();
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const material of mats) {
      if (![...matCache.values()].includes(material as THREE.MeshStandardMaterial)) material.dispose();
    }
  });
}
