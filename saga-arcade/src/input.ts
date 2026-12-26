export interface InputState {
  moveX: number;
  moveY: number;
  aimX: number;
  aimY: number;
  firing: boolean;
  ability: number | null;
  swap: number | null;
  tabSwap: boolean;
  torpedo: boolean;
  mute: boolean;
  usingTouch: boolean;
}

const keys = new Set<string>();

export class Input {
  state: InputState = {
    moveX: 0,
    moveY: 0,
    aimX: 0,
    aimY: 0,
    firing: false,
    ability: null,
    swap: null,
    tabSwap: false,
    torpedo: false,
    mute: false,
    usingTouch: false,
  };

  private canvas: HTMLCanvasElement;
  private mouseX = 0;
  private mouseY = 0;
  private mouseDown = false;
  private joy = { active: false, id: -1, ox: 0, oy: 0, x: 0, y: 0 };
  private touchFire = false;
  private touchTorpedo = false;
  private pendingAbility: number | null = null;
  private pendingSwap: number | null = null;
  private pendingMute = false;
  stickEl: HTMLElement | null = null;
  knobEl: HTMLElement | null = null;
  private wDownAt = 0;
  private pendingTab = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    canvas.addEventListener("mousemove", this.onMouseMove);
    canvas.addEventListener("mousedown", this.onMouseDown);
    window.addEventListener("mouseup", this.onMouseUp);
    canvas.addEventListener("touchstart", this.onTouchStart, { passive: false });
    canvas.addEventListener("touchmove", this.onTouchMove, { passive: false });
    canvas.addEventListener("touchend", this.onTouchEnd, { passive: false });
    canvas.addEventListener("touchcancel", this.onTouchEnd, { passive: false });
  }

  bindTouchUi(root: HTMLElement): void {
    this.stickEl = root.querySelector("[data-stick]");
    this.knobEl = root.querySelector("[data-knob]");
    root.querySelectorAll<HTMLElement>("[data-ability]").forEach((btn) => {
      btn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        this.state.usingTouch = true;
        this.pendingAbility = Number(btn.dataset.ability);
      });
    });
    root.querySelectorAll<HTMLElement>("[data-swap]").forEach((btn) => {
      btn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        this.pendingSwap = Number(btn.dataset.swap);
      });
    });
    root.querySelector("[data-fire]")?.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      this.state.usingTouch = true;
      this.touchFire = true;
    });
    root.querySelector("[data-fire]")?.addEventListener("pointerup", () => {
      this.touchFire = false;
    });
    root.querySelector("[data-torpedo]")?.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      this.touchTorpedo = true;
    });
    const stick = this.stickEl;
    if (!stick) return;
    stick.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      this.state.usingTouch = true;
      stick.setPointerCapture(e.pointerId);
      const r = stick.getBoundingClientRect();
      this.joy = { active: true, id: e.pointerId, ox: r.left + r.width / 2, oy: r.top + r.height / 2, x: 0, y: 0 };
    });
    stick.addEventListener("pointermove", (e) => {
      if (!this.joy.active || e.pointerId !== this.joy.id) return;
      this.updateJoy(e.clientX, e.clientY);
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== this.joy.id) return;
      this.joy.active = false;
      this.joy.x = 0;
      this.joy.y = 0;
      if (this.knobEl) this.knobEl.style.transform = "translate(-50%, -50%)";
    };
    stick.addEventListener("pointerup", end);
    stick.addEventListener("pointercancel", end);
  }

  sample(): InputState {
    let mx = 0;
    let my = 0;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) mx -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) mx += 1;
    if (keys.has("KeyW") || keys.has("ArrowUp")) my -= 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) my += 1;
    if (this.joy.active) {
      mx = this.joy.x;
      my = this.joy.y;
    }
    const len = Math.hypot(mx, my);
    if (len > 1) {
      mx /= len;
      my /= len;
    }
    const rect = this.canvas.getBoundingClientRect();
    this.state.moveX = mx;
    this.state.moveY = my;
    this.state.aimX = this.mouseX - rect.left;
    this.state.aimY = this.mouseY - rect.top;
    this.state.firing = this.mouseDown || keys.has("Space") || this.touchFire;
    this.state.ability = this.pendingAbility;
    this.state.swap = this.pendingSwap;
    this.state.tabSwap = this.pendingTab;
    this.pendingTab = false;
    this.state.torpedo = this.touchTorpedo || keys.has("KeyF") || keys.has("Enter");
    this.state.mute = this.pendingMute;
    this.pendingAbility = null;
    this.pendingSwap = null;
    this.pendingMute = false;
    this.touchTorpedo = false;
    return this.state;
  }

  setAbility(index: number): void {
    this.pendingAbility = index;
  }

  setSwap(index: number): void {
    this.pendingSwap = index;
  }

  private updateJoy(cx: number, cy: number): void {
    const dx = cx - this.joy.ox;
    const dy = cy - this.joy.oy;
    const max = 46;
    const len = Math.hypot(dx, dy) || 1;
    const clamped = Math.min(max, len);
    this.joy.x = (dx / len) * (clamped / max);
    this.joy.y = (dy / len) * (clamped / max);
    if (this.knobEl) {
      this.knobEl.style.transform = `translate(calc(-50% + ${(dx / len) * clamped}px), calc(-50% + ${(dy / len) * clamped}px))`;
    }
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (["Space", "Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
    keys.add(e.code);
    if (e.code === "KeyQ") this.pendingAbility = 0;
    if (e.code === "KeyE") this.pendingAbility = 2;
    if (e.code === "KeyR") this.pendingAbility = 3;
    if (e.code === "Digit1") this.pendingSwap = 0;
    if (e.code === "Digit2") this.pendingSwap = 1;
    if (e.code === "Digit3") this.pendingSwap = 2;
    if (e.code === "Digit4") this.pendingSwap = 3;
    if (e.code === "KeyM") this.pendingMute = true;
    if (e.code === "Tab" && !e.repeat) this.pendingTab = true;
    if (e.code === "KeyW" && !e.repeat) this.wDownAt = performance.now();
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    keys.delete(e.code);
    if (e.code === "KeyW" && this.wDownAt && performance.now() - this.wDownAt < 180) {
      this.pendingAbility = 1;
    }
    if (e.code === "KeyW") this.wDownAt = 0;
  };

  private onMouseMove = (e: MouseEvent): void => {
    this.mouseX = e.clientX;
    this.mouseY = e.clientY;
  };

  private onMouseDown = (e: MouseEvent): void => {
    this.mouseX = e.clientX;
    this.mouseY = e.clientY;
    this.mouseDown = true;
  };

  private onMouseUp = (): void => {
    this.mouseDown = false;
  };

  private onTouchStart = (e: TouchEvent): void => {
    e.preventDefault();
    this.state.usingTouch = true;
    const t = e.changedTouches[0];
    if (!t) return;
    this.mouseX = t.clientX;
    this.mouseY = t.clientY;
    if (t.clientX > window.innerWidth * 0.45) this.touchFire = true;
  };

  private onTouchMove = (e: TouchEvent): void => {
    e.preventDefault();
    const t = e.changedTouches[0];
    if (!t) return;
    this.mouseX = t.clientX;
    this.mouseY = t.clientY;
  };

  private onTouchEnd = (e: TouchEvent): void => {
    e.preventDefault();
    this.touchFire = false;
  };
}
