import { audio } from "../audio";
import type { InputState } from "../input";
import { clamp, dist, rand } from "./math";

export interface TrenchHud {
  score: number;
  time: number;
  shield: number;
  torpedoes: number;
  speed: number;
  distance: number;
  locked: boolean;
  heading: number;
  won: boolean;
  lost: boolean;
  message: string;
}

interface Bolt {
  x: number;
  y: number;
  z: number;
  vz: number;
  team: "rebel" | "empire";
  torpedo?: boolean;
}

interface Foe {
  x: number;
  y: number;
  z: number;
  hp: number;
  kind: "tie" | "vader" | "turret";
  cd: number;
}

interface Spark {
  x: number;
  y: number;
  z: number;
  life: number;
  color: string;
}

export class TrenchRun {
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  shield = 100;
  torpedoes = 6;
  score = 0;
  time = 0;
  distance = 18000;
  speed = 62;
  heading = 0;
  fireCd = 0;
  torpCd = 0;
  spawnT = 0;
  vaderSpawned = false;
  won = false;
  lost = false;
  message = "";
  locked = false;
  bolts: Bolt[] = [];
  foes: Foe[] = [];
  sparks: Spark[] = [];
  stars = Array.from({ length: 80 }, () => ({ x: rand(-1, 1), y: rand(-1, 0.2), z: rand(0.2, 1) }));
  wingmen: { x: number; y: number }[] = [];

  constructor(wingmanCount = 0) {
    for (let i = 0; i < 8; i++) this.spawnTurret();
    for (let i = 0; i < 3; i++) this.spawnTie(false);
    for (let i = 0; i < wingmanCount; i++) this.wingmen.push({ x: (i - 0.5) * 1.4, y: 0.4 });
  }

  private spawnTurret(): void {
    const side = Math.random() < 0.5 ? -1 : 1;
    this.foes.push({
      x: side * 3.4,
      y: rand(-0.4, 1.1),
      z: rand(40, 160),
      hp: 18,
      kind: "turret",
      cd: rand(0.4, 1.4),
    });
  }

  private spawnTie(vader: boolean): void {
    this.foes.push({
      x: rand(-2.2, 2.2),
      y: rand(-1.4, 0.6),
      z: rand(70, 150),
      hp: vader ? 80 : 22,
      kind: vader ? "vader" : "tie",
      cd: rand(0.3, 1),
    });
    audio.tie();
  }

