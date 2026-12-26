import { CHARACTERS } from "../data/characters";
import type { CharacterId } from "../data/types";
import { audio } from "../audio";
import type { InputState } from "../input";
import { clamp, dist, norm, rand } from "./math";

export type Tile = 0 | 1 | 2 | 3 | 4 | 5 | 6;
// 0 floor, 1 wall, 2 crate, 3 terminal, 4 door, 5 grate, 6 cell

export interface GroundHud {
  banner: string;
  objective: string;
  counter: string;
  message: string;
  won: boolean;
  lost: boolean;
  portraits: { id: CharacterId; hp: number; maxHp: number; active: boolean; down: boolean }[];
  abilities: { name: string; short: string; key: string; cd: number; max: number; icon: string }[];
}

export interface Actor {
  id: string;
  team: "rebel" | "empire";
  kind: "hero" | "trooper" | "officer" | "vader" | "leia";
  charId?: CharacterId;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  r: number;
  speed: number;
  facing: number;
  cd: number[];
  stun: number;
  deflect: number;
  invuln: number;
  buff: number;
  shield: number;
  down: boolean;
  attackCd: number;
  aiT: number;
  controlled: boolean;
}

export interface Shot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  dmg: number;
  team: "rebel" | "empire";
  color: string;
  reflectable: boolean;
  stun?: boolean;
}

export interface Fx {
  x: number;
  y: number;
  life: number;
  max: number;
  kind: "spark" | "boom" | "ring" | "beam" | "smoke" | "text";
  color: string;
  text?: string;
  tx?: number;
  ty?: number;
}

export interface Terminal {
  x: number;
  y: number;
  progress: number;
  done: boolean;
  label: string;
}

const TILE = 28;

export class GroundMission {
  act: 1 | 2;
  map: Tile[][] = [];
  w = 0;
  h = 0;
  actors: Actor[] = [];
  shots: Shot[] = [];
  fx: Fx[] = [];
  terminals: Terminal[] = [];
  squad: CharacterId[];
  active = 0;
  camX = 0;
  camY = 0;
  time = 0;
  wave = 0;
  spawnT = 0;
  vaderHold = 0;
  leiaRescued = false;
  doorOpen = false;
  won = false;
  lost = false;
  message = "";
  senseT = 0;
  smoke: { x: number; y: number; t: number }[] = [];
  banner: string;
  objective: string;
  aimProjector: ((sx: number, sy: number, viewW: number, viewH: number) => { x: number; y: number }) | null = null;
  moveProjector: ((mx: number, my: number) => { x: number; y: number }) | null = null;

  constructor(act: 1 | 2, squad: CharacterId[], banner: string, objective: string) {
    this.act = act;
    this.squad = squad.slice(0, 4);
    while (this.squad.length < 4) this.squad.push("luke");
    this.banner = banner;
    this.objective = objective;
    this.buildMap();
    this.spawnSquad();
    this.spawnStartEnemies();
  }

  private buildMap(): void {
    if (this.act === 1) {
      this.w = 36;
      this.h = 26;
      this.map = Array.from({ length: this.h }, (_, y) =>
        Array.from({ length: this.w }, (_, x) => (x === 0 || y === 0 || x === this.w - 1 || y === this.h - 1 ? 1 : 0)),
      );
      for (let x = 4; x < 14; x++) {
        this.map[4]![x] = 2;
        this.map[21]![x] = 2;
      }
      for (let y = 7; y < 12; y++) this.map[y]![5] = 2;
      this.map[3]![18] = 3;
      this.terminals.push({ x: 18, y: 3, progress: 0, done: false, label: "TRACTOR BEAM" });
      this.map[12]![this.w - 2] = 4;
      for (let y = 10; y < 16; y++) this.map[y]![this.w - 2] = 4;
    } else {
      this.w = 42;
      this.h = 18;
      this.map = Array.from({ length: this.h }, (_, y) =>
        Array.from({ length: this.w }, (_, x) => {
          if (x === 0 || y === 0 || x === this.w - 1 || y === this.h - 1) return 1;
          if (y === 1 || y === this.h - 2) return 1;
          if ((x === 10 || x === 20 || x === 30) && (y < 6 || y > 11)) return 1;
          if (y === 8 && x % 5 === 0) return 5;
          return 0;
        }),
      );
      const spots = [
        [8, 4],
        [18, 13],
        [28, 4],
      ] as const;
      spots.forEach(([x, y], i) => {
        this.map[y]![x] = 3;
        this.terminals.push({ x, y, progress: 0, done: false, label: `TERMINAL ${i + 1}` });
      });
      this.map[8]![36] = 6;
      this.map[9]![this.w - 2] = 4;
      this.map[8]![this.w - 2] = 4;
      this.map[7]![this.w - 2] = 4;
    }
  }

  private spawnSquad(): void {
    const sx = this.act === 1 ? 12 : 3;
    const sy = this.act === 1 ? 20 : 8;
    this.squad.forEach((id, i) => {
      const def = CHARACTERS[id];
      this.actors.push({
        id: `p${i}`,
        team: "rebel",
        kind: "hero",
        charId: id,
        x: sx + i * 0.8,
        y: sy + (i % 2) * 0.7,
        hp: def.maxHp,
        maxHp: def.maxHp,
        r: def.radius / TILE,
        speed: def.speed / TILE,
        facing: 0,
        cd: [0, 0, 0, 0],
        stun: 0,
        deflect: 0,
        invuln: 1.6,
        buff: 0,
        shield: 0,
        down: false,
        attackCd: 0,
        aiT: 0,
        controlled: i === 0,
      });
    });
    if (this.act === 2) {
      this.actors.push({
        id: "leia-npc",
        team: "rebel",
        kind: "leia",
        charId: "leia",
        x: 36,
        y: 8,
        hp: 80,
        maxHp: 80,
        r: 0.4,
        speed: 0,
        facing: 0,
        cd: [0, 0, 0, 0],
        stun: 0,
        deflect: 0,
        invuln: 99,
        buff: 0,
        shield: 0,
        down: false,
        attackCd: 0,
        aiT: 0,
        controlled: false,
      });
    }
  }

