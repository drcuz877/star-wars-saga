import { CHARACTERS } from "../data/characters";
import { tuneFor, type DifficultyTune } from "../data/difficulty";
import type { CharacterId, Difficulty } from "../data/types";
import { audio } from "../audio";
import type { InputState } from "../input";
import { clamp, dist, norm, rand } from "./math";

export type Tile = 0 | 1 | 2 | 3 | 4 | 5 | 6;
// 0 floor, 1 wall, 2 crate, 3 terminal, 4 door, 5 grate, 6 cell

export interface GroundHud {
  banner: string;
  objective: string;
  objectiveLine: string;
  counter: string;
  message: string;
  won: boolean;
  lost: boolean;
  portraits: { id: CharacterId; hp: number; maxHp: number; active: boolean; down: boolean }[];
  abilities: { name: string; short: string; key: string; cd: number; max: number; icon: string }[];
  assist: { label: string; swap: number; ability: number } | null;
  waypoint: { x: number; y: number } | null;
  lock: { x: number; y: number } | null;
  difficulty: string;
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
  kind: "spark" | "boom" | "ring" | "beam" | "smoke" | "text" | "slash";
  color: string;
  text?: string;
  tx?: number;
  ty?: number;
  facing?: number;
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
  lockId: string | null = null;
  lockT = 0;
  guestInput: InputState | null = null;
  difficulty: Difficulty;
  tune: DifficultyTune;
  vaderSpawned = false;
  guestPilot = false;

