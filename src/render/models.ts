import * as THREE from "three";
import type { CharacterId } from "../data/types";

const geo = {
  box: new THREE.BoxGeometry(1, 1, 1),
  sphere: new THREE.SphereGeometry(1, 14, 12),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 12),
  cone: new THREE.ConeGeometry(1, 1, 10),
  dome: new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2),
};

function mat(color: string, extras: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.15, ...extras });
}

function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, sx: number, sy: number, sz: number, x = 0, y = 0, z = 0): THREE.Mesh {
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
  weapon: THREE.Object3D | null;
  saber: THREE.Mesh | null;
  saberLight: THREE.PointLight | null;
  kind: string;
}

function addLegs(body: THREE.Group, color: string, tall = 0.28): { left: THREE.Mesh; right: THREE.Mesh } {
  const m = mat(color);
  const left = mesh(geo.cyl, m, 0.09, tall, 0.09, -0.12, tall / 2, 0);
  const right = mesh(geo.cyl, m, 0.09, tall, 0.09, 0.12, tall / 2, 0);
  body.add(left, right);
  return { left, right };
}

function humanoid(opts: {
  skin: string;
  cloth: string;
  pants: string;
  hair?: string;
  scale?: number;
}): ActorRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const legs = addLegs(body, opts.pants);
  body.add(mesh(geo.box, mat(opts.cloth), 0.42, 0.48, 0.28, 0, 0.52, 0));
  body.add(mesh(geo.sphere, mat(opts.skin), 0.18, 0.2, 0.18, 0, 0.92, 0));
  if (opts.hair) body.add(mesh(geo.sphere, mat(opts.hair), 0.19, 0.12, 0.19, 0, 1.04, -0.01));
  body.add(mesh(geo.cyl, mat(opts.cloth), 0.07, 0.32, 0.07, -0.28, 0.52, 0));
  body.add(mesh(geo.cyl, mat(opts.cloth), 0.07, 0.32, 0.07, 0.28, 0.52, 0));
  root.scale.setScalar(opts.scale ?? 1);
  return { root, body, leftLeg: legs.left, rightLeg: legs.right, weapon: null, saber: null, saberLight: null, kind: "human" };
}

function attachSaber(rig: ActorRig, color: string): void {
  const blade = mesh(geo.cyl, mat(color, { emissive: color, emissiveIntensity: 2.4, roughness: 0.2, metalness: 0.1 }), 0.035, 0.85, 0.035, 0.34, 0.55, 0.28);
  blade.rotation.x = Math.PI / 2.4;
  const hilt = mesh(geo.cyl, mat("#cfd6e2", { metalness: 0.8, roughness: 0.25 }), 0.04, 0.16, 0.04, 0.28, 0.42, 0.12);
  const light = new THREE.PointLight(color, 1.6, 4.5);
  light.position.set(0.4, 0.7, 0.45);
  rig.body.add(blade, hilt, light);
  rig.saber = blade;
  rig.saberLight = light;
  rig.weapon = blade;
}

function attachBlaster(rig: ActorRig, color = "#2a2e36"): void {
  const gun = mesh(geo.box, mat(color, { metalness: 0.6, roughness: 0.35 }), 0.08, 0.08, 0.32, 0.3, 0.48, 0.22);
  rig.body.add(gun);
  rig.weapon = gun;
}

