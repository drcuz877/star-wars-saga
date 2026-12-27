import * as THREE from "three";
import type { CharacterId } from "../data/types";

const loader = new THREE.TextureLoader();
const cache = new Map<string, Promise<THREE.Texture>>();
const spriteMats = new Map<string, THREE.SpriteMaterial>();
const shadowGeo = new THREE.CircleGeometry(0.42, 16);
const shadowGeoBoss = new THREE.CircleGeometry(0.62, 16);
const shadowMat = new THREE.MeshBasicMaterial({ color: "#05070c", transparent: true, opacity: 0.42, depthWrite: false });

export function artUrl(path: string): string {
  return new URL(path.replace(/^\.\//, ""), document.baseURI).href;
}

export function portraitUrl(id: CharacterId): string {
  const file = id === "r2" ? "r2d2" : id === "lukebespin" ? "luke_bespin" : id === "lukejedi" ? "luke_jedi" : id;
  return `./art/portraits/${file}.png`;
}

export function spriteFile(kind: string, charId?: CharacterId): string {
  if (kind === "trooper" || kind === "heavy") return "stormtrooper";
  if (kind === "snow") return "snowtrooper";
  if (kind === "probe") return "probe_droid";
  if (kind === "boba") return "boba_fett";
  if (kind === "gamorrean") return "gamorrean";
  if (kind === "scout") return "scout_trooper";
  if (kind === "palpatine") return "palpatine";
  if (kind === "atst") return "scout_trooper";
  if (kind === "officer") return "officer";
  if (kind === "vader") return "vader";
  if (kind === "leia" || charId === "leia") return "leia";
  if (charId === "r2") return "r2d2";
  if (charId === "lukebespin") return "luke_bespin";
  if (charId === "lando") return "lando";
  if (charId === "lukejedi") return "luke_jedi";
  if (charId === "wicket") return "wicket";
  return charId ?? "luke";
}

export function preloadCombatArt(): Promise<unknown> {
  const files = ["luke", "luke_jedi", "luke_bespin", "leia", "han", "chewie", "obiwan", "r2d2", "c3po", "lando", "wicket", "stormtrooper", "snowtrooper", "probe_droid", "boba_fett", "officer", "vader", "gamorrean", "scout_trooper", "palpatine"];
  return Promise.all(files.map((file) => loadArtTexture(`./art/sprites/${file}.png`)));
}

export function loadArtTexture(path: string, repeat = false): Promise<THREE.Texture> {
  const key = `${path}|${repeat ? 1 : 0}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const pending = new Promise<THREE.Texture>((resolve, reject) => {
    loader.load(
      artUrl(path),
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        if (repeat) {
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
        }
        resolve(tex);
      },
      undefined,
      (err) => reject(err instanceof Error ? err : new Error(`Failed to load ${path}`)),
    );
  });
  cache.set(key, pending);
  return pending;
}

export interface SpriteRig {
  root: THREE.Group;
  sprite: THREE.Sprite;
  shadow: THREE.Mesh;
  height: number;
}

export async function createSpriteRig(kind: string, charId?: CharacterId): Promise<SpriteRig> {
  const file = spriteFile(kind, charId);
  const tex = await loadArtTexture(`./art/sprites/${file}.png`);
  const height = kind === "atst" ? 3.4 : kind === "vader" || kind === "boba" || kind === "palpatine" ? 2.55 : kind === "probe" ? 1.55 : kind === "heavy" || kind === "gamorrean" ? 2.15 : file === "r2d2" ? 1.35 : file === "chewie" ? 2.05 : file === "wicket" ? 1.35 : 1.85;
  let material = spriteMats.get(file);
  if (!material) {
    material = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      alphaTest: 0.08,
    });
    spriteMats.set(file, material);
  }
  material = material.clone();
  const sprite = new THREE.Sprite(material);
  sprite.center.set(0.5, 0.06);
  sprite.scale.set(height, height, 1);
  sprite.position.y = 0.02;
  const shadow = new THREE.Mesh(kind === "vader" || kind === "boba" || kind === "palpatine" || kind === "atst" ? shadowGeoBoss : shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  shadow.userData.shared = true;
  const root = new THREE.Group();
  root.add(shadow, sprite);
  return { root, sprite, shadow, height };
}