  update(dt: number, input: InputState): void {
    if (this.won || this.lost) return;
    this.time += dt;
    this.fireCd = Math.max(0, this.fireCd - dt);
    this.torpCd = Math.max(0, this.torpCd - dt);
    this.spawnT -= dt;
    this.message = "";

    this.vx += input.moveX * 18 * dt;
    this.vy += input.moveY * 14 * dt;
    this.vx *= 0.9;
    this.vy *= 0.9;
    this.x = clamp(this.x + this.vx * dt * 8, -2.6, 2.6);
    this.y = clamp(this.y + this.vy * dt * 8, -1.6, 1.5);
    this.heading = this.x * 12;

    this.distance = Math.max(0, this.distance - this.speed * dt * 18);
    this.locked = this.distance < 2200 && Math.abs(this.x) < 0.85 && Math.abs(this.y) < 0.7;

    if (input.firing && this.fireCd <= 0) {
      this.bolts.push({ x: this.x - 0.35, y: this.y + 0.1, z: 4, vz: 90, team: "rebel" });
      this.bolts.push({ x: this.x + 0.35, y: this.y + 0.1, z: 4, vz: 90, team: "rebel" });
      this.fireCd = 0.12;
      audio.blaster();
    }
    if (input.torpedo && this.torpCd <= 0) {
      if (this.torpedoes <= 0) this.message = "NO TORPEDOES LEFT";
      else if (!this.locked) this.message = "TARGETING COMPUTER NOT LOCKED";
      else {
        this.torpedoes -= 1;
        this.bolts.push({ x: this.x, y: this.y, z: 4, vz: 70, team: "rebel", torpedo: true });
        this.torpCd = 0.6;
        audio.torpedo();
      }
    }

    for (const b of this.bolts) b.z += b.vz * dt;
    for (const f of this.foes) {
      f.z -= this.speed * dt * (f.kind === "turret" ? 1 : 1.15);
      f.cd -= dt;
      if (f.kind !== "turret") {
        f.x += Math.sin(this.time * 1.7 + f.z) * dt * 1.4;
        f.y += Math.cos(this.time * 1.3 + f.x) * dt * 0.8;
      }
      if (f.cd <= 0 && f.z < 90 && f.z > 8) {
        this.bolts.push({
          x: f.x,
          y: f.y,
          z: f.z,
          vz: -55,
          team: "empire",
        });
        f.cd = f.kind === "vader" ? 0.45 : 0.9;
      }
      if (f.z < 3 && f.kind !== "turret" && dist(f.x, f.y, this.x, this.y) < 0.9) {
        this.shield -= 16;
        f.hp = 0;
        audio.explosion();
      }
    }

    for (const b of this.bolts) {
      if (b.team === "rebel") {
        for (const f of this.foes) {
          if (f.hp <= 0) continue;
          if (Math.abs(b.z - f.z) < 3 && dist(b.x, b.y, f.x, f.y) < (f.kind === "turret" ? 0.7 : 0.85)) {
            f.hp -= b.torpedo ? 40 : 10;
            b.z = 999;
            this.sparks.push({ x: f.x, y: f.y, z: f.z, life: 0.3, color: "#ffb347" });
            if (f.hp <= 0) {
              this.score += f.kind === "vader" ? 1500 : f.kind === "turret" ? 200 : 350;
              audio.explosion();
            }
          }
        }
        if (b.torpedo && this.locked && b.z > 18 && this.distance < 2400) {
          this.won = true;
          this.score += 5000;
          this.message = "THERMAL EXHAUST PORT DESTROYED";
          audio.explosion();
        }
      } else if (b.z < 5 && b.z > 1 && dist(b.x, b.y, this.x, this.y) < 0.7) {
        this.shield -= 8;
        b.z = -10;
        audio.clash();
      }
    }

    this.bolts = this.bolts.filter((b) => b.z > -2 && b.z < 180);
    this.foes = this.foes.filter((f) => f.hp > 0 && f.z > 2);
    this.sparks = this.sparks.filter((s) => {
      s.life -= dt;
      s.z -= this.speed * dt;
      return s.life > 0;
    });

    if (this.spawnT <= 0) {
      if (this.foes.filter((f) => f.kind === "turret").length < 7) this.spawnTurret();
      if (this.foes.filter((f) => f.kind !== "turret").length < 4) this.spawnTie(false);
      this.spawnT = 1.6;
    }
    if (!this.vaderSpawned && this.distance < 9000) {
      this.spawnTie(true);
      this.vaderSpawned = true;
      this.message = "VADER'S TIE ADVANCED INBOUND";
    }
    if (this.shield <= 0) {
      this.lost = true;
      this.message = "X-WING DESTROYED";
    }
    if (this.distance <= 0 && !this.won) {
      this.lost = true;
      this.message = "MISSED THE EXHAUST PORT";
    }
  }

  hud(): TrenchHud {
    return {
      score: this.score,
      time: this.time,
      shield: Math.max(0, this.shield),
      torpedoes: this.torpedoes,
      speed: this.speed,
      distance: this.distance,
      locked: this.locked,
      heading: this.heading,
      won: this.won,
      lost: this.lost,
      message: this.message,
    };
  }

  draw(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#050814");
    g.addColorStop(0.45, "#0a1220");
    g.addColorStop(1, "#151b24");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    for (const s of this.stars) {
      const sx = w / 2 + s.x * w * 0.5;
      const sy = h * 0.28 + s.y * h * 0.2;
      ctx.fillStyle = `rgba(255,255,255,${0.35 + s.z * 0.5})`;
      ctx.fillRect(sx, sy, 1.5, 1.5);
    }

    const vx = w / 2 - this.x * 18;
    const vy = h * 0.34 - this.y * 10;
    const project = (x: number, y: number, z: number) => {
      const f = 1 / (z * 0.035 + 0.55);
      return { x: vx + (x - this.x) * w * 0.16 * f, y: vy + (y - this.y) * h * 0.16 * f, s: f };
    };

    const near = 6;
    const far = 150;
    const fl = project(-3.8, 1.7, near);
    const fr = project(3.8, 1.7, near);
    const nl = project(-3.8, 1.7, far);
    const nr = project(3.8, 1.7, far);
    const tl = project(-3.8, -1.9, near);
    const tr = project(3.8, -1.9, near);
    const vl = project(-3.8, -1.9, far);
    const vr = project(3.8, -1.9, far);

    const fillQuad = (
      a: { x: number; y: number },
      b: { x: number; y: number },
      c: { x: number; y: number },
      d: { x: number; y: number },
      color: string,
    ) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.lineTo(d.x, d.y);
      ctx.closePath();
      ctx.fill();
    };

    fillQuad(fl, fr, nr, nl, "#2b323c");
    fillQuad(tl, fl, nl, vl, "#3d4654");
    fillQuad(tr, fr, nr, vr, "#343c48");