export function createHeroRig(id: CharacterId): ActorRig {
  if (id === "r2") {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    body.add(mesh(geo.cyl, mat("#e7eef8", { metalness: 0.45, roughness: 0.35 }), 0.28, 0.55, 0.28, 0, 0.38, 0));
    body.add(mesh(geo.dome, mat("#d5deea", { metalness: 0.5, roughness: 0.3 }), 0.28, 0.28, 0.28, 0, 0.64, 0));
    body.add(mesh(geo.sphere, mat("#2f6fbf", { emissive: "#3ec6ff", emissiveIntensity: 0.8 }), 0.07, 0.07, 0.07, 0, 0.78, 0.16));
    body.add(mesh(geo.box, mat("#3a6ea5"), 0.16, 0.1, 0.04, 0, 0.42, 0.28));
    const left = mesh(geo.box, mat("#cfd8e6"), 0.08, 0.28, 0.16, -0.3, 0.22, 0);
    const right = mesh(geo.box, mat("#cfd8e6"), 0.08, 0.28, 0.16, 0.3, 0.22, 0);
    body.add(left, right);
    return { root, body, leftLeg: left, rightLeg: right, weapon: null, saber: null, saberLight: null, kind: "r2" };
  }
  if (id === "c3po") {
    const rig = humanoid({ skin: "#e0b84a", cloth: "#d4af37", pants: "#c9a227", scale: 1.02 });
    rig.body.children.forEach((ch) => {
      const m = (ch as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m) {
        m.metalness = 0.85;
        m.roughness = 0.28;
      }
    });
    return rig;
  }
  if (id === "chewie") {
    const rig = humanoid({ skin: "#8a5a32", cloth: "#6b4224", pants: "#5a341c", hair: "#5a341c", scale: 1.22 });
    rig.body.add(mesh(geo.box, mat("#c9843a"), 0.46, 0.08, 0.3, 0, 0.58, 0.02));
    attachBlaster(rig, "#8a5a28");
    return rig;
  }
  if (id === "leia") {
    const rig = humanoid({ skin: "#f3d2b5", cloth: "#f4f1ea", pants: "#f4f1ea", hair: "#5a3a28" });
    rig.body.add(mesh(geo.sphere, mat("#5a3a28"), 0.1, 0.1, 0.1, -0.2, 0.92, 0));
    rig.body.add(mesh(geo.sphere, mat("#5a3a28"), 0.1, 0.1, 0.1, 0.2, 0.92, 0));
    attachBlaster(rig);
    return rig;
  }
  if (id === "han") {
    const rig = humanoid({ skin: "#e2b892", cloth: "#d9c7a2", pants: "#2c3548", hair: "#2a211c" });
    rig.body.add(mesh(geo.box, mat("#2a3140"), 0.44, 0.36, 0.3, 0, 0.56, 0));
    attachBlaster(rig, "#1c1f26");
    return rig;
  }
  if (id === "obiwan") {
    const rig = humanoid({ skin: "#e0b892", cloth: "#c4b49a", pants: "#8a7358", hair: "#d9d3c8" });
    rig.body.add(mesh(geo.box, mat("#8a7358"), 0.5, 0.7, 0.18, 0, 0.5, -0.16));
    rig.body.add(mesh(geo.sphere, mat("#cfc6ba"), 0.16, 0.1, 0.12, 0, 0.8, 0.1));
    attachSaber(rig, "#7ad0ff");
    return rig;
  }
  const luke = humanoid({ skin: "#f0c9a0", cloth: "#d8c39a", pants: "#c4a46a", hair: "#e6c36a" });
  attachSaber(luke, "#6ec8ff");
  return luke;
}

export function createTrooperRig(): ActorRig {
  const rig = humanoid({ skin: "#f4f7fb", cloth: "#e8edf5", pants: "#dfe5ee" });
  rig.body.add(mesh(geo.box, mat("#111318"), 0.22, 0.05, 0.08, 0, 0.94, 0.14));
  attachBlaster(rig, "#1a1d24");
  rig.kind = "trooper";
  return rig;
}

export function createOfficerRig(): ActorRig {
  const rig = humanoid({ skin: "#d7b08a", cloth: "#4b5568", pants: "#3a4252", hair: "#2b3344" });
  rig.body.add(mesh(geo.box, mat("#2b3344"), 0.28, 0.08, 0.28, 0, 1.08, 0));
  attachBlaster(rig);
  rig.kind = "officer";
  return rig;
}

export function createVaderRig(): ActorRig {
  const rig = humanoid({ skin: "#0b0d12", cloth: "#111318", pants: "#0d0f14", scale: 1.18 });
  rig.body.add(mesh(geo.sphere, mat("#0b0d12", { metalness: 0.6, roughness: 0.3 }), 0.22, 0.2, 0.22, 0, 0.96, 0));
  rig.body.add(mesh(geo.box, mat("#1a1d24"), 0.26, 0.08, 0.1, 0, 0.94, 0.16));
  rig.body.add(mesh(geo.box, mat("#0a0c10"), 0.5, 0.85, 0.08, 0, 0.55, -0.2));
  attachSaber(rig, "#ff3b4a");
  rig.kind = "vader";
  return rig;
}

