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
  const { c, g } = canvas(512);
  const { c: rc, g: rg } = canvas(512);
  const { c: nc, g: ng } = canvas(512);

  const base = kind === "floor" ? "#4a5870" : kind === "grate" ? "#3a4c46" : kind === "trench" ? "#3a4658" : "#465468";
  g.fillStyle = base;
  g.fillRect(0, 0, 512, 512);
  rg.fillStyle = kind === "floor" ? "#7a7a7a" : "#626262";
  rg.fillRect(0, 0, 512, 512);
  ng.fillStyle = "#8080ff";
  ng.fillRect(0, 0, 512, 512);

  const step = kind === "grate" ? 32 : kind === "trench" ? 64 : 64;
  for (let y = 0; y < 512; y += step) {
    for (let x = 0; x < 512; x += step) {
      const shade = ((x + y) / step) % 2 === 0 ? 18 : -10;
      g.fillStyle = shade > 0 ? "rgba(210,222,238,0.08)" : "rgba(8,12,18,0.16)";
      g.fillRect(x + 3, y + 3, step - 6, step - 6);
      g.strokeStyle = "rgba(6,10,16,0.7)";
      g.lineWidth = 3;
      g.strokeRect(x + 1, y + 1, step - 2, step - 2);
      g.strokeStyle = "rgba(180,196,214,0.18)";
      g.lineWidth = 1;
      g.strokeRect(x + 6, y + 6, step - 12, step - 12);
      rg.fillStyle = shade > 0 ? "#9a9a9a" : "#4e4e4e";
      rg.fillRect(x + 3, y + 3, step - 6, step - 6);
      ng.fillStyle = "#6e6eef";
      ng.fillRect(x, y, step, 4);
      ng.fillRect(x, y, 4, step);
      ng.fillStyle = "#9090ff";
      ng.fillRect(x + 8, y + 8, step - 16, 3);
      g.fillStyle = "rgba(220,230,242,0.45)";
      g.beginPath();
      g.arc(x + 10, y + 10, 2.2, 0, Math.PI * 2);
      g.arc(x + step - 10, y + 10, 2.2, 0, Math.PI * 2);
      g.arc(x + 10, y + step - 10, 2.2, 0, Math.PI * 2);
      g.arc(x + step - 10, y + step - 10, 2.2, 0, Math.PI * 2);
      g.fill();
    }
  }

  if (kind === "grate") {
    g.strokeStyle = "rgba(8,14,12,0.85)";
    g.lineWidth = 4;
    for (let i = 10; i < 512; i += 16) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i, 512);
      g.stroke();
    }
    g.fillStyle = "rgba(90,140,120,0.12)";
    g.fillRect(0, 0, 512, 512);
  }

  if (kind === "trench") {
    g.fillStyle = "rgba(90,110,130,0.2)";
    for (let i = 0; i < 28; i++) g.fillRect((i * 67) % 512, (i * 41) % 512, 36, 10);
    g.strokeStyle = "rgba(160,180,200,0.16)";
    g.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      g.beginPath();
      g.moveTo(0, 40 + i * 60);
      g.lineTo(512, 40 + i * 60);
      g.stroke();
    }
  }

  if (kind === "wall") {
    g.fillStyle = "rgba(230,240,255,0.08)";
    for (let y = 16; y < 512; y += 128) g.fillRect(0, y, 512, 10);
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
  c.height = 160;
  const g = c.getContext("2d")!;
  g.fillStyle = "#0c121a";
  g.fillRect(0, 0, 1024, 160);
  g.strokeStyle = "#7ee7ff";
  g.lineWidth = 8;
  g.strokeRect(10, 10, 1004, 140);
  g.fillStyle = color;
  g.font = "bold 64px Trebuchet MS, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 512, 84);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function makeStarTexture(): THREE.CanvasTexture {
  const { c, g } = canvas(1024);
  const sky = g.createRadialGradient(512, 420, 40, 512, 512, 720);
  sky.addColorStop(0, "#10182c");
  sky.addColorStop(0.45, "#070b16");
  sky.addColorStop(1, "#03050c");
  g.fillStyle = sky;
  g.fillRect(0, 0, 1024, 1024);
  g.fillStyle = "rgba(90, 120, 180, 0.08)";
  g.beginPath();
  g.ellipse(280, 240, 220, 90, 0.4, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "rgba(140, 90, 160, 0.06)";
  g.beginPath();
  g.ellipse(760, 680, 180, 70, -0.3, 0, Math.PI * 2);
  g.fill();
  for (let i = 0; i < 1400; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 1024;
    const r = Math.random() * 1.8 + 0.35;
    const bright = 0.45 + Math.random() * 0.55;
    g.fillStyle = `rgba(255,255,255,${bright})`;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 1024;
    g.fillStyle = "rgba(210, 230, 255, 0.95)";
    g.beginPath();
    g.arc(x, y, 1.8 + Math.random() * 1.4, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
