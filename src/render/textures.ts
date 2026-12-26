import * as THREE from "three";

function canvas(size = 256): { c: HTMLCanvasElement; g: CanvasRenderingContext2D } {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const g = c.getContext("2d")!;
  return { c, g };
}

function toTexture(c: HTMLCanvasElement, repeat = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function makePanelMaps(kind: "floor" | "wall" | "grate" | "trench"): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const { c, g } = canvas(256);
  const { c: rc, g: rg } = canvas(256);
  const { c: nc, g: ng } = canvas(256);

  const base = kind === "floor" ? "#3a4558" : kind === "grate" ? "#2a3834" : kind === "trench" ? "#2c3440" : "#323c4c";
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 256);
  rg.fillStyle = kind === "floor" ? "#8a8a8a" : "#6e6e6e";
  rg.fillRect(0, 0, 256, 256);
  ng.fillStyle = "#8080ff";
  ng.fillRect(0, 0, 256, 256);

  const step = kind === "grate" ? 16 : 64;
  for (let y = 0; y < 256; y += step) {
    for (let x = 0; x < 256; x += step) {
      const shade = ((x + y) / step) % 2 === 0 ? 18 : -10;
      g.fillStyle = `rgba(255,255,255,${0.03 + (shade > 0 ? 0.04 : 0)})`;
      g.fillRect(x + 2, y + 2, step - 4, step - 4);
      g.strokeStyle = "rgba(8,12,18,0.55)";
      g.lineWidth = 2;
      g.strokeRect(x + 1, y + 1, step - 2, step - 2);
      rg.fillStyle = shade > 0 ? "#9a9a9a" : "#5a5a5a";
      rg.fillRect(x + 2, y + 2, step - 4, step - 4);
      ng.fillStyle = "#7878f0";
      ng.fillRect(x, y, step, 3);
      ng.fillRect(x, y, 3, step);
      g.fillStyle = "rgba(210,220,235,0.35)";
      g.fillRect(x + 6, y + 6, 3, 3);
      g.fillRect(x + step - 10, y + step - 10, 3, 3);
    }
  }

  if (kind === "grate") {
    g.strokeStyle = "rgba(10,16,14,0.8)";
    g.lineWidth = 3;
    for (let i = 8; i < 256; i += 16) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i, 256);
      g.stroke();
    }
  }

  if (kind === "trench") {
    g.fillStyle = "rgba(90,110,130,0.18)";
    for (let i = 0; i < 18; i++) g.fillRect((i * 47) % 256, (i * 29) % 256, 28, 8);
  }

  const map = toTexture(c, 1);
  const roughnessMap = toTexture(rc, 1);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  const normalMap = toTexture(nc, 1);
  normalMap.colorSpace = THREE.NoColorSpace;
  return { map, roughnessMap, normalMap };
}

export function makeSignTexture(text: string, color = "#e8eef8"): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#10161f";
  g.fillRect(0, 0, 1024, 128);
  g.strokeStyle = "#7ee7ff";
  g.lineWidth = 6;
  g.strokeRect(8, 8, 1008, 112);
  g.fillStyle = color;
  g.font = "bold 54px Trebuchet MS, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 512, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function makeStarTexture(): THREE.CanvasTexture {
  const { c, g } = canvas(512);
  g.fillStyle = "#070b16";
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = Math.random() * 1.4 + 0.3;
    g.fillStyle = `rgba(255,255,255,${0.35 + Math.random() * 0.65})`;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