  constructor(act: 1 | 2, squad: CharacterId[], banner: string, objective: string, difficulty: Difficulty = "knight") {
    this.act = act;
    this.squad = squad.slice(0, 4);
    while (this.squad.length < 4) this.squad.push("luke");
    this.banner = banner;
    this.objective = objective;
    this.difficulty = difficulty;
    this.tune = tuneFor(difficulty);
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
      for (let y = 14; y < 19; y++) {
        for (let x = 10; x < 16; x++) {
          if (this.map[y]![x] === 0) this.map[y]![x] = 5;
        }
      }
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
    const sx = this.act === 1 ? 11 : 3;
    const sy = this.act === 1 ? 15 : 8;
    this.squad.forEach((id, i) => {
      const def = CHARACTERS[id];
      this.actors.push({
        id: `p${i}`,
        team: "rebel",
        kind: "hero",
        charId: id,
        x: sx + (i % 2) * 2.6,
        y: sy + Math.floor(i / 2) * 2.6,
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
    if (this.wave > 0) this.recoverSquad();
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
    const baseHp = kind === "vader" ? 520 : kind === "officer" ? 55 : 42;
    const hp = Math.round(baseHp * this.tune.enemyHp);
    const baseSpeed = kind === "vader" ? 3.4 * this.tune.vaderSpeed : kind === "officer" ? 2.6 : 3.1;
    this.actors.push({
      id: `${kind}-${Math.random().toString(36).slice(2, 7)}`,
      team: "empire",
      kind,
      x,
      y,
      hp,
      maxHp: hp,
      r: kind === "vader" ? 0.5 : 0.4,
      speed: baseSpeed,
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
    next.attackCd = Math.min(next.attackCd, 0.05);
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
    this.lockT = Math.max(0, this.lockT - dt);
    if (this.lockT <= 0) this.lockId = null;
    this.spawnT -= dt;
    this.message = "";

    if (input.swap !== null) this.setActive(input.swap);
    if (input.tabSwap) this.cycleSwap();

    const player = this.hero();
    this.controlHero(player, input, dt, viewW, viewH);
    if (input.ability !== null) this.cast(player, input.ability);
    if (input.firing && player.attackCd <= 0) this.basicAttack(player, input, viewW, viewH);

    const guest = this.guestInput;
    this.guestInput = null;
    const partner = this.actors.find((a) => a.id === "p1");
    this.guestPilot = Boolean(guest && partner && !partner.down);
    if (guest && partner && !partner.down) {
      this.controlHero(partner, guest, dt, viewW, viewH);
      if (guest.ability !== null) this.cast(partner, guest.ability);
      if (guest.firing && partner.attackCd <= 0) this.basicAttack(partner, guest, viewW, viewH);
    }

    for (const a of this.actors) {
      a.cd = a.cd.map((c) => Math.max(0, c - dt));
      a.stun = Math.max(0, a.stun - dt);
      a.deflect = Math.max(0, a.deflect - dt);
      a.invuln = Math.max(0, a.invuln - dt);
      a.buff = Math.max(0, a.buff - dt);
      a.attackCd = Math.max(0, a.attackCd - dt);
      if (a.kind === "hero" && !a.controlled && !a.down && !(guest && a.id === "p1")) this.aiHero(a, dt);
      if (a.team === "empire" && !a.down) this.aiEnemy(a, dt);
    }
    this.separateSquad(dt);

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
    const moving = Math.hypot(input.moveX, input.moveY) > 0.18;
    const locked = this.lockedEnemy();
    if (input.firing) {
      this.acquireLock(a);
      const target = this.lockedEnemy();
      if (target) a.facing = Math.atan2(target.y - a.y, target.x - a.x);
      else if (!input.usingTouch) {
        const aim = this.screenToWorld(input.aimX, input.aimY, viewW, viewH);
        a.facing = Math.atan2(aim.y - a.y, aim.x - a.x);
      } else if (moving) {
        a.facing = Math.atan2(world.y, world.x);
      }
      return;
    }
    if (locked && this.lockT > 0) {
      a.facing = Math.atan2(locked.y - a.y, locked.x - a.x);
      return;
    }
    if (moving) {
      a.facing = Math.atan2(world.y, world.x);
      return;
    }
    if (!input.usingTouch) {
      const aim = this.screenToWorld(input.aimX, input.aimY, viewW, viewH);
      a.facing = Math.atan2(aim.y - a.y, aim.x - a.x);
    }
  }

  private acquireLock(a: Actor): Actor | undefined {
    const enemy = this.nearestEnemyInRange(a, 16);
    if (!enemy) return undefined;
    this.lockId = enemy.id;
    this.lockT = 1.35;
    a.facing = Math.atan2(enemy.y - a.y, enemy.x - a.x);
    return enemy;
  }

  lockedEnemy(): Actor | undefined {
    if (!this.lockId) return undefined;
    const enemy = this.actors.find((e) => e.id === this.lockId && !e.down && e.team === "empire");
    return enemy;
  }

  private nearestEnemyInRange(a: Actor, range: number): Actor | undefined {
    let best: Actor | undefined;
    let bestD = range;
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

  private heroSlot(a: Actor): number {
    const slot = Number(a.id.slice(1));
    return Number.isFinite(slot) ? slot : 0;
  }

  private weaponRole(a: Actor): "melee" | "ranged" | "droid" {
    const weapon = a.charId ? CHARACTERS[a.charId].weapon : "blaster";
    if (weapon === "saber") return "melee";
    if (weapon === "droid") return "droid";
    return "ranged";
  }

  private nearestMeleeThreat(a: Actor): Actor | undefined {
    let best: Actor | undefined;
    let bestD = 999;
    for (const e of this.actors) {
      if (e.team === a.team || e.down || e.kind === "leia") continue;
      if (e.kind !== "vader" && e.kind !== "trooper") continue;
      const d = dist(a.x, a.y, e.x, e.y);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best ?? this.nearestEnemy(a);
  }

  private moveToward(a: Actor, tx: number, ty: number, dt: number, pace = 0.92): void {
    const d = dist(a.x, a.y, tx, ty);
    if (d < 0.28) return;
    const n = norm(tx - a.x, ty - a.y);
    this.tryMove(a, n.x * a.speed * pace * dt, n.y * a.speed * pace * dt);
  }

  private separateSquad(dt: number): void {
    const heroes = this.actors.filter((h) => h.kind === "hero" && !h.down);
    const minSep = 2.5;
    for (const a of heroes) {
      if (a.controlled || (this.guestPilot && a.id === "p1")) continue;
      let sx = 0;
      let sy = 0;
      for (const other of heroes) {
        if (other === a) continue;
        const d = dist(a.x, a.y, other.x, other.y);
        if (d >= minSep) continue;
        if (d < 0.04) {
          sx += Math.cos(this.heroSlot(a) * 1.7);
          sy += Math.sin(this.heroSlot(a) * 1.7);
          continue;
        }
        const n = norm(a.x - other.x, a.y - other.y);
        const push = (minSep - d) / minSep;
        sx += n.x * push * (other.controlled ? 1.35 : 1);
        sy += n.y * push * (other.controlled ? 1.35 : 1);
      }
      if (sx === 0 && sy === 0) continue;
      const n = norm(sx, sy);
      this.tryMove(a, n.x * a.speed * 1.25 * dt, n.y * a.speed * 1.25 * dt);
    }
  }

  private aiHero(a: Actor, dt: number): void {
    const leader = this.hero();
    const slot = this.heroSlot(a);
    const role = this.weaponRole(a);
    const enemy = this.nearestEnemy(a);
    const threat = this.nearestMeleeThreat(a);
    const vader = this.actors.find((e) => e.kind === "vader" && !e.down);
    const fight = enemy && dist(a.x, a.y, enemy.x, enemy.y) < 11;

    if (role === "droid") {
      const term = this.terminals.find((t) => !t.done);
      const slicing = Boolean(term && dist(a.x, a.y, term.x + 0.5, term.y + 0.5) < 2.4);
      if (term && (!threat || dist(a.x, a.y, threat.x, threat.y) > 3.4 || slicing)) {
        this.moveToward(a, term.x + 0.5, term.y + 0.5, dt, 0.95);
        if (dist(a.x, a.y, term.x + 0.5, term.y + 0.5) < 2.2) this.cast(a, 0);
      } else if (threat) {
        const safe = 4.8;
        const d = dist(a.x, a.y, threat.x, threat.y);
        if (d < safe) {
          const n = norm(a.x - threat.x, a.y - threat.y);
          this.tryMove(a, n.x * a.speed * dt, n.y * a.speed * dt);
        } else {
          const ang = Math.atan2(leader.y - threat.y, leader.x - threat.x) + (slot - 1.5) * 0.7;
          this.moveToward(a, threat.x + Math.cos(ang) * 5.1, threat.y + Math.sin(ang) * 5.1, dt, 0.86);
        }
      } else {
        const leash = 3.1 + slot * 0.45;
        const ang = slot * 1.45 + 0.4;
        this.moveToward(a, leader.x + Math.cos(ang) * leash, leader.y + Math.sin(ang) * leash, dt, 0.84);
      }
    } else if (fight && enemy) {
      if (role === "melee") {
        const flank = slot % 2 === 0 ? 1 : -1;
        const base = Math.atan2(enemy.y - leader.y, enemy.x - leader.x);
        const ang = base + flank * (1.05 + slot * 0.12);
        const stand = enemy.kind === "vader" ? 1.55 : 1.35;
        this.moveToward(a, enemy.x + Math.cos(ang) * stand, enemy.y + Math.sin(ang) * stand, dt, 0.96);
      } else {
        const prefer = 3.6 + (slot % 3) * 0.55;
        const spread = Math.atan2(leader.y - enemy.y, leader.x - enemy.x) + (slot - 1.5) * 0.92;
        let tx = enemy.x + Math.cos(spread) * prefer;
        let ty = enemy.y + Math.sin(spread) * prefer;
        if (vader && dist(a.x, a.y, vader.x, vader.y) < 3.3) {
          const n = norm(a.x - vader.x, a.y - vader.y);
          tx = a.x + n.x * 2.4;
          ty = a.y + n.y * 2.4;
        } else {
          const dEnemy = dist(a.x, a.y, enemy.x, enemy.y);
          if (dEnemy < 3.4) {
            const n = norm(a.x - enemy.x, a.y - enemy.y);
            tx = a.x + n.x * 1.8 - n.y * 0.8;
            ty = a.y + n.y * 1.8 + n.x * 0.8;
          }
        }
        this.moveToward(a, tx, ty, dt, 0.94);
      }
    } else {
      const leash = 2.7 + slot * 0.55;
      const ang = slot * 1.55 + this.time * 0.12;
      const holdX = leader.x + Math.cos(ang) * leash;
      const holdY = leader.y + Math.sin(ang) * leash;
      const dLeader = dist(a.x, a.y, leader.x, leader.y);
      if (dLeader < 2.3 || dLeader > leash + 1.6) this.moveToward(a, holdX, holdY, dt, 0.88);
    }

    const incoming = this.shots.find((s) => s.team === "empire" && dist(s.x, s.y, a.x, a.y) < 1.4);
    if (incoming) this.tryMove(a, -incoming.vy * dt * 2.2, incoming.vx * dt * 2.2);

    if (enemy && dist(a.x, a.y, enemy.x, enemy.y) < 9.5) {
      a.facing = Math.atan2(enemy.y - a.y, enemy.x - a.x);
      if (a.attackCd <= 0) this.basicAttack(a, null, 0, 0);
      if (role !== "droid" && a.cd[2]! <= 0 && Math.random() < 0.01) this.cast(a, 2);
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
      const reach = this.difficulty === "master" ? 1.28 : 1.1;
      if (d > reach) {
        const n = norm(target.x - a.x, target.y - a.y);
        const chase = this.difficulty === "master" ? 1.08 : 1;
        this.tryMove(a, n.x * a.speed * chase * dt, n.y * a.speed * chase * dt);
      } else if (a.attackCd <= 0) {
        this.hurt(target, 10, a);
        a.attackCd = 0.85 * this.tune.vaderMeleeCd;
        audio.clash();
        this.burst(target.x, target.y, "#ff4d5a", "spark");
      }
      const pushChance = this.difficulty === "master" ? 0.02 : this.difficulty === "padawan" ? 0.005 : 0.01;
      if (a.attackCd <= 0.05 && Math.random() < pushChance) {
        this.forcePush(a, this.difficulty === "master" ? 3.6 : 3.2, 10);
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
      a.attackCd = (a.kind === "officer" ? 1.45 : 1.25) * this.tune.fireRate;
      audio.blaster();
    }
  }

  private basicAttack(a: Actor, input: InputState | null, viewW: number, viewH: number): void {
    if (a.down) return;
    const def = a.charId ? CHARACTERS[a.charId] : null;
    if (input) this.acquireLock(a);
    else if (input === null) {
      const enemy = this.nearestEnemy(a);
      if (enemy) a.facing = Math.atan2(enemy.y - a.y, enemy.x - a.x);
    }
    if (input && !this.lockedEnemy() && !input.usingTouch) {
      const aim = this.screenToWorld(input.aimX, input.aimY, viewW, viewH);
      a.facing = Math.atan2(aim.y - a.y, aim.x - a.x);
    }
    const assist = this.lockedEnemy();
    if (!def || def.weapon === "saber") {
      this.melee(a, 18, 1.7);
      this.slashArc(a);
      a.attackCd = 0.38;
      audio.saber();
    } else if (def.weapon === "bowcaster") {
      const tx = assist ? assist.x : a.x + Math.cos(a.facing) * 8;
      const ty = assist ? assist.y : a.y + Math.sin(a.facing) * 8;
      this.fire(a, tx, ty, 16, "#ffb347", false);
      a.attackCd = 0.48;
      audio.bowcaster();
    } else if (def.weapon === "droid") {
      const sliced = this.trySlice(a);
      if (!sliced) {
        const tx = assist ? assist.x : a.x + Math.cos(a.facing) * 7.5;
        const ty = assist ? assist.y : a.y + Math.sin(a.facing) * 7.5;
        this.fire(a, tx, ty, a.charId === "r2" ? 11 : 8, "#7ee7ff", false);
        audio.blaster();
      }
      a.attackCd = 0.28;
    } else {
      const tx = assist ? assist.x : a.x + Math.cos(a.facing) * 8;
      const ty = assist ? assist.y : a.y + Math.sin(a.facing) * 8;
      this.fire(a, tx, ty, 12, "#ff5a5a", false);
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
      this.slashArc(a);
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
      if (!this.applySlice(a, id === "override" ? 3.4 : 2.3, id === "slice" ? 18 : 12)) {
        a.cd[index] = 0.12;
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

  private nearbyOpenTerminal(a: Actor, range: number): Terminal | undefined {
    return this.terminals.find((t) => !t.done && dist(a.x, a.y, t.x + 0.5, t.y + 0.5) < range);
  }

  private applySlice(a: Actor, range: number, amount: number): boolean {
    const term = this.nearbyOpenTerminal(a, range);
    if (!term) return false;
    term.progress += amount;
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
    if (term.progress >= 100) {
      term.done = true;
      term.progress = 100;
      a.cd[0] = 0;
      a.attackCd = 0;
      this.message = `${term.label} SLICED`;
    }
    return true;
  }

  private trySlice(a: Actor): boolean {
    if (!a.charId) return false;
    const range = a.charId === "c3po" ? 3.4 : 2.3;
    if (!this.nearbyOpenTerminal(a, range)) return false;
    if (a.cd[0]! > 0) return true;
    a.cd[0] = CHARACTERS[a.charId].abilities[0].cooldown;
    this.applySlice(a, range, a.charId === "r2" ? 18 : 12);
    return true;
  }

  private slashArc(a: Actor): void {
    const color = a.charId ? CHARACTERS[a.charId].saberColor ?? "#7ad0ff" : "#7ad0ff";
    this.fx.push({
      x: a.x,
      y: a.y,
      life: 0.24,
      max: 0.24,
      kind: "slash",
      color,
      facing: a.facing,
    });
  }

  private melee(a: Actor, dmg: number, range: number): void {
    for (const e of this.actors) {
      if (e.team === a.team || e.down) continue;
      const d = dist(a.x, a.y, e.x, e.y);
      if (d > range) continue;
      const ang = Math.atan2(e.y - a.y, e.x - a.x);
      let diff = Math.abs(ang - a.facing);
      while (diff > Math.PI) diff -= Math.PI * 2;
      if (Math.abs(diff) < 1.75) {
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
    const lock = a.controlled ? this.lockedEnemy() : undefined;
    if (lock) {
      tx = tx * 0.28 + lock.x * 0.72;
      ty = ty * 0.28 + lock.y * 0.72;
    }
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
          this.hurt(a, s.dmg, null, s.team === "empire");
          s.life = 0;
          this.burst(s.x, s.y, s.color, "spark");
        }
      }
    }
    this.shots = this.shots.filter((s) => s.life > 0);
  }

  private hurt(a: Actor, dmg: number, src: Actor | null, empireHit = false): void {
    if (a.down) return;
    if (a.invuln > 0) return;
    let amount = dmg;
    const hostile = empireHit || (src !== null && src.team === "empire" && a.team === "rebel");
    if (a.kind === "hero" && hostile) {
      const vaderHit = src?.kind === "vader";
      amount *= vaderHit ? this.tune.vaderDamage : this.tune.enemyDamage;
      const aiBuddy = !a.controlled && !(this.guestPilot && a.id === "p1");
      if (aiBuddy) amount *= 0.55;
    }
    let left = amount;
    if (a.shield > 0) {
      const use = Math.min(a.shield, left);
      a.shield -= use;
      left -= use;
    }
    a.hp -= left;
    if (a.kind === "hero" && hostile) a.invuln = Math.max(a.invuln, 0.35);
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
      if (dist(x, y, e.x, e.y) < r) this.hurt(e, dmg, null, false);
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
      if (sliced && !this.vaderSpawned) {
        this.recoverSquad();
        this.spawnEnemy("vader");
        this.vaderSpawned = true;
        this.vaderHold = 18;
        this.message = "DARTH VADER HAS ARRIVED";
        audio.alarm();
      }
      if (this.vaderHold > 0) {
        this.vaderHold -= dt;
        const livingVader = this.actors.some((a) => a.kind === "vader" && !a.down);
        if (!livingVader) this.vaderHold = 0;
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
    const guide = this.missionGuide();
    const lock = this.lockedEnemy();
    return {
      banner: this.banner,
      objective: this.objective,
      objectiveLine: guide.line,
      counter,
      message: this.message,
      won: this.won,
      lost: this.lost,
      portraits,
      abilities,
      assist: guide.assist,
      waypoint: guide.waypoint,
      lock: lock ? { x: lock.x, y: lock.y } : null,
      difficulty: this.tune.short,
    };
  }

  private recoverSquad(): void {
    for (const h of this.actors) {
      if (h.kind !== "hero" || h.down) continue;
      h.hp = Math.min(h.maxHp, h.hp + this.tune.heroRegen);
      h.shield = Math.max(h.shield, this.difficulty === "padawan" ? 16 : this.difficulty === "master" ? 6 : 10);
    }
  }

  missionGuide(): {
    line: string;
    waypoint: { x: number; y: number } | null;
    assist: { label: string; swap: number; ability: number } | null;
    highlight: { x: number; y: number; kind: "terminal" | "door" | "cell" | "enemy" } | null;
  } {
    const hero = this.hero();
    if (this.act === 1) {
      const terminal = this.terminals.find((t) => !t.done);
      if (terminal) {
        return {
          line: "1/3: Use R2-D2 to slice the hangar tractor beam",
          waypoint: { x: terminal.x + 0.5, y: terminal.y + 0.5 },
          assist: this.assistFor(["r2", "c3po"], "Tap to swap to R2-D2 & Slice", 0),
          highlight: { x: terminal.x + 0.5, y: terminal.y + 0.5, kind: "terminal" },
        };
      }
      if (this.vaderHold > 0 || this.actors.some((a) => a.kind === "vader" && !a.down)) {
        const vader = this.actors.find((a) => a.kind === "vader" && !a.down);
        return {
          line: `2/3: Hold off Darth Vader${this.vaderHold > 0 ? ` (${Math.ceil(this.vaderHold)}s)` : ""}`,
          waypoint: vader ? { x: vader.x, y: vader.y } : { x: hero.x, y: hero.y },
          assist: this.assistFor(["luke", "obiwan"], "Tap to swap to a Jedi & Fight", 0),
          highlight: vader ? { x: vader.x, y: vader.y, kind: "enemy" } : null,
        };
      }
      return {
        line: this.doorOpen ? "3/3: Reach the hangar corridor" : "2/3: Clear the hangar and hold the line",
        waypoint: { x: this.w - 2.2, y: 13 },
        assist: null,
        highlight: { x: this.w - 1.5, y: 13, kind: "door" },
      };
    }
    const open = this.terminals.filter((t) => !t.done);
    if (open.length) {
      const terminal = open.slice().sort((a, b) => dist(hero.x, hero.y, a.x, a.y) - dist(hero.x, hero.y, b.x, b.y))[0]!;
      const sliced = this.terminals.length - open.length;
      return {
        line: `1/3: Slice detention terminals (${sliced}/3)`,
        waypoint: { x: terminal.x + 0.5, y: terminal.y + 0.5 },
        assist: this.assistFor(["r2", "c3po"], "Tap to swap to R2-D2 & Slice", 0),
        highlight: { x: terminal.x + 0.5, y: terminal.y + 0.5, kind: "terminal" },
      };
    }
    if (!this.leiaRescued) {
      return {
        line: "2/3: Open the cell and rescue Princess Leia",
        waypoint: { x: 36.5, y: 8.5 },
        assist: this.assistFor(["luke", "obiwan", "han"], "Tap to swap & Rescue Leia", 0),
        highlight: { x: 36.5, y: 8.5, kind: "cell" },
      };
    }
    return {
      line: "3/3: Escort Leia out of the detention block",
      waypoint: { x: this.w - 2.2, y: 8.5 },
      assist: null,
      highlight: { x: this.w - 1.5, y: 8.5, kind: "door" },
    };
  }

  private assistFor(ids: CharacterId[], label: string, ability: number): { label: string; swap: number; ability: number } | null {
    const hero = this.hero();
    if (hero.charId && ids.includes(hero.charId)) return null;
    for (const id of ids) {
      const swap = this.squad.indexOf(id);
      if (swap < 0) continue;
      const actor = this.actors.find((a) => a.id === `p${swap}`);
      if (!actor || actor.down) continue;
      const name = CHARACTERS[id].name.split(" ")[0] ?? id;
      return { label: label.replace("R2-D2", name === "R2" ? "R2-D2" : name), swap, ability };
    }
    return null;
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

  snapshot(): unknown {
    return {
      actors: this.actors,
      shots: this.shots,
      terminals: this.terminals,
      doorOpen: this.doorOpen,
      leiaRescued: this.leiaRescued,
      vaderHold: this.vaderHold,
      vaderSpawned: this.vaderSpawned,
      won: this.won,
      lost: this.lost,
      active: this.active,
      difficulty: this.difficulty,
    };
  }

  applySnapshot(data: {
    actors: Actor[];
    shots: Shot[];
    terminals: Terminal[];
    doorOpen: boolean;
    leiaRescued: boolean;
    vaderHold: number;
    vaderSpawned?: boolean;
    won: boolean;
    lost: boolean;
  }): void {
    this.actors = data.actors;
    this.shots = data.shots;
    this.terminals = data.terminals;
    this.doorOpen = data.doorOpen;
    this.leiaRescued = data.leiaRescued;
    this.vaderHold = data.vaderHold;
    if (typeof data.vaderSpawned === "boolean") this.vaderSpawned = data.vaderSpawned;
    this.won = data.won;
    this.lost = data.lost;
  }
}
