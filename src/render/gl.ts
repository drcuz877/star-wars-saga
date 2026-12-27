import * as THREE from "three";

export function hasWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
    return Boolean(gl);
  } catch {
    return false;
  }
}

function isTouchDevice(): boolean {
  return window.matchMedia?.("(pointer: coarse)").matches || navigator.maxTouchPoints > 0;
}

export class GLHost {
  readonly renderer: THREE.WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  readonly mobile: boolean;
  private pixelRatio: number;
  private frame = 0;
  private lastScaleAt = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.mobile = isTouchDevice();
    this.pixelRatio = this.mobile ? 1.25 : 1.5;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.mobile,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.shadowMap.enabled = false;
    this.renderer.shadowMap.type = THREE.BasicShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.28;
    this.resize();
  }

  resize(): void {
    const vv = window.visualViewport;
    const w = Math.max(1, Math.round(vv?.width ?? window.innerWidth));
    const h = Math.max(1, Math.round(vv?.height ?? window.innerHeight));
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
  }

  noteFrame(frameMs: number): void {
    this.frame += 1;
    const floor = this.mobile ? 1 : 1.15;
    const ceil = this.mobile ? 1.35 : 1.5;
    const now = performance.now();
    if (now - this.lastScaleAt > 800 && frameMs < 250) {
      if (frameMs > 22 && this.pixelRatio > floor) {
        this.pixelRatio = Math.max(floor, this.pixelRatio - 0.1);
        this.lastScaleAt = now;
        this.resize();
      } else if (frameMs < 14 && this.pixelRatio < ceil) {
        this.pixelRatio = Math.min(ceil, this.pixelRatio + 0.05);
        this.lastScaleAt = now;
        this.resize();
      }
    }
    if (this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate = this.frame % 3 === 0;
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    this.renderer.render(scene, camera);
  }

  dispose(): void {
    this.renderer.dispose();
  }
}

export class MenuScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.1, 80);
  private stars: THREE.Points;

  constructor() {
    this.scene.background = new THREE.Color("#05060c");
    this.camera.position.z = 8;
    const count = 400;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 30;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 18;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 20;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    this.stars = new THREE.Points(geo, new THREE.PointsMaterial({ color: "#dfe7ff", size: 0.06 }));
    this.scene.add(this.stars);
  }

  resize(w: number, h: number): void {
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  update(dt: number): void {
    this.stars.rotation.y += dt * 0.02;
  }
}