  private spawnStartEnemies(): void {
    if (this.act === 1) {
      this.spawnWave(4, 1);
    } else {
      this.spawnWave(5, 1);
    }
  }

  private spawnWave(troopers: number, officers: number): void {
    for (let i = 0; i < troopers; i++) this.spawnEnemy("trooper");
    for (let i = 0; i < officers; i++) this.spawnEnemy("officer");
    this.wave += 1;
  }

  private spawnEnemy(kind: "trooper" | "officer" | "vader"): void {
    let x = this.act === 1 ? rand(20, 32) : rand(14, 38);
    let y = this.act === 1 ? rand(4, 18) : rand(4, 13);
    for (let n = 0; n < 20 && this.solid(x, y); n++) {
      x = rand(8, this.w - 4);
      y = rand(3, this.h - 3);
    }
    const hp = kind === "vader" ? 520 : kind === "officer" ? 55 : 42;
    this.actors.push({
      id: `${kind}-${Math.random().toString(36).slice(2, 7)}`,
      team: "empire",
      kind,
      x,
      y,
      hp,
      maxHp: hp,
      r: kind === "vader" ? 0.5 : 0.4,
      speed: kind === "vader" ? 3.4 : kind === "officer" ? 2.6 : 3.1,
      facing: Math.PI,
      cd: [0, 0, 0, 0],
      stun: 0,
      deflect: kind === "vader" ? 0.2 : 0,
      invuln: 0,
      buff: 0,
      shield: 0,
      down: false,
      attackCd: rand(0.2, 1),
      aiT: 0,
      controlled: false,
    });
  }

  solid(x: number, y: number): boolean {
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    if (tx < 0 || ty < 0 || tx >= this.w || ty >= this.h) return true;
    const t = this.map[ty]![tx]!;
    if (t === 1 || t === 2) return true;
    if (t === 4 && !this.doorOpen) return true;
    if (t === 6 && !this.leiaRescued) return true;
    return false;
  }

  hero(): Actor {
    return this.actors.find((a) => a.id === `p${this.active}`) ?? this.actors[0]!;
  }

  setActive(i: number): void {
    if (i < 0 || i > 3) return;
    const next = this.actors.find((a) => a.id === `p${i}`);
    if (!next || next.down) return;
    this.actors.forEach((a) => {
      if (a.kind === "hero") a.controlled = false;
    });
    next.controlled = true;
    this.active = i;
    if (CHARACTERS[next.charId!].weapon === "saber") audio.startHum();
    else audio.stopHum();
  }

  cycleSwap(): void {
    for (let n = 1; n <= 4; n++) {
      const i = (this.active + n) % 4;
      const a = this.actors.find((h) => h.id === `p${i}`);
      if (a && !a.down) {
        this.setActive(i);
        return;
      }
    }
  }

  update(dt: number, input: InputState, viewW: number, viewH: number): void {
    if (this.won || this.lost) return;
    this.time += dt;
    this.senseT = Math.max(0, this.senseT - dt);
    this.spawnT -= dt;
    this.message = "";

    if (input.swap !== null) this.setActive(input.swap);
    if (input.tabSwap) this.cycleSwap();

    const player = this.hero();
    this.controlHero(player, input, dt, viewW, viewH);
    if (input.ability !== null) this.cast(player, input.ability);
    if (input.firing && player.attackCd <= 0) this.basicAttack(player, input, viewW, viewH);

    for (const a of this.actors) {
      a.cd = a.cd.map((c) => Math.max(0, c - dt));
      a.stun = Math.max(0, a.stun - dt);
      a.deflect = Math.max(0, a.deflect - dt);
      a.invuln = Math.max(0, a.invuln - dt);
      a.buff = Math.max(0, a.buff - dt);
      a.attackCd = Math.max(0, a.attackCd - dt);
      if (a.kind === "hero" && !a.controlled && !a.down) this.aiHero(a, dt);
      if (a.team === "empire" && !a.down) this.aiEnemy(a, dt);
    }

    this.updateShots(dt);
    this.updateTerminals(dt);
    this.updateObjectives(dt);
    this.fx = this.fx.filter((f) => {
      f.life -= dt;
      return f.life > 0;
    });
    this.smoke = this.smoke.filter((s) => {
      s.t -= dt;
      return s.t > 0;
    });

    this.followCam(dt);

    const living = this.actors.filter((a) => a.kind === "hero" && !a.down);
    if (living.length === 0) {
      this.lost = true;
      this.message = "SQUAD DOWN";
      audio.stopHum();
    } else if (player.down) {
      this.cycleSwap();
    }
  }

  private controlHero(a: Actor, input: InputState, dt: number, viewW: number, viewH: number): void {
    if (a.down || a.stun > 0) return;
    const world = this.screenMoveToWorld(input.moveX, input.moveY);
    this.tryMove(a, world.x * a.speed * dt, world.y * a.speed * dt);
    const aim = this.screenToWorld(input.aimX, input.aimY, viewW, viewH);
    a.facing = Math.atan2(aim.y - a.y, aim.x - a.x);
  }