    for (let z = far; z > near; z -= 8) {
      const zz = z - ((this.time * this.speed * 6) % 8);
      const a = project(-3.8, 1.7, zz);
      const b = project(3.8, 1.7, zz);
      const c = project(-3.8, -1.9, zz);
      const d = project(3.8, -1.9, zz);
      ctx.strokeStyle = `rgba(170,186,204,${clamp(0.55 - zz / 280, 0.08, 0.4)})`;
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(d.x, d.y);
      ctx.stroke();
    }

    const portZ = Math.max(18, Math.min(120, this.distance / 160));
    const port = project(0, 0.35, portZ);
    ctx.fillStyle = "#1a1f28";
    ctx.beginPath();
    ctx.arc(port.x, port.y, 8 + port.s * 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = this.locked ? "#ff5a4a" : "#ffbf4a";
    ctx.stroke();

    const sorted = [...this.foes].sort((a, b) => b.z - a.z);
    for (const foe of sorted) {
      const p = project(foe.x, foe.y, foe.z);
      const sc = Math.max(0.28, Math.min(1.6, foe.kind === "turret" ? p.s * 10 : p.s * 14));
      if (foe.kind === "turret") {
        ctx.fillStyle = "#4a5564";
        ctx.fillRect(p.x - 10 * sc, p.y - 6 * sc, 20 * sc, 12 * sc);
        ctx.fillStyle = "#39ff7a";
        ctx.shadowColor = "#39ff7a";
        ctx.shadowBlur = 8;
        ctx.fillRect(p.x - 2 * sc, p.y - 2 * sc, 4 * sc, 4 * sc);
        ctx.shadowBlur = 0;
      } else {
        ctx.fillStyle = foe.kind === "vader" ? "#151820" : "#b7c0ce";
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - 8 * sc);
        ctx.lineTo(p.x + 12 * sc, p.y);
        ctx.lineTo(p.x, p.y + 6 * sc);
        ctx.lineTo(p.x - 12 * sc, p.y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = foe.kind === "vader" ? "#3a1014" : "#2b313c";
        ctx.fillRect(p.x - 2 * sc, p.y - 3 * sc, 4 * sc, 7 * sc);
      }
    }

    for (const b of this.bolts) {
      const p = project(b.x, b.y, b.z);
      ctx.fillStyle = b.torpedo ? "#ffe08a" : b.team === "rebel" ? "#ff4d5a" : "#39ff7a";
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(p.x, p.y, b.torpedo ? 6 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    for (const s of this.sparks) {
      const p = project(s.x, s.y, s.z);
      ctx.fillStyle = s.color;
      ctx.fillRect(p.x, p.y, 4, 4);
    }

    for (const wing of this.wingmen) {
      this.drawXwing(ctx, w / 2 + wing.x * 40, h * 0.78 + wing.y * 20, 0.72);
    }
    this.drawXwing(ctx, w / 2 + this.vx * 2, h * 0.82, 1);
    this.drawRadar(ctx, w, h);
  }

  private drawRadar(ctx: CanvasRenderingContext2D, _w: number, h: number): void {
    const el = document.querySelector<HTMLElement>("[data-radar]");
    const box = el?.getBoundingClientRect();
    const cx = box ? box.left + box.width / 2 : 58;
    const cy = box ? box.top + box.height / 2 : h - 64;
    const radius = box ? Math.min(box.width, box.height) / 2 - 4 : 42;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = "#5dff8a";
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6);
    ctx.lineTo(cx + 5, cy + 5);
    ctx.lineTo(cx - 5, cy + 5);
    ctx.closePath();
    ctx.fill();
    for (const foe of this.foes) {
      const rx = cx + (foe.x - this.x) * 8;
      const ry = cy - foe.z * 0.22;
      ctx.fillStyle = "#ffbf4a";
      ctx.fillRect(rx, ry, 3, 3);
    }
    ctx.restore();
  }

  private drawXwing(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = "#cfd6e2";
    ctx.beginPath();
    ctx.moveTo(0, -28);
    ctx.lineTo(10, 18);
    ctx.lineTo(-10, 18);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#8b95a8";
    ctx.fillRect(-34, -4, 68, 6);
    ctx.fillRect(-30, 8, 60, 5);
    ctx.fillStyle = "#ff4d8d";
    ctx.shadowColor = "#ff4d8d";
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.ellipse(-8, 20, 4, 7, 0, 0, Math.PI * 2);
    ctx.ellipse(8, 20, 4, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#ff4d5a";
    ctx.fillRect(-36, -5, 4, 3);
    ctx.fillRect(32, -5, 4, 3);
    ctx.restore();
  }
}
