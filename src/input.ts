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

const NUMPAD_MOVE = new Set([
  "Numpad1",
  "Numpad2",
  "Numpad3",
  "Numpad4",
  "Numpad6",
  "Numpad7",
  "Numpad8",
  "Numpad9",
]);

function held(...codes: string[]): boolean {
  return codes.some((code) => keys.has(code));
}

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
  private firePointer = -1;
  private touchTorpedo = false;
  private torpedoPointer = -1;
  private canvasTouchId: number | null = null;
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
    canvas.addEventListener("pointerdown", this.onCanvasPointerDown);
    window.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointerup", this.onPointerUp);
    window.addEventListener("pointercancel", this.onPointerUp);
    canvas.addEventListener("touchstart", this.onTouchStart, { passive: false });
    canvas.addEventListener("touchmove", this.onTouchMove, { passive: false });
    canvas.addEventListener("touchend", this.onTouchEnd, { passive: false });
    canvas.addEventListener("touchcancel", this.onTouchEnd, { passive: false });
  }

  bindTouchUi(root: HTMLElement): void {
    const stick = root.querySelector<HTMLElement>("[data-stick]");
    this.knobEl = root.querySelector("[data-knob]");
    this.stickEl = stick;
    root.querySelectorAll<HTMLElement>("[data-ability]").forEach((btn) => {
      if (btn.dataset.bound === "1") return;
      btn.dataset.bound = "1";
      btn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.state.usingTouch = true;
        this.pendingAbility = Number(btn.dataset.ability);
      });
      btn.addEventListener("touchstart", (e) => e.preventDefault(), { passive: false });
      btn.addEventListener("touchend", (e) => e.preventDefault(), { passive: false });
      btn.addEventListener("dblclick", (e) => e.preventDefault());
    });
    root.querySelectorAll<HTMLElement>("[data-swap]").forEach((btn) => {
      if (btn.dataset.bound === "1") return;
      btn.dataset.bound = "1";
      btn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.pendingSwap = Number(btn.dataset.swap);
      });
      btn.addEventListener("touchstart", (e) => e.preventDefault(), { passive: false });
      btn.addEventListener("touchend", (e) => e.preventDefault(), { passive: false });
      btn.addEventListener("dblclick", (e) => e.preventDefault());
    });
    root.querySelectorAll<HTMLElement>("[data-assist]").forEach((btn) => {
      if (btn.dataset.bound === "1") return;
      btn.dataset.bound = "1";
      btn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.state.usingTouch = true;
        this.pendingSwap = Number(btn.dataset.swap);
        if (btn.dataset.ability !== undefined) this.pendingAbility = Number(btn.dataset.ability);
      });
    });
    const fire = root.querySelector<HTMLElement>("[data-fire]");
    if (fire && fire.dataset.bound !== "1") {
      fire.dataset.bound = "1";
      const startFire = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
        this.state.usingTouch = true;
        this.touchFire = true;
      };
      fire.addEventListener("pointerdown", (e) => {
        startFire(e);
        this.firePointer = e.pointerId;
        try { fire.setPointerCapture(e.pointerId); } catch { /* synthetic or already released */ }
      });
      fire.addEventListener("touchstart", startFire, { passive: false });
      fire.addEventListener("touchend", (e) => {
        e.preventDefault();
        if (this.firePointer === -1) this.touchFire = false;
      }, { passive: false });
      fire.addEventListener("dblclick", (e) => e.preventDefault());
    }
    const torpedo = root.querySelector<HTMLElement>("[data-torpedo]");
    if (torpedo && torpedo.dataset.bound !== "1") {
      torpedo.dataset.bound = "1";
      torpedo.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.state.usingTouch = true;
        this.torpedoPointer = e.pointerId;
        this.touchTorpedo = true;
        try { torpedo.setPointerCapture(e.pointerId); } catch { /* synthetic or already released */ }
      });
    }
    if (!stick) {
      this.paintKnob();
      return;
    }
    if (stick.dataset.bound === "1") {
      this.paintKnob();
      return;
    }
    stick.dataset.bound = "1";
    stick.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.joy.active && e.pointerId !== this.joy.id) return;
      this.state.usingTouch = true;
      try { stick.setPointerCapture(e.pointerId); } catch { /* synthetic or already released */ }
      const r = stick.getBoundingClientRect();
      this.joy = {
        active: true,
        id: e.pointerId,
        ox: r.left + r.width / 2,
        oy: r.top + r.height / 2,
        x: 0,
        y: 0,
      };
      this.updateJoy(e.clientX, e.clientY);
    });
    this.paintKnob();
  }

  sample(): InputState {
    let mx = 0;
    let my = 0;
    if (held("KeyA", "ArrowLeft", "Numpad4", "Numpad7", "Numpad1")) mx -= 1;
    if (held("KeyD", "ArrowRight", "Numpad6", "Numpad9", "Numpad3")) mx += 1;
    if (held("KeyW", "ArrowUp", "Numpad8", "Numpad7", "Numpad9")) my -= 1;
    if (held("KeyS", "ArrowDown", "Numpad2", "Numpad1", "Numpad3")) my += 1;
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
    this.touchTorpedo = this.torpedoPointer !== -1;
    return this.state;
  }

  reset(): void {
    this.joy.active = false;
    this.joy.id = -1;
    this.joy.x = 0;
    this.joy.y = 0;
    this.touchFire = false;
    this.firePointer = -1;
    this.touchTorpedo = false;
    this.torpedoPointer = -1;
    this.canvasTouchId = null;
    this.mouseDown = false;
    this.pendingAbility = null;
    this.pendingSwap = null;
    this.pendingMute = false;
    this.pendingTab = false;
    this.paintKnob();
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
    this.paintKnob(dx, dy, len, clamped);
  }

  private paintKnob(dx = 0, dy = 0, len = 1, clamped = 0): void {
    if (!this.knobEl) return;
    if (!this.joy.active) {
      this.knobEl.style.transform = "translate(-50%, -50%)";
      return;
    }
    this.knobEl.style.transform = `translate(calc(-50% + ${(dx / len) * clamped}px), calc(-50% + ${(dy / len) * clamped}px))`;
  }

  private releaseStick(pointerId: number): void {
    if (!this.joy.active || pointerId !== this.joy.id) return;
    this.joy.active = false;
    this.joy.id = -1;
    this.joy.x = 0;
    this.joy.y = 0;
    this.paintKnob();
  }

  private onPointerMove = (e: PointerEvent): void => {
    if (this.joy.active && e.pointerId === this.joy.id) {
      e.preventDefault();
      this.updateJoy(e.clientX, e.clientY);
    }
    if (this.canvasTouchId !== null && e.pointerId === this.canvasTouchId) {
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    this.releaseStick(e.pointerId);
    if (e.pointerId === this.firePointer) {
      this.firePointer = -1;
      this.touchFire = false;
    }
    if (e.pointerId === this.torpedoPointer) {
      this.torpedoPointer = -1;
      this.touchTorpedo = false;
    }
    if (this.canvasTouchId !== null && e.pointerId === this.canvasTouchId) {
      this.canvasTouchId = null;
    }
  };

  private onCanvasPointerDown = (e: PointerEvent): void => {
    if (e.pointerType === "mouse") return;
    if (this.joy.active || this.firePointer !== -1) return;
    if (this.canvasTouchId !== null && e.pointerId !== this.canvasTouchId) return;
    this.state.usingTouch = true;
    this.canvasTouchId = e.pointerId;
    this.mouseX = e.clientX;
    this.mouseY = e.clientY;
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (["Space", "Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code) || NUMPAD_MOVE.has(e.code)) {
      e.preventDefault();
    }
    keys.add(e.code);
    if (e.code === "KeyQ") this.pendingAbility = 0;
    if (e.code === "KeyE") this.pendingAbility = 2;
    if (e.code === "KeyR") this.pendingAbility = 3;
    if (!e.code.startsWith("Numpad")) {
      if (e.code === "Digit1") this.pendingSwap = 0;
      if (e.code === "Digit2") this.pendingSwap = 1;
      if (e.code === "Digit3") this.pendingSwap = 2;
      if (e.code === "Digit4") this.pendingSwap = 3;
      if (e.code === "Digit5") this.pendingSwap = 4;
      if (e.code === "Digit6") this.pendingSwap = 5;
      if (e.code === "Digit7") this.pendingSwap = 6;
    }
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
    if (this.joy.active || this.canvasTouchId !== null) return;
    const t = e.changedTouches[0];
    if (!t) return;
    this.canvasTouchId = t.identifier;
    this.mouseX = t.clientX;
    this.mouseY = t.clientY;
  };

  private onTouchMove = (e: TouchEvent): void => {
    e.preventDefault();
    if (this.joy.active) return;
    const t = this.canvasTouchId === null ? e.changedTouches[0] : [...e.changedTouches].find((touch) => touch.identifier === this.canvasTouchId);
    if (!t) return;
    this.mouseX = t.clientX;
    this.mouseY = t.clientY;
  };

  private onTouchEnd = (e: TouchEvent): void => {
    e.preventDefault();
    const ended = [...e.changedTouches].some((touch) => touch.identifier === this.canvasTouchId);
    if (ended) this.canvasTouchId = null;
  };
}