  private screenMoveToWorld(mx: number, my: number): { x: number; y: number } {
    if (this.moveProjector) return this.moveProjector(mx, my);
    // Inverse of isometric: sx = (x-y)*TILE, sy = (x+y)*TILE*0.5
    const x = my + mx;
    const y = my - mx;
    return norm(x, y);
  }

  private tryMove(a: Actor, dx: number, dy: number): void {
    const nx = a.x + dx;
    const ny = a.y + dy;
    if (!this.solid(nx, a.y) && !this.solid(nx, a.y + a.r) && !this.solid(nx, a.y - a.r)) a.x = nx;
    if (!this.solid(a.x, ny) && !this.solid(a.x + a.r, ny) && !this.solid(a.x - a.r, ny)) a.y = ny;
    a.x = clamp(a.x, 1.2, this.w - 1.2);
    a.y = clamp(a.y, 1.2, this.h - 1.2);
  }

  private nearestEnemy(a: Actor): Actor | undefined {
    let best: Actor | undefined;
    let bestD = 999;
    for (const e of this.actors) {
      if (e.team === a.team || e.down || e.kind === "leia") continue;
      const d = dist(a.x, a.y, e.x, e.y);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  private aiHero(a: Actor, dt: number): void {
    const leader = this.hero();
    const slot = Number(a.id.slice(1));
    const ox = Math.cos(this.time * 0.7 + slot) * 1.3 - 1.1;
    const oy = Math.sin(this.time * 0.7 + slot) * 1.1 + (slot - 1.5) * 0.45;
    const tx = leader.x + ox;
    const ty = leader.y + oy;
    const d = dist(a.x, a.y, tx, ty);
    if (d > 0.4) {
      const n = norm(tx - a.x, ty - a.y);
      this.tryMove(a, n.x * a.speed * 0.92 * dt, n.y * a.speed * 0.92 * dt);
    }
    const threat = this.shots.find((s) => s.team === "empire" && dist(s.x, s.y, a.x, a.y) < 1.4);
    if (threat) {
      this.tryMove(a, -threat.vy * dt * 2.2, threat.vx * dt * 2.2);
    }
    const enemy = this.nearestEnemy(a);
    if (enemy && dist(a.x, a.y, enemy.x, enemy.y) < 9) {
      a.facing = Math.atan2(enemy.y - a.y, enemy.x - a.x);
      if (a.attackCd <= 0) this.basicAttack(a, null, 0, 0);
      if (a.charId === "r2" || a.charId === "c3po") {
        const term = this.terminals.find((t) => !t.done && dist(a.x, a.y, t.x + 0.5, t.y + 0.5) < 2.2);
        if (term) this.cast(a, 0);
      } else if (a.cd[2]! <= 0 && Math.random() < 0.01) this.cast(a, 2);
    }
  }

  private aiEnemy(a: Actor, dt: number): void {
    if (a.stun > 0) return;
    const chatter = this.actors.find((h) => h.charId === "c3po" && h.buff > 0 && !h.down);
    const target =
      chatter ??
      this.actors
        .filter((h) => h.team === "rebel" && !h.down && h.kind !== "leia")
        .sort((p, q) => dist(a.x, a.y, p.x, p.y) - dist(a.x, a.y, q.x, q.y))[0];
    if (!target) return;
    const d = dist(a.x, a.y, target.x, target.y);
    a.facing = Math.atan2(target.y - a.y, target.x - a.x);
    const inSmoke = this.smoke.some((s) => dist(s.x, s.y, a.x, a.y) < 2.4);
    if (inSmoke && a.kind !== "vader") return;
    if (a.kind === "vader") {
      if (d > 1.1) {
        const n = norm(target.x - a.x, target.y - a.y);
        this.tryMove(a, n.x * a.speed * dt, n.y * a.speed * dt);
      } else if (a.attackCd <= 0) {
        this.hurt(target, 10, a);
        a.attackCd = 0.85;
        audio.clash();
        this.burst(target.x, target.y, "#ff4d5a", "spark");
      }
      if (a.attackCd <= 0.05 && Math.random() < 0.01) {
        this.forcePush(a, 3.2, 10);
      }
      return;
    }
    const prefer = a.kind === "officer" ? 6.5 : 5.2;
    const n = norm(target.x - a.x, target.y - a.y);
    if (d > prefer) this.tryMove(a, n.x * a.speed * dt, n.y * a.speed * dt);
    else if (d < prefer - 1.5) this.tryMove(a, -n.x * a.speed * dt, -n.y * a.speed * dt);
    else this.tryMove(a, -n.y * a.speed * 0.6 * dt, n.x * a.speed * 0.6 * dt);
    if (a.attackCd <= 0 && d < 10) {
      this.fire(a, target.x, target.y, a.kind === "officer" ? 5 : 6, "#ff4d4d", true);
      a.attackCd = a.kind === "officer" ? 1.45 : 1.25;
      audio.blaster();
    }
  }

  private basicAttack(a: Actor, input: InputState | null, viewW: number, viewH: number): void {
    if (a.down) return;
    const def = a.charId ? CHARACTERS[a.charId] : null;
    if (input) {
      const aim = this.screenToWorld(input.aimX, input.aimY, viewW, viewH);
      a.facing = Math.atan2(aim.y - a.y, aim.x - a.x);
    }
    if (!def || def.weapon === "saber") {
      this.melee(a, 18, 1.35);
      a.attackCd = 0.38;
      audio.saber();
    } else if (def.weapon === "bowcaster") {
      this.fire(a, a.x + Math.cos(a.facing) * 8, a.y + Math.sin(a.facing) * 8, 16, "#ffb347", false);
      a.attackCd = 0.48;
      audio.bowcaster();
    } else if (def.weapon === "droid") {
      if (a.charId === "r2") this.cast(a, 0);
      else this.cast(a, 0);
      a.attackCd = 0.3;
    } else {
      this.fire(a, a.x + Math.cos(a.facing) * 8, a.y + Math.sin(a.facing) * 8, 12, "#ff5a5a", false);
      a.attackCd = 0.28;
      audio.blaster();
    }
  }

  cast(a: Actor, index: number): void {
    if (a.down || a.stun > 0 || !a.charId) return;
    const def = CHARACTERS[a.charId];
    const ab = def.abilities[index];
    if (!ab || a.cd[index]! > 0) return;
    a.cd[index] = ab.cooldown;
    const id = ab.id;
    if (id === "saber") {
      this.melee(a, 22, 1.5);
      audio.saber();
    } else if (id === "push") {
      this.forcePush(a, 4.2, 14);
      audio.force();
    } else if (id === "sense") {
      this.senseT = 6;
      a.buff = 6;
      audio.force();
    } else if (id === "deflect") {
      a.deflect = 2.6;
      audio.clash();
    } else if (id === "mind") {
      for (const e of this.actors) {
        if (e.team === "empire" && dist(a.x, a.y, e.x, e.y) < 5) e.stun = 3.2;
      }
      this.burst(a.x, a.y, "#c9a6ff", "ring");
      audio.force();
    } else if (id === "dl44" || id === "precision") {
      this.fire(a, a.x + Math.cos(a.facing) * 10, a.y + Math.sin(a.facing) * 10, id === "precision" ? 16 : 18, "#ff6b6b", false);
      audio.blaster();
    } else if (id === "fan") {
      for (let i = -2; i <= 2; i++) {
        const ang = a.facing + i * 0.16;
        this.shots.push({
          x: a.x,
          y: a.y,
          vx: Math.cos(ang) * 11,
          vy: Math.sin(ang) * 11,
          life: 0.9,
          dmg: 9,
          team: "rebel",
          color: "#ffd36b",
          reflectable: false,
        });
      }
      audio.blaster();
    } else if (id === "det") {
      const tx = a.x + Math.cos(a.facing) * 3.2;
      const ty = a.y + Math.sin(a.facing) * 3.2;
      this.explode(tx, ty, 2.4, 34);
    } else if (id === "roll" || id === "dash" || id === "thruster" || id === "shuffle") {
      a.invuln = 0.45;
      this.tryMove(a, Math.cos(a.facing) * 2.4, Math.sin(a.facing) * 2.4);
      audio.force();
    } else if (id === "bow") {
      this.fire(a, a.x + Math.cos(a.facing) * 10, a.y + Math.sin(a.facing) * 10, 20, "#ffb347", false);
      audio.bowcaster();
    } else if (id === "charge") {
      this.fire(a, a.x + Math.cos(a.facing) * 10, a.y + Math.sin(a.facing) * 10, 32, "#ffe08a", false);
      audio.bowcaster();
    } else if (id === "roar") {
      for (const e of this.actors) {
        if (e.team === "empire" && dist(a.x, a.y, e.x, e.y) < 4.5) {
          const n = norm(e.x - a.x, e.y - a.y);
          e.x += n.x * 1.6;
          e.y += n.y * 1.6;
          this.hurt(e, 10, a);
        }
      }
      for (const h of this.actors) if (h.kind === "hero") h.buff = 5;
      this.burst(a.x, a.y, "#e8a15a", "ring");
      audio.force();
    } else if (id === "slam") {
      this.explode(a.x, a.y, 2.2, 26);
    } else if (id === "stun" || id === "shock") {
      const enemy = this.nearestEnemy(a);
      if (enemy) {
        enemy.stun = 2.4;
        this.hurt(enemy, 12, a);
        this.fx.push({ x: a.x, y: a.y, tx: enemy.x, ty: enemy.y, life: 0.2, max: 0.2, kind: "beam", color: "#7ee7ff" });
      }
      audio.clash();
    } else if (id === "rally") {
      for (const h of this.actors) {
        if (h.kind === "hero") {
          h.hp = Math.min(h.maxHp, h.hp + 28);
          h.shield = 30;
          if (h.down && h.hp > 0) h.down = false;
        }
      }
      audio.ui();
    } else if (id === "slice" || id === "override") {
      const term = this.terminals.find((t) => !t.done && dist(a.x, a.y, t.x + 0.5, t.y + 0.5) < (id === "override" ? 3.4 : 2.3));
      if (term) {
        term.progress += id === "slice" ? 18 : 12;
        this.fx.push({
          x: a.x,
          y: a.y,
          tx: term.x + 0.5,
          ty: term.y + 0.5,
          life: 0.18,
          max: 0.18,
          kind: "beam",
          color: "#3ec6ff",
        });
        audio.slice();
        if (a.charId === "r2") audio.r2();
      } else {
        a.cd[index] = 0.15;
      }
    } else if (id === "smoke") {
      this.smoke.push({ x: a.x, y: a.y, t: 4.5 });
      audio.force();
    } else if (id === "chatter") {
      a.buff = 4;
      audio.r2();
    } else if (id === "shield") {
      for (const h of this.actors) if (h.kind === "hero") h.shield = Math.max(h.shield, 36);
      audio.ui();
    }
  }

  private melee(a: Actor, dmg: number, range: number): void {
    for (const e of this.actors) {
      if (e.team === a.team || e.down) continue;
      const d = dist(a.x, a.y, e.x, e.y);
      if (d > range) continue;
      const ang = Math.atan2(e.y - a.y, e.x - a.x);
      let diff = Math.abs(ang - a.facing);
      while (diff > Math.PI) diff -= Math.PI * 2;
      if (Math.abs(diff) < 1.1) {
        this.hurt(e, dmg + (a.buff > 0 ? 6 : 0), a);
        this.burst(e.x, e.y, "#9be7ff", "spark");
      }
    }
  }

  private forcePush(a: Actor, range: number, dmg: number): void {
    for (const e of this.actors) {
      if (e.team === a.team || e.down) continue;
      if (dist(a.x, a.y, e.x, e.y) < range) {
        const n = norm(e.x - a.x, e.y - a.y);
        e.x += n.x * 1.8;
        e.y += n.y * 1.8;
        this.hurt(e, dmg, a);
      }
    }
    this.burst(a.x + Math.cos(a.facing) * 1.5, a.y + Math.sin(a.facing) * 1.5, "#b9f3ff", "ring");
  }

  private fire(a: Actor, tx: number, ty: number, dmg: number, color: string, reflectable: boolean): void {
    const n = norm(tx - a.x, ty - a.y);
    this.shots.push({
      x: a.x,
      y: a.y,
      vx: n.x * 12,
      vy: n.y * 12,
      life: 1.1,
      dmg: dmg + (a.buff > 0 ? 4 : 0),
      team: a.team,
      color,
      reflectable,
    });
  }

  private updateShots(dt: number): void {
    for (const s of this.shots) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      if (this.solid(s.x, s.y)) s.life = 0;
      for (const a of this.actors) {
        if (a.down || a.team === s.team || a.kind === "leia") continue;
        if (dist(s.x, s.y, a.x, a.y) < a.r + 0.18) {
          if (a.deflect > 0 && s.reflectable) {
            s.team = "rebel";
            s.vx *= -1;
            s.vy *= -1;
            s.color = "#9be7ff";
            s.reflectable = false;
            audio.clash();
            this.burst(a.x, a.y, "#ffffff", "spark");
            continue;
          }
          this.hurt(a, s.dmg, null);
          s.life = 0;
          this.burst(s.x, s.y, s.color, "spark");
        }
      }
    }
    this.shots = this.shots.filter((s) => s.life > 0);
  }

  private hurt(a: Actor, dmg: number, _src: Actor | null): void {
    if (a.invuln > 0 || a.down) return;
    let left = dmg;
    if (a.shield > 0) {
      const use = Math.min(a.shield, left);
      a.shield -= use;
      left -= use;
    }
    a.hp -= left;
    if (a.hp <= 0) {
      a.hp = 0;
      a.down = true;
      this.burst(a.x, a.y, a.team === "empire" ? "#ffb347" : "#7ee7ff", "boom");
      if (a.team === "empire") audio.explosion();
    }
  }

  private explode(x: number, y: number, r: number, dmg: number): void {
    for (const e of this.actors) {
      if (e.down || e.kind === "leia") continue;
      if (dist(x, y, e.x, e.y) < r) this.hurt(e, dmg, null);
    }
    this.burst(x, y, "#ffb347", "boom");
    audio.explosion();
  }

  private burst(x: number, y: number, color: string, kind: Fx["kind"]): void {
    this.fx.push({ x, y, life: 0.35, max: 0.35, kind, color });
  }

  private updateTerminals(dt: number): void {
    for (const t of this.terminals) {
      if (t.done) continue;
      const helper = this.actors.find(
        (a) => a.kind === "hero" && !a.down && dist(a.x, a.y, t.x + 0.5, t.y + 0.5) < 1.6,
      );
      if (helper && helper.charId !== "r2" && helper.charId !== "c3po") t.progress += dt * 8;
      if (t.progress >= 100) {
        t.done = true;
        t.progress = 100;
        audio.r2();
        this.message = `${t.label} SLICED`;
      }
    }
  }

  private updateObjectives(dt: number): void {
    const livingEnemies = this.actors.filter((a) => a.team === "empire" && !a.down);
    if (this.act === 1) {
      if (this.wave < 3 && livingEnemies.length === 0 && this.spawnT <= 0) {
        this.spawnWave(3 + this.wave, 1);
        this.spawnT = 1.2;
        this.message = "IMPERIAL REINFORCEMENTS";
        audio.alarm();
      }
      const sliced = this.terminals.every((t) => t.done);
      if (sliced && !this.actors.some((a) => a.kind === "vader" && !a.down) && this.vaderHold === 0) {
        this.spawnEnemy("vader");
        this.vaderHold = 18;
        this.message = "DARTH VADER HAS ARRIVED";
        audio.alarm();
      }
      if (this.vaderHold > 0) {
        this.vaderHold -= dt;
        const vader = this.actors.find((a) => a.kind === "vader");
        if (vader && vader.down) this.vaderHold = 0;
        if (this.vaderHold <= 0) {
          this.doorOpen = true;
          this.message = "TRACTOR BEAM DOWN — REACH THE CORRIDOR";
        }
      }
      const p = this.hero();
      if (this.doorOpen && p.x > this.w - 3.2) {
        this.won = true;
        this.message = "HANGAR SECURED";
        audio.stopHum();
      }
    } else {
      const sliced = this.terminals.filter((t) => t.done).length;
      if (sliced >= 3 && !this.leiaRescued) {
        const p = this.hero();
        if (dist(p.x, p.y, 36, 8) < 2.2) {
          this.leiaRescued = true;
          this.message = "PRINCESS LEIA RESCUED";
          audio.ui();
          const npc = this.actors.find((a) => a.id === "leia-npc");
          if (npc) npc.invuln = 0;
        } else {
          this.message = "CELL OPEN — RESCUE LEIA";
        }
      }
      if (this.leiaRescued) {
        const npc = this.actors.find((a) => a.id === "leia-npc");
        const p = this.hero();
        if (npc) {
          const n = norm(p.x - npc.x, p.y - npc.y);
          npc.x += n.x * 3.4 * dt;
          npc.y += n.y * 3.4 * dt;
        }
        this.doorOpen = true;
      }
      if (livingEnemies.length < 3 && this.spawnT <= 0 && this.wave < 5) {
        this.spawnWave(4, 1);
        this.spawnT = 2;
      }
      const p = this.hero();
      if (this.doorOpen && this.leiaRescued && p.x > this.w - 3.2) {
        this.won = true;
        this.message = "DETENTION BLOCK ESCAPED";
        audio.stopHum();
      }
    }
  }

  followCam(dt: number): void {
    const player = this.hero();
    const iso = this.toScreen(player.x, player.y, 0, 0);
    this.camX += (iso.x - this.camX) * Math.min(1, dt * 6);
    this.camY += (iso.y - this.camY) * Math.min(1, dt * 6);
  }

  hud(): GroundHud {
    const portraits = this.squad.map((id, i) => {
      const a = this.actors.find((h) => h.id === `p${i}`)!;
      return { id, hp: a.hp, maxHp: a.maxHp, active: i === this.active, down: a.down };
    });
    const hero = this.hero();
    const def = CHARACTERS[hero.charId!];
    const abilities = def.abilities.map((ab, i) => ({
      name: ab.name,
      short: ab.short,
      key: ab.key,
      cd: hero.cd[i]!,
      max: ab.cooldown,
      icon: ab.icon,
    }));
    let counter = "";
    if (this.act === 1) {
      const sliced = this.terminals.filter((t) => t.done).length;
      counter = this.doorOpen ? "REACH THE CORRIDOR" : `${sliced}/1 TRACTOR BEAM`;
      if (this.vaderHold > 0) counter = `HOLD VADER ${Math.ceil(this.vaderHold)}s`;
    } else {
      const sliced = this.terminals.filter((t) => t.done).length;
      counter = `${sliced}/3 TERMINALS SLICED`;
      if (sliced >= 3 && !this.leiaRescued) counter = "RESCUE PRINCESS LEIA";
      if (this.leiaRescued) counter = "ESCAPE THE BLOCK";
    }
    return {
      banner: this.banner,
      objective: this.objective,
      counter,
      message: this.message,
      won: this.won,
      lost: this.lost,
      portraits,
      abilities,
    };
  }

  toScreen(x: number, y: number, camX: number, camY: number): { x: number; y: number } {
    return { x: (x - y) * TILE - camX, y: (x + y) * TILE * 0.5 - camY };
  }

  screenToWorld(sx: number, sy: number, viewW: number, viewH: number): { x: number; y: number } {
    if (this.aimProjector) return this.aimProjector(sx, sy, viewW, viewH);
    const x = sx - viewW / 2 + this.camX;
    const y = sy - viewH / 2 + this.camY;
    const wx = (y / (TILE * 0.5) + x / TILE) / 2;
    const wy = (y / (TILE * 0.5) - x / TILE) / 2;
    return { x: wx, y: wy };
  }

  draw(ctx: CanvasRenderingContext2D, viewW: number, viewH: number): void {
    ctx.fillStyle = this.act === 1 ? "#0b1018" : "#07090f";
    ctx.fillRect(0, 0, viewW, viewH);
    const ox = viewW / 2;
    const oy = viewH / 2;

    const tiles: { x: number; y: number; t: Tile }[] = [];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) tiles.push({ x, y, t: this.map[y]![x]! });
    tiles.sort((a, b) => a.x + a.y - (b.x + b.y));
    for (const tile of tiles) this.drawTile(ctx, tile.x, tile.y, tile.t, ox, oy);

    if (this.act === 2) {
      this.drawLabel(ctx, 20, 2.2, "DETENTION BLOCK AA-23", ox, oy, "#d7dde8");
      this.drawLabel(ctx, this.w - 4.5, 6.2, "AA-23 AUTHORIZED PERSONNEL ONLY", ox, oy, "#f5d76e");
    } else {
      this.drawLabel(ctx, 16, 2.2, "HANGAR BAY 327", ox, oy, "#d7dde8");
      this.drawFreighter(ctx, ox, oy);
    }

    const drawables: { z: number; draw: () => void }[] = [];
    for (const s of this.smoke) {
      drawables.push({
        z: s.x + s.y,
        draw: () => {
          const p = this.toScreen(s.x, s.y, this.camX, this.camY);
          ctx.fillStyle = "rgba(180,190,210,0.28)";
          ctx.beginPath();
          ctx.ellipse(p.x + ox, p.y + oy, 46, 24, 0, 0, Math.PI * 2);
          ctx.fill();
        },
      });
    }
    for (const a of this.actors) {
      if (a.kind === "leia" && this.leiaRescued === false && this.act === 2) {
        /* drawn */
      }
      drawables.push({ z: a.x + a.y + 0.2, draw: () => this.drawActor(ctx, a, ox, oy) });
    }
    for (const s of this.shots) {
      drawables.push({
        z: s.x + s.y + 0.4,
        draw: () => {
          const p = this.toScreen(s.x, s.y, this.camX, this.camY);
          ctx.fillStyle = s.color;
          ctx.shadowColor = s.color;
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.ellipse(p.x + ox, p.y + oy, 6, 3, Math.atan2(s.vy, s.vx), 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
        },
      });
    }
    drawables.sort((a, b) => a.z - b.z);
    for (const d of drawables) d.draw();

    for (const f of this.fx) this.drawFx(ctx, f, ox, oy);

    if (this.senseT > 0) {
      for (const t of this.terminals) {
        const p = this.toScreen(t.x + 0.5, t.y + 0.5, this.camX, this.camY);
        ctx.strokeStyle = "#7ee7ff";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x + ox, p.y + oy - 18, 16 + Math.sin(this.time * 8) * 3, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  private drawTile(ctx: CanvasRenderingContext2D, x: number, y: number, t: Tile, ox: number, oy: number): void {
    const p = this.toScreen(x, y, this.camX, this.camY);
    const sx = p.x + ox;
    const sy = p.y + oy;
    const hw = TILE;
    const hh = TILE * 0.5;
    const iso = (fill: string, stroke?: string) => {
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + hw, sy + hh);
      ctx.lineTo(sx, sy + hh * 2);
      ctx.lineTo(sx - hw, sy + hh);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.stroke();
      }
    };
    if (t === 1) {
      iso(this.act === 2 ? "#1a2230" : "#151b27", "#2a3548");
      ctx.fillStyle = this.act === 2 ? "#243044" : "#1c2433";
      ctx.fillRect(sx - 2, sy - 18, 4, 22);
      if (this.act === 2 && (x + y) % 4 === 0) {
        ctx.fillStyle = "rgba(230,240,255,0.85)";
        ctx.fillRect(sx - 1.5, sy - 26, 3, 22);
      }
      return;
    }
    const floor = t === 5 ? "#1a2420" : (x + y) % 2 === 0 ? "#2a3344" : "#242c3b";
    iso(floor, "rgba(255,255,255,0.04)");
    if (t === 2) {
      ctx.fillStyle = "#6a7386";
      ctx.beginPath();
      ctx.moveTo(sx, sy - 8);
      ctx.lineTo(sx + 12, sy + 2);
      ctx.lineTo(sx, sy + 12);
      ctx.lineTo(sx - 12, sy + 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#c5cede";
      ctx.stroke();
    }
    if (t === 3) {
      const term = this.terminals.find((tm) => tm.x === x && tm.y === y);
      ctx.fillStyle = term?.done ? "#1f6f4a" : "#12384a";
      ctx.fillRect(sx - 9, sy - 6, 18, 16);
      ctx.fillStyle = term?.done ? "#5dffb0" : "#3ec6ff";
      ctx.fillRect(sx - 6, sy - 2, 12, 6);
    }
    if (t === 4) {
      ctx.fillStyle = this.doorOpen ? "#1d3a2a" : "#3a2030";
      ctx.fillRect(sx - 12, sy - 16, 24, 28);
    }
    if (t === 6) {
      ctx.strokeStyle = this.leiaRescued ? "#5dffb0" : "#ff6b7a";
      ctx.strokeRect(sx - 12, sy - 10, 24, 22);
    }
  }

  private drawFreighter(ctx: CanvasRenderingContext2D, ox: number, oy: number): void {
    const p = this.toScreen(8.5, 16.5, this.camX, this.camY);
    const x = p.x + ox;
    const y = p.y + oy;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = "#8b93a3";
    ctx.beginPath();
    ctx.ellipse(0, 0, 54, 22, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#c5cede";
    ctx.beginPath();
    ctx.ellipse(18, -8, 16, 10, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3a4252";
    ctx.fillRect(-8, -4, 18, 8);
    ctx.restore();
  }

  private drawLabel(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, ox: number, oy: number, color: string): void {
    const p = this.toScreen(x, y, this.camX, this.camY);
    ctx.fillStyle = color;
    ctx.font = "bold 11px Trebuchet MS";
    ctx.textAlign = "center";
    ctx.fillText(text, p.x + ox, p.y + oy);
  }

  private drawActor(ctx: CanvasRenderingContext2D, a: Actor, ox: number, oy: number): void {
    const p = this.toScreen(a.x, a.y, this.camX, this.camY);
    const x = p.x + ox;
    const y = p.y + oy;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1.25, 1.25);
    ctx.translate(-x, -y);
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath();
    ctx.ellipse(x, y + 8, 12, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    if (a.down) ctx.globalAlpha = 0.4;
    if (a.kind === "trooper") this.drawTrooper(ctx, x, y, a.facing);
    else if (a.kind === "officer") this.drawOfficer(ctx, x, y);
    else if (a.kind === "vader") this.drawVader(ctx, x, y, a);
    else if (a.kind === "leia") this.drawHero(ctx, x, y, "leia", a);
    else this.drawHero(ctx, x, y, a.charId!, a);
    ctx.globalAlpha = 1;
    if (a.deflect > 0) {
      ctx.strokeStyle = "rgba(180,230,255,0.8)";
      ctx.beginPath();
      ctx.arc(x, y - 8, 18, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (a.team === "empire" || a.kind === "hero") {
      ctx.fillStyle = "#1a2030";
      ctx.fillRect(x - 12, y - 28, 24, 3);
      ctx.fillStyle = a.team === "empire" ? "#ff5a5a" : "#5dffb0";
      ctx.fillRect(x - 12, y - 28, 24 * (a.hp / a.maxHp), 3);
    }
    ctx.restore();
  }

  private drawHero(ctx: CanvasRenderingContext2D, x: number, y: number, id: CharacterId, a: Actor): void {
    const def = CHARACTERS[id];
    if (id === "r2") {
      ctx.fillStyle = "#dfe7f2";
      ctx.fillRect(x - 8, y - 16, 16, 18);
      ctx.fillStyle = "#3a6ea5";
      ctx.beginPath();
      ctx.arc(x, y - 16, 8, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = "#3ec6ff";
      ctx.fillRect(x - 3, y - 18, 6, 3);
      return;
    }
    if (id === "c3po") {
      ctx.fillStyle = "#e0b84a";
      ctx.fillRect(x - 7, y - 18, 14, 20);
      ctx.beginPath();
      ctx.arc(x, y - 20, 6, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.fillStyle = def.color;
    ctx.fillRect(x - 7, y - 16, 14, 18);
    ctx.fillStyle = id === "leia" ? "#f2f0ea" : id === "chewie" ? "#6b4224" : "#e6c8a0";
    ctx.beginPath();
    ctx.arc(x, y - 20, id === "chewie" ? 8 : 6, 0, Math.PI * 2);
    ctx.fill();
    if (id === "leia") {
      ctx.fillStyle = "#5a3b28";
      ctx.beginPath();
      ctx.arc(x - 6, y - 20, 3, 0, Math.PI * 2);
      ctx.arc(x + 6, y - 20, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    if (def.weapon === "saber") {
      ctx.strokeStyle = def.saberColor ?? "#6ec8ff";
      ctx.shadowColor = def.saberColor ?? "#6ec8ff";
      ctx.shadowBlur = 12;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x, y - 8);
      ctx.lineTo(x + Math.cos(a.facing) * 20, y - 8 + Math.sin(a.facing) * 12);
      ctx.stroke();
      ctx.shadowBlur = 0;
    } else if (id !== "chewie") {
      ctx.fillStyle = "#222";
      ctx.fillRect(x + Math.cos(a.facing) * 8, y - 8, 10, 3);
    } else {
      ctx.fillStyle = "#c9843a";
      ctx.fillRect(x + 6, y - 10, 12, 4);
    }
  }

  private drawTrooper(ctx: CanvasRenderingContext2D, x: number, y: number, facing: number): void {
    ctx.fillStyle = "#e8edf5";
    ctx.fillRect(x - 7, y - 16, 14, 18);
    ctx.fillStyle = "#f4f7fb";
    ctx.beginPath();
    ctx.arc(x, y - 20, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#111";
    ctx.fillRect(x - 4, y - 21, 8, 2);
    ctx.fillStyle = "#222";
    ctx.fillRect(x + Math.cos(facing) * 8, y - 8, 9, 3);
  }

  private drawOfficer(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    ctx.fillStyle = "#4b5568";
    ctx.fillRect(x - 7, y - 16, 14, 18);
    ctx.fillStyle = "#d7b08a";
    ctx.beginPath();
    ctx.arc(x, y - 20, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#2b3344";
    ctx.fillRect(x - 6, y - 26, 12, 4);
  }

  private drawVader(ctx: CanvasRenderingContext2D, x: number, y: number, a: Actor): void {
    ctx.fillStyle = "#111318";
    ctx.fillRect(x - 9, y - 20, 18, 24);
    ctx.fillStyle = "#0b0d12";
    ctx.beginPath();
    ctx.arc(x, y - 24, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#222";
    ctx.fillRect(x - 6, y - 24, 12, 4);
    ctx.strokeStyle = "#ff3b4a";
    ctx.shadowColor = "#ff3b4a";
    ctx.shadowBlur = 14;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, y - 8);
    ctx.lineTo(x + Math.cos(a.facing) * 22, y - 8 + Math.sin(a.facing) * 12);
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  private drawFx(ctx: CanvasRenderingContext2D, f: Fx, ox: number, oy: number): void {
    const p = this.toScreen(f.x, f.y, this.camX, this.camY);
    const t = f.life / f.max;
    if (f.kind === "beam" && f.tx !== undefined && f.ty !== undefined) {
      const q = this.toScreen(f.tx, f.ty, this.camX, this.camY);
      ctx.strokeStyle = f.color;
      ctx.shadowColor = f.color;
      ctx.shadowBlur = 12;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(p.x + ox, p.y + oy - 8);
      ctx.lineTo(q.x + ox, q.y + oy - 8);
      ctx.stroke();
      ctx.shadowBlur = 0;
      return;
    }
    ctx.globalAlpha = t;
    ctx.strokeStyle = f.color;
    ctx.fillStyle = f.color;
    if (f.kind === "ring" || f.kind === "boom") {
      ctx.beginPath();
      ctx.arc(p.x + ox, p.y + oy, (1 - t) * 28 + 6, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        ctx.fillRect(p.x + ox + Math.cos(ang) * (1 - t) * 16, p.y + oy + Math.sin(ang) * (1 - t) * 10, 2, 2);
      }
    }
    ctx.globalAlpha = 1;
  }

  snapshot(): unknown {
    return {
      actors: this.actors,
      shots: this.shots,
      terminals: this.terminals,
      doorOpen: this.doorOpen,
      leiaRescued: this.leiaRescued,
      vaderHold: this.vaderHold,
      won: this.won,
      lost: this.lost,
      active: this.active,
    };
  }

  applySnapshot(data: {
    actors: Actor[];
    shots: Shot[];
    terminals: Terminal[];
    doorOpen: boolean;
    leiaRescued: boolean;
    vaderHold: number;
    won: boolean;
    lost: boolean;
  }): void {
    this.actors = data.actors;
    this.shots = data.shots;
    this.terminals = data.terminals;
    this.doorOpen = data.doorOpen;
    this.leiaRescued = data.leiaRescued;
    this.vaderHold = data.vaderHold;
    this.won = data.won;
    this.lost = data.lost;
  }
}