export function createLeiaNpcRig(): ActorRig {
  return createHeroRig("leia");
}

export function createXWing(): THREE.Group {
  const ship = new THREE.Group();
  const hull = mat("#d5dbe6", { metalness: 0.45, roughness: 0.35 });
  const dark = mat("#8b95a8", { metalness: 0.4, roughness: 0.4 });
  ship.add(mesh(geo.cone, hull, 0.28, 1.6, 0.28, 0, 0, -0.7));
  ship.children[0]!.rotation.x = Math.PI / 2;
  ship.add(mesh(geo.box, hull, 0.42, 0.28, 1.5, 0, 0, 0.15));
  ship.add(mesh(geo.sphere, mat("#7ec8ff", { emissive: "#4aa0d8", emissiveIntensity: 0.4, transparent: true, opacity: 0.7 }), 0.18, 0.12, 0.28, 0, 0.16, -0.15));
  const foil = (x: number, y: number, rot: number) => {
    const wing = mesh(geo.box, dark, 1.35, 0.05, 0.38, x, y, 0.35);
    wing.rotation.z = rot;
    ship.add(wing);
    const tip = mesh(geo.box, mat("#ff4d5a", { emissive: "#ff4d5a", emissiveIntensity: 0.8 }), 0.08, 0.06, 0.12, x + Math.sign(x) * 0.7, y, 0.2);
    ship.add(tip);
  };
  foil(-0.85, 0.22, 0.38);
  foil(0.85, 0.22, -0.38);
  foil(-0.85, -0.22, -0.38);
  foil(0.85, -0.22, 0.38);
  const engine = (x: number, y: number) => {
    ship.add(mesh(geo.cyl, dark, 0.1, 0.28, 0.1, x, y, 0.85));
    const glow = mesh(geo.sphere, mat("#ff4d8d", { emissive: "#ff4d8d", emissiveIntensity: 2.2 }), 0.09, 0.09, 0.09, x, y, 1.02);
    ship.add(glow);
  };
  engine(-0.16, 0.08);
  engine(0.16, 0.08);
  engine(-0.16, -0.08);
  engine(0.16, -0.08);
  const light = new THREE.PointLight("#ff4d8d", 1.4, 6);
  light.position.set(0, 0, 1.1);
  ship.add(light);
  ship.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
    }
  });
  return ship;
}

export function createTie(vader: boolean): THREE.Group {
  const ship = new THREE.Group();
  const body = mat(vader ? "#1a1d24" : "#c5ced8", { metalness: 0.5, roughness: 0.35 });
  const wing = mat(vader ? "#2a1014" : "#8f99a8", { metalness: 0.35, roughness: 0.45 });
  ship.add(mesh(geo.sphere, body, 0.38, 0.38, 0.38));
  ship.add(mesh(geo.cyl, mat("#1a3040", { emissive: "#163044", emissiveIntensity: 0.4 }), 0.16, 0.08, 0.16, 0, 0, 0.32));
  const panel = (x: number) => {
    const p = mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.06, 6), wing, 1, 1, 1, x, 0, 0);
    p.rotation.z = Math.PI / 2;
    ship.add(p);
    ship.add(mesh(geo.box, body, 0.08, 0.08, 0.5, x * 0.45, 0, 0));
  };
  panel(-0.85);
  panel(0.85);
  if (vader) ship.add(mesh(geo.box, mat("#3a1014"), 0.5, 0.12, 0.7, 0, -0.1, -0.2));
  return ship;
}

export function createTurret(): THREE.Group {
  const g = new THREE.Group();
  g.add(mesh(geo.box, mat("#4a5564", { metalness: 0.55, roughness: 0.4 }), 0.7, 0.35, 0.7, 0, 0.2, 0));
  g.add(mesh(geo.cyl, mat("#2c3440", { metalness: 0.6 }), 0.08, 0.7, 0.08, 0, 0.35, 0.35));
  g.add(mesh(geo.sphere, mat("#39ff7a", { emissive: "#39ff7a", emissiveIntensity: 1.6 }), 0.08, 0.08, 0.08, 0, 0.28, 0.2));
  return g;
}

export function disposeObject(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.isMesh) {
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const material of mats) material.dispose();
    }
  });
}
