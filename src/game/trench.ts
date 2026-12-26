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

    const vx = w / 2;
    const vy = h * 0.38;
    const project = (x: number, y: number, z: number) => {
      const f = 180 / (z + 8);
      return { x: vx + (x - this.x) * 70 * f, y: vy + (y - this.y) * 50 * f, s: f };
    };

    // trench walls and floor
    for (let z = 160; z > 4; z -= 6) {
      const zz = z - ((this.time * this.speed * 8) % 6);
      const l1 = project(-3.6, 1.6, zz);
      const r1 = project(3.6, 1.6, zz);
      const l2 = project(-3.6, -1.8, zz);
      const r2 = project(3.6, -1.8, zz);
      ctx.strokeStyle = `rgba(120,140,160,${clamp(1.2 - zz / 160, 0.08, 0.55)})`;
      ctx.beginPath();
      ctx.moveTo(l1.x, l1.y);
      ctx.lineTo(l2.x, l2.y);
      ctx.lineTo(r2.x, r2.y);
      ctx.lineTo(r1.x, r1.y);
      ctx.stroke();
    }
    ctx.fillStyle = "#2a313c";
    const fl = project(-3.6, 1.6, 8);
    const fr = project(3.6, 1.6, 8);
    const nl = project(-3.6, 1.6, 160);
    const nr = project(3.6, 1.6, 160);
    ctx.beginPath();
    ctx.moveTo(fl.x, fl.y);
    ctx.lineTo(fr.x, fr.y);
    ctx.lineTo(nr.x, nr.y);
    ctx.lineTo(nl.x, nl.y);
    ctx.closePath();
    ctx.fill();

    const port = project(0, 0.2, Math.max(12, this.distance / 140));
    ctx.strokeStyle = this.locked ? "#ff5a4a" : "#ffbf4a";
    ctx.beginPath();
    ctx.arc(port.x, port.y, 10 + (this.locked ? 4 : 0), 0, Math.PI * 2);
    ctx.stroke();

    const sorted = [...this.foes].sort((a, b) => b.z - a.z);
    for (const f of sorted) {
      const p = project(f.x, f.y, f.z);
      if (f.kind === "turret") {
        ctx.fillStyle = "#3a4554";
        ctx.fillRect(p.x - 8 * p.s * 8, p.y - 6 * p.s * 8, 16 * p.s * 8, 10 * p.s * 8);
        ctx.fillStyle = "#39ff7a";
        ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
      } else {
        ctx.fillStyle = f.kind === "vader" ? "#1a1d24" : "#9aa3b2";
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - 10 * p.s * 10);
        ctx.lineTo(p.x + 14 * p.s * 10, p.y);
        ctx.lineTo(p.x, p.y + 8 * p.s * 10);
        ctx.lineTo(p.x - 14 * p.s * 10, p.y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#2b313c";
        ctx.fillRect(p.x - 3, p.y - 4, 6, 8);
      }
    }

    for (const b of this.bolts) {
      const p = project(b.x, b.y, b.z);
      ctx.fillStyle = b.torpedo ? "#ffe08a" : b.team === "rebel" ? "#ff4d5a" : "#39ff7a";
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(p.x, p.y, b.torpedo ? 5 : 3, 0, Math.PI * 2);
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
