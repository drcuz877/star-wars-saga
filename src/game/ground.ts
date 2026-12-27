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
  portraits: { id: CharacterId; hp: number; maxHp: number; active: boolean; partner: boolean; bench: boolean; down: boolean }[];
  stage: number;
  stageLabel: string;
  abilities: { name: string; short: string; key: string; cd: number; max: number; icon: string }[];
  assist: { label: string; swap: number; ability: number } | null;
  waypoint: { x: number; y: number } | null;
  lock: { x: number; y: number } | null;
  difficulty: string;
}

export interface Actor {
  id: string;
  team: "rebel" | "empire";
  kind: "hero" | "trooper" | "officer" | "heavy" | "vader" | "boba" | "snow" | "probe" | "gamorrean" | "scout" | "palpatine" | "atst" | "leia";
  onField: boolean;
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
  fade?: number;
  tx?: number;
  ty?: number;
}

export interface Shot {
  id: number;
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
  id: number;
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
  act: 1 | 2 | 3;
  episode: "ep4" | "ep5" | "ep6" = "ep4";
  speederLaunch = false;
  falconLaunch = false;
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
  smoke: { id: number; x: number; y: number; t: number }[] = [];
  private nextShotId = 1;
  private nextFxId = 1;
  private nextSmokeId = 1;
  private staticSnap = "";
  banner: string;
  objective: string;
  aimProjector: ((sx: number, sy: number, viewW: number, viewH: number) => { x: number; y: number }) | null = null;
  moveProjector: ((mx: number, my: number) => { x: number; y: number }) | null = null;
  lockId: string | null = null;
  lockT = 0;
  guestInput: InputState | null = null;
  guestInputs: (InputState | null)[] = [];
  humans = 1;
  localHero = 0;
  difficulty: Difficulty;
  tune: DifficultyTune;
  vaderSpawned = false;
  guestPilot = false;
  coop = false;
  partner = 1;
  stage = 1;
  doorsOpen = [false, false, false];
  stageWave = 0;
  pickups: { x: number; y: number; taken: boolean }[] = [];
  private followMem = new Map<string, { x: number; y: number; t: number; behindT: number }>();

  constructor(act: 1 | 2 | 3, squad: CharacterId[], banner: string, objective: string, difficulty: Difficulty = "knight", coop = false, episode: "ep4" | "ep5" | "ep6" = "ep4", humans = 1) {
    this.act = act;
    this.episode = episode;
    this.squad = squad.slice(0, 7);
    while (this.squad.length < 2) this.squad.push(episode === "ep6" ? "lukejedi" : episode === "ep5" ? "lando" : "luke");
    this.banner = banner;
    this.objective = objective;
    this.difficulty = difficulty;
    this.tune = tuneFor(difficulty);
    this.coop = coop;
    this.humans = coop ? Math.max(1, humans) : 1;
    this.buildMap();
    this.spawnSquad();
    this.spawnStartEnemies();
  }

  private buildMap(): void {
    if (this.act === 1) {
      this.w = 54;
      this.h = 24;
      this.map = Array.from({ length: this.h }, (_, y) =>
        Array.from({ length: this.w }, (_, x) => (x === 0 || y === 0 || x === this.w - 1 || y === this.h - 1 ? 1 : 0)),
      );
      this.placeDoor(17, 10, 14);
      this.placeDoor(35, 10, 14);
      for (let x = 4; x < 12; x++) {
        this.map[4]![x] = 2;
        this.map[19]![x] = 2;
      }
      for (let y = 6; y < 10; y++) this.map[y]![5] = 2;
      this.addTerminal(12, 3, this.episode === "ep6" ? "PALACE GATE" : this.episode === "ep5" ? "SHIELD RELAY" : "BLAST DOOR");
      this.addTerminal(24, 4, this.episode === "ep6" ? "CLAMP A" : this.episode === "ep5" ? "RELAY A" : "POWER A");
      this.addTerminal(30, 18, this.episode === "ep6" ? "CLAMP B" : this.episode === "ep5" ? "RELAY B" : "POWER B");
      if (this.episode === "ep6") this.addTerminal(46, 8, "DECK CANNON");
      for (let y = 12; y < 17; y++) {
        for (let x = 8; x < 13; x++) {
          if (this.map[y]![x] === 0) this.map[y]![x] = 5;
        }
      }
      for (let y = 10; y < 15; y++) this.map[y]![this.w - 2] = 4;
      this.pickups.push({ x: 20, y: 12, taken: false }, { x: 40, y: 12, taken: false });
    } else {
      this.w = 60;
      this.h = 18;
      this.map = Array.from({ length: this.h }, (_, y) =>
        Array.from({ length: this.w }, (_, x) => {
          if (x === 0 || y === 0 || x === this.w - 1 || y === this.h - 1) return 1;
          if (y === 1 || y === this.h - 2) return 1;
          if (y === 8 && x % 6 === 0) return 5;
          return 0;
        }),
      );
      this.placeDoor(19, 7, 10);
      this.placeDoor(41, 7, 10);
      this.addTerminal(12, 4, this.episode === "ep6" ? (this.act === 3 ? "THRONE LOCK" : "SENSOR RELAY") : this.episode === "ep5" ? (this.act === 3 ? "CLAMP CONTROL" : "LIFT TERMINAL") : "ELEVATOR LOCK");
      this.addTerminal(26, 13, this.episode === "ep6" ? (this.act === 3 ? "DAIS LOCK" : "RELAY A") : this.episode === "ep5" ? (this.act === 3 ? "GANTRY LOCK" : "BULKHEAD A") : "CELL LOCK A");
      this.addTerminal(34, 4, this.episode === "ep6" ? (this.act === 3 ? "VIEWPORT LOCK" : "RELAY B") : this.episode === "ep5" ? (this.act === 3 ? "REACTOR LOCK" : "BULKHEAD B") : "CELL LOCK B");
      this.addTerminal(50, 13, this.episode === "ep6" ? "SHIELD CORE" : "ESCAPE LOCK");
      this.map[8]![36] = 6;
      for (let y = 7; y < 11; y++) this.map[y]![this.w - 2] = 4;
      this.pickups.push({ x: 22, y: 8, taken: false }, { x: 44, y: 8, taken: false });
    }
  }

  private placeDoor(x: number, y0: number, y1: number): void {
    for (let y = 2; y < this.h - 2; y++) this.map[y]![x] = 1;
    for (let y = y0; y <= y1; y++) this.map[y]![x] = 4;
  }

  private addTerminal(x: number, y: number, label: string): void {
    this.map[y]![x] = 3;
    this.terminals.push({ x, y, progress: 0, done: false, label });
  }

  doorIndex(x: number, y: number): number {
    if (this.act === 1 && x === 17) return 0;
    if (this.act === 1 && x === 35) return 1;
    if (this.act === 1 && x === this.w - 2) return 2;
    if (this.act !== 1 && x === 19) return 0;
    if (this.act !== 1 && x === 41) return 1;
    if (this.act !== 1 && x === this.w - 2) return 2;
    void y;
    return -1;
  }

  private spawnSquad(): void {
    const sx = this.act === 1 ? 6 : 4;
    const sy = this.act === 1 ? 12 : 8;
    this.partner = Math.min(1, this.squad.length - 1);
    const activeCount = this.coop && this.humans >= 3 ? 3 : 2;
    this.squad.forEach((id, i) => {
      const def = CHARACTERS[id];
      const onField = i < activeCount;
      this.actors.push({
        id: `p${i}`,
        team: "rebel",
        kind: "hero",
        charId: id,
        onField,
        x: onField ? sx + i * 1.6 : sx,
        y: onField ? sy + (i % 2) * 1.8 : sy,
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
    if (this.episode === "ep4" && this.act === 2) {
      this.actors.push({
        id: "leia-npc",
        team: "rebel",
        kind: "leia",
        charId: "leia",
        onField: true,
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
    this.beginStage(1);
  }

  private stageBounds(): { x0: number; x1: number; y0: number; y1: number } {
    if (this.act === 1) {
      if (this.stage === 1) return { x0: 3, x1: 15, y0: 3, y1: 20 };
      if (this.stage === 2) return { x0: 19, x1: 33, y0: 3, y1: 20 };
      return { x0: 37, x1: 51, y0: 3, y1: 20 };
    }
    void 0;
    if (this.stage === 1) return { x0: 3, x1: 17, y0: 3, y1: 14 };
    if (this.stage === 2) return { x0: 21, x1: 39, y0: 3, y1: 14 };
    return { x0: 43, x1: 57, y0: 3, y1: 14 };
  }

  private beginStage(stage: number): void {
    this.stage = stage;
    this.stageWave = 0;
    this.vaderSpawned = false;
    this.spawnStageWave();
  }

  private spawnStageWave(): void {
    const pad = (this.difficulty === "padawan" ? -1 : this.difficulty === "master" ? 1 : 0) + (this.humans >= 3 ? 1 : 0);
    this.stageWave += 1;
    this.wave += 1;
    if (this.episode === "ep5") {
      this.spawnEpisode5Wave(pad);
      return;
    }
    if (this.episode === "ep6") {
      this.spawnEpisode6Wave(pad);
      return;
    }
    if (this.stage === 1) {
      this.spawnWave(5 + pad, 1, 0);
    } else if (this.stage === 2) {
      this.spawnWave(5 + pad, this.stageWave === 1 ? 1 : 2, this.stageWave === 2 ? 2 : 1);
    } else if (!this.vaderSpawned) {
      this.spawnWave(4 + pad, 1, 1);
      this.spawnEnemy("vader");
      this.vaderSpawned = true;
      this.message = this.act === 1 ? "DARTH VADER HAS ARRIVED" : "VADER AMBUSH — HOLD THE ESCAPE BAY";
      audio.alarm();
    }
  }

  private spawnEpisode5Wave(pad: number): void {
    if (this.act === 1) {
      const snow = 4 + pad + (this.stage === 2 ? 1 : 0);
      const probes = this.stage === 1 ? 2 : 2 + (this.stageWave > 1 ? 1 : 0);
      for (let i = 0; i < Math.max(2, snow); i++) this.spawnEnemy("snow");
      for (let i = 0; i < probes; i++) this.spawnEnemy("probe");
      return;
    }
    if (this.act === 2) {
      if (this.stage < 3) {
        this.spawnWave(5 + pad, this.stage === 2 ? 2 : 1, 0);
        return;
      }
      if (!this.vaderSpawned) {
        this.spawnWave(3 + pad, 1, 0);
        this.spawnEnemy("boba");
        this.vaderSpawned = true;
        this.message = "BOBA FETT DROPS IN";
        audio.alarm();
      }
      return;
    }
    if (this.stage === 1) {
      this.spawnWave(5 + pad, 1, 1);
      return;
    }
    if (!this.vaderSpawned || this.stage === 3) {
      this.spawnWave(this.stage === 3 ? 3 + pad : 2, 1, 0);
      this.spawnEnemy("vader");
      this.vaderSpawned = true;
      this.message = this.stage === 2 ? "VADER — PHASE 1" : "VADER — PHASE 2";
      audio.alarm();
    }
  }

  private spawnEpisode6Wave(pad: number): void {
    if (this.act === 1) {
      if (this.stage < 3) {
        for (let i = 0; i < 4 + pad; i++) this.spawnEnemy("gamorrean");
        for (let i = 0; i < 2 + (this.stage === 2 ? 1 : 0); i++) this.spawnEnemy("trooper");
        return;
      }
      if (!this.vaderSpawned) {
        for (let i = 0; i < 3 + pad; i++) this.spawnEnemy("gamorrean");
        this.spawnEnemy("boba");
        this.vaderSpawned = true;
        this.message = "BOBA FETT DROPS ONTO THE SAIL BARGE";
        audio.alarm();
      }
      return;
    }
    if (this.act === 2) {
      if (this.stage < 3) {
        for (let i = 0; i < 4 + pad; i++) this.spawnEnemy("scout");
        if (this.stage === 2) for (let i = 0; i < 2; i++) this.spawnEnemy("trooper");
        return;
      }
      if (!this.vaderSpawned) {
        for (let i = 0; i < 3 + pad; i++) this.spawnEnemy("scout");
        this.spawnEnemy("atst");
        this.vaderSpawned = true;
        this.message = "AT-ST SCOUT WALKER INBOUND";
        audio.alarm();
      }
      return;
    }
    if (this.stage === 1) {
      if (!this.vaderSpawned) {
        this.spawnWave(3 + pad, 1, 0);
        this.spawnEnemy("vader");
        this.vaderSpawned = true;
        this.message = "DARTH VADER — THRONE ROOM DUEL";
        audio.alarm();
      }
      return;
    }
    if (this.stage === 2) {
      this.spawnWave(3 + pad, 1, 0);
      if (!this.vaderSpawned) {
        this.spawnEnemy("palpatine");
        this.vaderSpawned = true;
        this.message = "EMPEROR PALPATINE";
        audio.alarm();
      }
    }
  }

  private spawnWave(troopers: number, officers: number, heavies: number): void {
    for (let i = 0; i < troopers; i++) this.spawnEnemy("trooper");
    for (let i = 0; i < officers; i++) this.spawnEnemy("officer");
    for (let i = 0; i < heavies; i++) this.spawnEnemy("heavy");
  }

  private spawnEnemy(kind: "trooper" | "officer" | "heavy" | "vader" | "boba" | "snow" | "probe" | "gamorrean" | "scout" | "palpatine" | "atst"): void {
    const zone = this.stageBounds();
    let x = rand(zone.x0, zone.x1);
    let y = rand(zone.y0, zone.y1);
    for (let n = 0; n < 24 && this.solid(x, y); n++) {
      x = rand(zone.x0, zone.x1);
      y = rand(zone.y0, zone.y1);
    }
    const boss = kind === "vader" || kind === "boba" || kind === "palpatine" || kind === "atst";
    const phase2 = this.episode === "ep5" && this.act === 3 && this.stage === 3 && kind === "vader";
    const baseHp = kind === "vader" ? (phase2 ? 520 : 640) : kind === "boba" ? 480 : kind === "palpatine" ? 560 : kind === "atst" ? 720 : kind === "heavy" || kind === "gamorrean" ? 90 : kind === "officer" ? 55 : kind === "probe" ? 36 : kind === "snow" || kind === "scout" ? 46 : 42;
    const hp = Math.round(baseHp * this.tune.enemyHp * (this.humans >= 3 ? 1.15 : 1));
    const baseSpeed = boss ? (kind === "boba" ? 4.1 : kind === "atst" ? 1.8 : phase2 ? 4.2 : 3.2) * this.tune.vaderSpeed : kind === "heavy" || kind === "gamorrean" ? 2.4 : kind === "officer" ? 2.6 : kind === "probe" || kind === "scout" ? 3.6 : 3.1;
    this.actors.push({
      id: `${kind}-${Math.random().toString(36).slice(2, 7)}`,
      team: "empire",
      kind,
      x,
      y,
      hp,
      maxHp: hp,
      onField: true,
      r: kind === "atst" ? 0.72 : boss ? 0.5 : kind === "heavy" || kind === "gamorrean" ? 0.46 : 0.4,
      speed: baseSpeed,
      facing: Math.PI,
      cd: [0, 0, 0, 0],
      stun: 0,
      deflect: boss ? 0.2 : 0,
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
    if (t === 4) {
      const door = this.doorIndex(tx, ty);
      if (door < 0 || !this.doorsOpen[door]) return true;
    }
    if (t === 6 && !this.leiaRescued) return true;
    return false;
  }

  hero(): Actor {
    return this.actors.find((a) => a.id === `p${this.active}`) ?? this.actors[0]!;
  }

  debugEnterStage(stage: number): string[] {
    this.actors = this.actors.filter((a) => a.team !== "empire");
    this.beginStage(stage);
    return this.actors.filter((a) => a.team === "empire" && !a.down).map((a) => a.kind);
  }

  debugSlash(): { charId: CharacterId | undefined; color: string | null } {
    const hero = this.hero();
    this.basicAttack(hero, null, 1280, 800);
    const slash = [...this.fx].reverse().find((f) => f.kind === "slash");
    return { charId: hero.charId, color: slash?.color ?? null };
  }

  setActive(i: number): void {
    if (i < 0 || i >= this.squad.length) return;
    const next = this.actors.find((a) => a.id === `p${i}`);
    const current = this.hero();
    if (!next || next.down || next.kind !== "hero") return;
    if (i === this.active) return;
    if (i === this.partner) {
      const behind = this.roomOf(next.x) < this.roomOf(current.x) || next.x < current.x - 3.2;
      if (behind) {
        const spot = this.safeFollowSpot(current);
        next.x = spot?.x ?? current.x;
        next.y = spot?.y ?? current.y;
        this.fx.push({ id: this.nextFxId++, x: next.x, y: next.y, life: 0.28, max: 0.28, kind: "ring", color: "#b9f3ff" });
      }
      this.partner = this.active;
      this.active = i;
    } else {
      const x = current.x;
      const y = current.y;
      current.onField = false;
      current.controlled = false;
      next.onField = true;
      next.x = x;
      next.y = y;
      next.invuln = Math.max(next.invuln, 0.45);
      this.active = i;
      this.fx.push({ id: this.nextFxId++, x, y, life: 0.35, max: 0.35, kind: "ring", color: "#7ee7ff" });
    }
    this.actors.forEach((a) => {
      if (a.kind === "hero") a.controlled = a.id === `p${this.active}`;
    });
    next.attackCd = Math.min(next.attackCd, 0.05);
    this.ensureFieldHeroesSafe(true);
    if (CHARACTERS[next.charId!].weapon === "saber") audio.startHum();
    else audio.stopHum();
  }

  cycleSwap(): void {
    for (let n = 1; n <= this.squad.length; n++) {
      const i = (this.active + n) % this.squad.length;
      const a = this.actors.find((h) => h.id === `p${i}`);
      if (a && !a.down) {
        this.setActive(i);
        return;
      }
    }
  }

  fieldHeroes(): Actor[] {
    return this.actors.filter((a) => a.kind === "hero" && a.onField && !a.down);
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
    if (guest && this.guestInputs.length < 2) this.guestInputs[1] = guest;
    const humanSlots = this.coop ? Math.max(1, this.humans) : 1;
    this.guestPilot = false;
    for (let slot = 1; slot < humanSlots; slot++) {
      const input = this.guestInputs[slot];
      const hero = this.actors.find((a) => a.id === `p${slot}`);
      if (!input || !hero || hero.down || !hero.onField) continue;
      this.guestPilot = true;
      this.controlHero(hero, input, dt, viewW, viewH);
      if (input.ability !== null) this.cast(hero, input.ability);
      if (input.firing && hero.attackCd <= 0) this.basicAttack(hero, input, viewW, viewH);
    }
    this.guestInputs = [];

    for (const a of this.actors) {
      a.cd = a.cd.map((c) => Math.max(0, c - dt));
      a.stun = Math.max(0, a.stun - dt);
      a.deflect = Math.max(0, a.deflect - dt);
      a.invuln = Math.max(0, a.invuln - dt);
      a.buff = Math.max(0, a.buff - dt);
      a.attackCd = Math.max(0, a.attackCd - dt);
      const humanDriven = this.coop && this.heroSlot(a) < Math.max(1, this.humans);
      if (a.kind === "hero" && a.onField && !a.controlled && !a.down && !humanDriven) this.aiHero(a, dt);
      if (a.kind === "hero" && a.onField && !a.controlled && !a.down && !humanDriven) this.catchUpPartner(a, dt);
      if (a.kind === "hero" && !a.onField && !a.down && this.difficulty === "padawan") {
        a.hp = Math.min(a.maxHp, a.hp + dt * 4);
      }
      if (a.team === "empire" && !a.down) this.aiEnemy(a, dt);
    }
    this.separateSquad(dt);
    this.ensureFieldHeroesSafe(false);
    this.updatePickups();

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
    for (const a of this.actors) {
      if (a.team === "empire" && a.down) a.fade = (a.fade ?? 1.2) - dt;
    }
    this.actors = this.actors.filter((a) => !(a.team === "empire" && a.down && (a.fade ?? 0) <= 0));

    this.followCam(dt);

    const living = this.actors.filter((a) => a.kind === "hero" && !a.down);
    if (living.length === 0) {
      this.lost = true;
      this.message = "SQUAD DOWN";
      audio.stopHum();
    } else if (player.down || !player.onField) {
      this.cycleSwap();
    } else if (this.fieldHeroes().length < 2) {
      const bench = this.actors.find((a) => a.kind === "hero" && !a.onField && !a.down && a.id !== `p${this.active}`);
      if (bench) {
        const slot = Number(bench.id.slice(1));
        bench.onField = true;
        bench.x = player.x + 2.2;
        bench.y = player.y + 1.6;
        this.partner = slot;
      }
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
    if (weapon === "saber" || weapon === "spear") return "melee";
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
    const goal = a.kind === "hero" && !a.controlled ? this.followWaypoint(a, tx, ty) : { x: tx, y: ty };
    const d = dist(a.x, a.y, goal.x, goal.y);
    if (d < 0.28) return;
    const n = norm(goal.x - a.x, goal.y - a.y);
    const beforeX = a.x;
    const beforeY = a.y;
    this.tryMove(a, n.x * a.speed * pace * dt, n.y * a.speed * pace * dt);
    if (dist(beforeX, beforeY, a.x, a.y) < 0.01) {
      const side = norm(-(goal.y - a.y), goal.x - a.x);
      this.tryMove(a, side.x * a.speed * pace * dt, side.y * a.speed * pace * dt);
    }
  }

  private roomOf(x: number): number {
    if (this.act === 1) {
      if (x < 17) return 1;
      if (x < 35) return 2;
      return 3;
    }
    if (x < 19) return 1;
    if (x < 41) return 2;
    return 3;
  }

  private doorCenter(fromRoom: number): { x: number; y: number } {
    const x = this.act === 1 ? (fromRoom === 1 ? 17.5 : 35.5) : fromRoom === 1 ? 19.5 : 41.5;
    const y = this.act === 1 ? 12 : 8.5;
    return { x, y };
  }

  private followWaypoint(a: Actor, tx: number, ty: number): { x: number; y: number } {
    const leader = this.hero();
    const myRoom = this.roomOf(a.x);
    const leaderRoom = this.roomOf(leader.x);
    if (myRoom >= leaderRoom) return { x: tx, y: ty };
    const doorIndex = myRoom - 1;
    if (!this.doorsOpen[doorIndex]) return { x: tx, y: ty };
    const door = this.doorCenter(myRoom);
    if (Math.abs(a.x - door.x) < 0.85 && Math.abs(a.y - door.y) < 1.6) {
      return { x: door.x + 1.3, y: door.y };
    }
    return door;
  }

  private walkable(x: number, y: number, r = 0.38): boolean {
    if (x < 1.3 || y < 1.3 || x > this.w - 1.3 || y > this.h - 1.3) return false;
    return !this.solid(x, y) && !this.solid(x + r, y) && !this.solid(x - r, y) && !this.solid(x, y + r) && !this.solid(x, y - r);
  }

  private inStageBounds(x: number, y: number): boolean {
    const b = this.stageBounds();
    return x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;
  }

  private safeFollowSpot(leader: Actor): { x: number; y: number } | null {
    const back = leader.facing + Math.PI;
    const angles = [back, back + 0.7, back - 0.7, leader.facing + Math.PI / 2, leader.facing - Math.PI / 2, leader.facing];
    for (const ang of angles) {
      const x = leader.x + Math.cos(ang) * 2.8;
      const y = leader.y + Math.sin(ang) * 2.8;
      if (this.walkable(x, y) && this.inStageBounds(x, y) && this.roomOf(x) === this.stage) return { x, y };
    }
    const b = this.stageBounds();
    for (let radius = 1.6; radius <= 4.2; radius += 0.6) {
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2;
        const x = clamp(leader.x + Math.cos(ang) * radius, b.x0 + 0.4, b.x1 - 0.4);
        const y = clamp(leader.y + Math.sin(ang) * radius, b.y0 + 0.4, b.y1 - 0.4);
        if (this.walkable(x, y) && this.roomOf(x) === this.roomOf(leader.x)) return { x, y };
      }
    }
    if (this.walkable(leader.x, leader.y)) return { x: leader.x, y: leader.y };
    return null;
  }

  private blinkPartner(a: Actor, spot: { x: number; y: number }): void {
    a.x = spot.x;
    a.y = spot.y;
    a.invuln = Math.max(a.invuln, 0.35);
    this.fx.push({ id: this.nextFxId++, x: spot.x, y: spot.y, life: 0.28, max: 0.28, kind: "ring", color: "#b9f3ff" });
    this.followMem.set(a.id, { x: a.x, y: a.y, t: this.time, behindT: 0 });
  }

  private catchUpPartner(a: Actor, dt: number): void {
    const leader = this.hero();
    if (a.id === leader.id || this.playerControlled(a)) return;
    const behind =
      this.roomOf(a.x) < this.stage ||
      this.roomOf(a.x) < this.roomOf(leader.x) ||
      (this.inStageBounds(leader.x, leader.y) && !this.inStageBounds(a.x, a.y));
    const far = dist(a.x, a.y, leader.x, leader.y) > 8.6;
    const following = behind || far || dist(a.x, a.y, leader.x, leader.y) > 4.2;
    const mem = this.followMem.get(a.id) ?? { x: a.x, y: a.y, t: this.time, behindT: 0 };
    mem.behindT = behind ? mem.behindT + dt : 0;
    let stuck = false;
    if (following && this.time - mem.t >= 1) {
      stuck = dist(a.x, a.y, mem.x, mem.y) < 0.3;
      mem.x = a.x;
      mem.y = a.y;
      mem.t = this.time;
    } else if (!following) {
      mem.x = a.x;
      mem.y = a.y;
      mem.t = this.time;
    }
    this.followMem.set(a.id, mem);
    const outsideStage = this.inStageBounds(leader.x, leader.y) && !this.inStageBounds(a.x, a.y);
    if (!far && !stuck && mem.behindT < (outsideStage ? 0.35 : 0.9)) return;
    const spot = this.safeFollowSpot(leader);
    if (spot) this.blinkPartner(a, spot);
  }

  private playerControlled(hero: Actor): boolean {
    return hero.controlled || (this.coop && this.heroSlot(hero) < Math.max(1, this.humans));
  }

  private nudgeToWalkable(hero: Actor): void {
    if (this.walkable(hero.x, hero.y, Math.min(hero.r, 0.34))) return;
    const room = this.roomOf(hero.x);
    for (let radius = 0.25; radius <= 1.1; radius += 0.25) {
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const x = hero.x + Math.cos(ang) * radius;
        const y = hero.y + Math.sin(ang) * radius;
        if (this.roomOf(x) < room) continue;
        if (this.walkable(x, y, Math.min(hero.r, 0.34))) {
          hero.x = x;
          hero.y = y;
          return;
        }
      }
    }
  }

  private ensureFieldHeroesSafe(afterSwap: boolean): void {
    const leader = this.hero();
    for (const hero of this.fieldHeroes()) {
      if (this.playerControlled(hero)) {
        this.nudgeToWalkable(hero);
        continue;
      }
      const clipped = !this.walkable(hero.x, hero.y, Math.min(hero.r, 0.34));
      const stranded = this.roomOf(hero.x) < this.stage;
      if (!clipped && !(afterSwap && stranded)) continue;
      const spot = this.safeFollowSpot(leader);
      if (spot) this.blinkPartner(hero, spot);
    }
  }

  private separateSquad(dt: number): void {
    const heroes = this.actors.filter((h) => h.kind === "hero" && h.onField && !h.down);
    const minSep = 2.5;
    for (const a of heroes) {
      if (a.controlled || (this.coop && this.heroSlot(a) < Math.max(1, this.humans))) continue;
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
    const vader = this.actors.find((e) => (e.kind === "vader" || e.kind === "boba") && !e.down);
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
        const stand = enemy.kind === "vader" || enemy.kind === "boba" ? 1.55 : 1.35;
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
        .filter((h) => h.team === "rebel" && !h.down && h.kind !== "leia" && (h.kind !== "hero" || h.onField))
        .sort((p, q) => dist(a.x, a.y, p.x, p.y) - dist(a.x, a.y, q.x, q.y))[0];
    if (!target) return;
    const d = dist(a.x, a.y, target.x, target.y);
    a.facing = Math.atan2(target.y - a.y, target.x - a.x);
    const inSmoke = this.smoke.some((s) => dist(s.x, s.y, a.x, a.y) < 2.4);
    if (inSmoke && a.kind !== "vader" && a.kind !== "boba") return;
    if (a.kind === "boba") {
      const prefer = 5.4;
      const n = norm(target.x - a.x, target.y - a.y);
      if (a.aiT <= 0 && d < 8) {
        this.tryMove(a, n.x * 2.8, n.y * 2.8);
        a.aiT = 2.4;
        this.burst(a.x, a.y, "#f0c14a", "ring");
      }
      if (d > prefer) this.tryMove(a, n.x * a.speed * dt, n.y * a.speed * dt);
      else this.tryMove(a, -n.y * a.speed * 0.5 * dt, n.x * a.speed * 0.5 * dt);
      if (a.attackCd <= 0 && d < 11) {
        this.fire(a, target.x, target.y, 8, "#ffb347", true);
        this.fire(a, target.x + 0.4, target.y, 8, "#ffb347", true);
        a.attackCd = 0.72 * this.tune.fireRate;
        audio.blaster();
      }
      return;
    }
    if (a.kind === "gamorrean") {
      if (d > 1.15) {
        const n = norm(target.x - a.x, target.y - a.y);
        this.tryMove(a, n.x * a.speed * dt, n.y * a.speed * dt);
      } else if (a.attackCd <= 0) {
        this.hurt(target, 8, a);
        a.attackCd = 1.05 * this.tune.fireRate;
        audio.clash();
      }
      return;
    }
    if (a.kind === "atst") {
      const prefer = 6.2;
      const n = norm(target.x - a.x, target.y - a.y);
      if (d > prefer) this.tryMove(a, n.x * a.speed * dt, n.y * a.speed * dt);
      if (a.attackCd <= 0 && d < 12) {
        this.fire(a, target.x - 0.35, target.y, 9, "#ff8844", true);
        this.fire(a, target.x + 0.35, target.y, 9, "#ff8844", true);
        a.attackCd = 1.35 * this.tune.fireRate;
        audio.blaster();
      }
      return;
    }
    if (a.kind === "palpatine") {
      const prefer = 5.6;
      const n = norm(target.x - a.x, target.y - a.y);
      if (d > prefer) this.tryMove(a, n.x * a.speed * dt, n.y * a.speed * dt);
      else this.tryMove(a, -n.y * a.speed * 0.4 * dt, n.x * a.speed * 0.4 * dt);
      if (a.attackCd <= 0 && d < 11) {
        a.aiT = 0.7;
        this.burst(a.x, a.y, "#7ec8ff", "ring");
        this.fire(a, target.x, target.y, 12, "#6ec8ff", true);
        this.fire(a, target.x + 0.5, target.y - 0.3, 10, "#9ad8ff", true);
        a.attackCd = 1.15 * this.tune.fireRate;
        audio.force();
        this.message = "FORCE LIGHTNING";
      }
      return;
    }
    if (a.kind === "heavy") {
      const prefer = 4.4;
      const n = norm(target.x - a.x, target.y - a.y);
      if (d > prefer) this.tryMove(a, n.x * a.speed * dt, n.y * a.speed * dt);
      else this.tryMove(a, -n.y * a.speed * 0.45 * dt, n.x * a.speed * 0.45 * dt);
      if (a.attackCd <= 0 && d < 9) {
        this.fire(a, target.x, target.y, 9, "#ff8844", true);
        a.attackCd = 1.55 * this.tune.fireRate;
        audio.blaster();
      }
      return;
    }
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
    const prefer = a.kind === "officer" || a.kind === "probe" ? 6.5 : 5.2;
    const n = norm(target.x - a.x, target.y - a.y);
    if (d > prefer) this.tryMove(a, n.x * a.speed * dt, n.y * a.speed * dt);
    else if (d < prefer - 1.5) this.tryMove(a, -n.x * a.speed * dt, -n.y * a.speed * dt);
    else this.tryMove(a, -n.y * a.speed * 0.6 * dt, n.x * a.speed * 0.6 * dt);
    if (a.attackCd <= 0 && d < 10) {
      this.fire(a, target.x, target.y, a.kind === "officer" || a.kind === "probe" ? 5 : 6, "#ff4d4d", true);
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
    if (!def || def.weapon === "saber" || def.weapon === "spear") {
      this.melee(a, def?.weapon === "spear" ? 16 : 18, def?.weapon === "spear" ? 1.55 : 1.7);
      this.slashArc(a);
      a.attackCd = def?.weapon === "spear" ? 0.3 : 0.38;
      if (def?.weapon === "spear") audio.clash();
      else audio.saber();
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
    if (id === "spear") {
      this.melee(a, 20, 1.5);
      this.slashArc(a);
      audio.clash();
    } else if (id === "sling") {
      const enemy = this.nearestEnemy(a);
      if (enemy) {
        enemy.stun = 2.4;
        this.hurt(enemy, this.outgoing(a, 14), a);
      }
      this.burst(a.x, a.y, "#d7b07a", "ring");
      audio.clash();
    } else if (id === "logtrap") {
      for (const e of this.actors) {
        if (e.team === "empire" && dist(a.x, a.y, e.x, e.y) < 4.4) {
          e.stun = 2.8;
          this.hurt(e, this.outgoing(a, 18), a);
        }
      }
      this.burst(a.x, a.y, "#8a5a32", "ring");
      audio.explosion();
    } else if (id === "saber") {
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
    } else if (id === "twin") {
      this.fire(a, a.x + Math.cos(a.facing) * 10, a.y + Math.sin(a.facing) * 10, 14, "#f0c14a", false);
      this.fire(a, a.x + Math.cos(a.facing + 0.12) * 10, a.y + Math.sin(a.facing + 0.12) * 10, 14, "#f0c14a", false);
      audio.blaster();
    } else if (id === "flare") {
      const enemy = this.nearestEnemy(a);
      if (enemy) {
        enemy.stun = 2.2;
        this.hurt(enemy, this.outgoing(a, 16), a);
        this.smoke.push({ id: this.nextSmokeId++, x: enemy.x, y: enemy.y, t: 3.2 });
      }
      audio.clash();
    } else if (id === "dl44" || id === "precision") {
      this.fire(a, a.x + Math.cos(a.facing) * 10, a.y + Math.sin(a.facing) * 10, id === "precision" ? 16 : 18, "#ff6b6b", false);
      audio.blaster();
    } else if (id === "fan") {
      for (let i = -2; i <= 2; i++) {
        const ang = a.facing + i * 0.16;
        this.shots.push({
          id: this.nextShotId++,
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
          this.hurt(e, this.outgoing(a, 10), a);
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
        this.hurt(enemy, this.outgoing(a, 12), a);
        this.fx.push({ id: this.nextFxId++, x: a.x, y: a.y, tx: enemy.x, ty: enemy.y, life: 0.2, max: 0.2, kind: "beam", color: "#7ee7ff" });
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
      this.smoke.push({ id: this.nextSmokeId++, x: a.x, y: a.y, t: 4.5 });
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
      id: this.nextFxId++,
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

  private outgoing(a: Actor, dmg: number): number {
    if (a.kind !== "hero") return dmg;
    const ai = !a.controlled && !(this.guestPilot && a.id === `p${this.partner}`);
    return ai ? dmg * 0.4 : dmg;
  }

  private updatePickups(): void {
    const hero = this.hero();
    for (const p of this.pickups) {
      if (p.taken) continue;
      if (dist(hero.x, hero.y, p.x, p.y) < 1.3) {
        p.taken = true;
        const heal = this.difficulty === "padawan" ? 40 : this.difficulty === "master" ? 16 : 26;
        hero.hp = Math.min(hero.maxHp, hero.hp + heal);
        this.message = "HEALTH PACK";
        audio.ui();
      }
    }
  }

  private slashArc(a: Actor): void {
    const color = a.charId ? CHARACTERS[a.charId].saberColor ?? "#7ad0ff" : "#7ad0ff";
    this.fx.push({
      id: this.nextFxId++,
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
        this.hurt(e, this.outgoing(a, dmg + (a.buff > 0 ? 6 : 0)), a);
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
        this.hurt(e, this.outgoing(a, dmg), a);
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
      id: this.nextShotId++,
      x: a.x,
      y: a.y,
      vx: n.x * 12,
      vy: n.y * 12,
      life: 1.1,
      dmg: this.outgoing(a, dmg + (a.buff > 0 ? 4 : 0)),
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
        if (a.down || a.team === s.team || a.kind === "leia" || (a.kind === "hero" && !a.onField)) continue;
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
      const vaderHit = src?.kind === "vader" || src?.kind === "boba";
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
      if (a.team === "empire") a.fade = 1.2;
      this.burst(a.x, a.y, a.team === "empire" ? "#ffb347" : "#7ee7ff", "boom");
      if (a.team === "empire") audio.explosion();
    }
  }

  private explode(x: number, y: number, r: number, dmg: number): void {
    for (const e of this.actors) {
      if (e.down || e.kind === "leia" || (e.kind === "hero" && !e.onField)) continue;
      if (dist(x, y, e.x, e.y) < r) this.hurt(e, dmg, null, false);
    }
    this.burst(x, y, "#ffb347", "boom");
    audio.explosion();
  }

  private burst(x: number, y: number, color: string, kind: Fx["kind"]): void {
    this.fx.push({ id: this.nextFxId++, x, y, life: 0.35, max: 0.35, kind, color });
  }

  private updateTerminals(dt: number): void {
    for (const t of this.terminals) {
      if (t.done) continue;
      const helper = this.actors.find(
        (a) => a.kind === "hero" && a.onField && !a.down && dist(a.x, a.y, t.x + 0.5, t.y + 0.5) < 1.6,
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

  private stageTerminalsDone(): boolean {
    if (this.act === 1) {
      if (this.stage === 1) return this.terminals[0]?.done === true;
      if (this.stage === 2) return Boolean(this.terminals[1]?.done && this.terminals[2]?.done);
      if (this.episode === "ep6") return this.terminals[3]?.done === true;
      return true;
    }
    if (this.stage === 1) return this.terminals[0]?.done === true;
    if ((this.episode === "ep5" || this.episode === "ep6") && this.act === 3 && this.stage === 2) return true;
    if (this.stage === 2) return Boolean(this.terminals[1]?.done && this.terminals[2]?.done);
    if (this.episode === "ep5") return true;
    if (this.episode === "ep6" && this.act === 2) return this.terminals[3]?.done === true;
    return this.terminals[3]?.done === true;
  }

  private livingStageEnemies(): Actor[] {
    const zone = this.stageBounds();
    return this.actors.filter((a) => a.team === "empire" && !a.down && a.x >= zone.x0 - 1 && a.x <= zone.x1 + 1);
  }

  private updateObjectives(dt: number): void {
    const living = this.livingStageEnemies();
    const p = this.hero();
    if (this.stage === 2 && this.stageWave < 2 && living.length === 0 && this.spawnT <= 0) {
      this.spawnT = 1.1;
      this.spawnStageWave();
      this.message = "IMPERIAL REINFORCEMENTS";
      audio.alarm();
    }
    if (this.stage < 3 && this.stageTerminalsDone() && living.length === 0 && (this.stage === 1 || this.stageWave >= 2)) {
      this.doorsOpen[this.stage - 1] = true;
      this.message = "BLAST DOOR OPEN — ADVANCE";
    }
    const gateX = this.act === 1 ? (this.stage === 1 ? 17 : 35) : this.stage === 1 ? 19 : 41;
    if (this.stage < 3 && this.doorsOpen[this.stage - 1] && p.x > gateX + 0.8) {
      this.beginStage(this.stage + 1);
      if (this.difficulty === "padawan") this.recoverSquad();
    }

    if (this.episode === "ep4" && this.act === 2 && this.stage >= 2 && this.terminals[1]?.done && this.terminals[2]?.done && !this.leiaRescued) {
      if (dist(p.x, p.y, 36, 8) < 2.4) this.rescueLeia();
      else this.message = "CELL OPEN — RESCUE LEIA";
    }
    if (this.leiaRescued) {
      const npc = this.actors.find((a) => a.id === "leia-npc");
      if (npc) {
        const n = norm(p.x - npc.x, p.y - npc.y);
        npc.x += n.x * 3.4 * dt;
        npc.y += n.y * 3.4 * dt;
      }
    }

    if (this.stage === 3) {
      if (this.episode === "ep5" && this.act === 1) {
        this.speederLaunch = true;
        this.message = "SNOWSPEEDERS — ENGAGE THE AT-AT";
        return;
      }
      if (this.episode === "ep6" && this.act === 3) {
        this.falconLaunch = true;
        this.message = "MILLENNIUM FALCON — REACTOR CORE RUN";
        return;
      }
      const bossDown = this.vaderSpawned && !this.actors.some((a) => (a.kind === "vader" || a.kind === "boba" || a.kind === "atst" || a.kind === "palpatine") && !a.down);
      const escapeReady =
        this.episode === "ep6"
          ? bossDown && this.stageTerminalsDone()
          : this.episode === "ep5"
            ? bossDown
            : this.act === 1
              ? bossDown
              : bossDown && this.stageTerminalsDone() && this.leiaRescued;
      if (escapeReady) {
        this.doorsOpen[2] = true;
        this.doorOpen = true;
        this.message = this.episode === "ep6" ? (this.act === 1 ? "BARGE CLEAR — REACH THE SKIFF" : "SHIELD DOWN — REACH THE EXTRACTION") : this.episode === "ep5" ? "ROUTE CLEAR — REACH THE FALCON" : this.act === 1 ? "HANGAR CLEAR — REACH THE CORRIDOR" : "ESCAPE LOCK OPEN — REACH THE FALCON";
      }
      if (this.doorOpen && p.x > this.w - 3.2) {
        this.won = true;
        this.message = this.episode === "ep6" ? (this.act === 1 ? "SAIL BARGE DESTROYED" : "SHIELD GENERATOR DESTROYED") : this.episode === "ep5" ? "FALCON AWAY" : this.act === 1 ? "HANGAR SECURED" : "DETENTION BLOCK ESCAPED";
        audio.stopHum();
      }
    }
  }

  private rescueLeia(): void {
    this.leiaRescued = true;
    this.message = "PRINCESS LEIA RESCUED";
    audio.ui();
    const npc = this.actors.find((a) => a.id === "leia-npc");
    if (npc) npc.invuln = 0;
    if (!this.squad.includes("leia")) {
      const def = CHARACTERS.leia;
      const i = this.squad.length;
      this.squad.push("leia");
      const hero = this.hero();
      this.actors.push({
        id: `p${i}`,
        team: "rebel",
        kind: "hero",
        charId: "leia",
        onField: false,
        x: hero.x,
        y: hero.y,
        hp: def.maxHp,
        maxHp: def.maxHp,
        r: def.radius / TILE,
        speed: def.speed / TILE,
        facing: 0,
        cd: [0, 0, 0, 0],
        stun: 0,
        deflect: 0,
        invuln: 0.4,
        buff: 0,
        shield: 0,
        down: false,
        attackCd: 0,
        aiT: 0,
        controlled: false,
      });
    }
  }

  followCam(dt: number): void {
    const player = this.actors.find((a) => a.id === `p${this.localHero}`) ?? this.hero();
    const iso = this.toScreen(player.x, player.y, 0, 0);
    this.camX += (iso.x - this.camX) * Math.min(1, dt * 6);
    this.camY += (iso.y - this.camY) * Math.min(1, dt * 6);
  }

  hud(): GroundHud {
    const portraits = this.squad.map((id, i) => {
      const a = this.actors.find((h) => h.id === `p${i}`)!;
      return { id, hp: a.hp, maxHp: a.maxHp, active: i === this.active, partner: i === this.partner, bench: !a.onField, down: a.down };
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
    const stageLabel = this.stage === 3 ? "STAGE 3/3 — BOSS" : `STAGE ${this.stage}/3`;
    const counter = stageLabel;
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
      stage: this.stage,
      stageLabel,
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
    const doorX = this.act === 1 ? (this.stage === 1 ? 17.5 : 35.5) : this.stage === 1 ? 19.5 : 41.5;
    const doorY = this.act === 1 ? 12 : 8.5;
    if (this.episode === "ep5" && this.act === 3 && this.stage === 2) {
      const vader = this.actors.find((a) => a.kind === "vader" && !a.down);
      if (vader) {
        return {
          line: "STAGE 2/3 — BOSS: Survive Vader Phase 1",
          waypoint: { x: vader.x, y: vader.y },
          assist: this.assistFor(["lukebespin", "luke"], "Tap to swap to Luke & Fight", 0),
          highlight: { x: vader.x, y: vader.y, kind: "enemy" },
        };
      }
    }
    if (this.stage < 3 && this.doorsOpen[this.stage - 1]) {
      return {
        line: `STAGE ${this.stage}/3: Blast door open — advance to the next zone`,
        waypoint: { x: doorX + 1.4, y: doorY },
        assist: null,
        highlight: { x: doorX, y: doorY, kind: "door" },
      };
    }
    if (this.episode === "ep6" && this.act === 3 && this.stage === 1) {
      const vader = this.actors.find((a) => a.kind === "vader" && !a.down);
      if (vader) {
        return {
          line: "STAGE 1/3 — DUEL: Defeat Darth Vader",
          waypoint: { x: vader.x, y: vader.y },
          assist: this.assistFor(["lukejedi"], "Tap to swap to Luke (Jedi) & Fight", 0),
          highlight: { x: vader.x, y: vader.y, kind: "enemy" },
        };
      }
    }
    if (this.episode === "ep6" && this.act === 3 && this.stage === 2) {
      const pal = this.actors.find((a) => a.kind === "palpatine" && !a.down);
      if (pal) {
        return {
          line: "STAGE 2/3 — BOSS: Defeat Emperor Palpatine",
          waypoint: { x: pal.x, y: pal.y },
          assist: this.assistFor(["lukejedi"], "Tap to swap to Luke (Jedi) & Fight", 0),
          highlight: { x: pal.x, y: pal.y, kind: "enemy" },
        };
      }
    }
    if (this.stage === 3) {
      const vader = this.actors.find((a) => (a.kind === "vader" || a.kind === "boba" || a.kind === "atst") && !a.down);
      if (vader) {
        return {
          line:
            this.episode === "ep6"
              ? vader.kind === "atst"
                ? "STAGE 3/3 — BOSS: Destroy the AT-ST"
                : "STAGE 3/3 — BOSS: Defeat Boba Fett"
              : this.episode === "ep5"
                ? vader.kind === "boba"
                  ? "STAGE 3/3 — BOSS: Defeat Boba Fett"
                  : "STAGE 3/3 — BOSS: Survive Vader Phase 2"
                : this.act === 1
                  ? "STAGE 3/3 — BOSS: Defeat Darth Vader"
                  : "STAGE 3/3 — BOSS: Hold off Vader and slice the escape lock",
          waypoint: { x: vader.x, y: vader.y },
          assist: this.assistFor(["luke", "obiwan", "lukebespin", "lukejedi", "wicket", "lando"], "Tap to swap & Fight", 0),
          highlight: { x: vader.x, y: vader.y, kind: "enemy" },
        };
      }
      if (this.episode === "ep6" && !this.stageTerminalsDone()) {
        const terminal = this.act === 1 ? this.terminals[3]! : this.terminals[3]!;
        return {
          line: this.act === 1 ? "STAGE 3/3: Blow the deck cannon" : "STAGE 3/3: Blow the shield generator",
          waypoint: { x: terminal.x + 0.5, y: terminal.y + 0.5 },
          assist: this.assistFor(["r2", "c3po"], "Tap to swap to R2-D2 & Slice", 0),
          highlight: { x: terminal.x + 0.5, y: terminal.y + 0.5, kind: "terminal" },
        };
      }
      if (this.episode === "ep4" && this.act === 2 && !this.stageTerminalsDone()) {
        const terminal = this.terminals[3]!;
        return {
          line: "STAGE 3/3: Slice the escape lock",
          waypoint: { x: terminal.x + 0.5, y: terminal.y + 0.5 },
          assist: this.assistFor(["r2", "c3po"], "Tap to swap to R2-D2 & Slice", 0),
          highlight: { x: terminal.x + 0.5, y: terminal.y + 0.5, kind: "terminal" },
        };
      }
      return {
        line: this.episode === "ep6" ? (this.act === 1 ? "STAGE 3/3: Reach the skiff" : "STAGE 3/3: Reach the extraction point") : this.episode === "ep5" ? "STAGE 3/3: Reach the Millennium Falcon" : this.act === 1 ? "STAGE 3/3: Reach the hangar corridor" : "STAGE 3/3: Reach the Millennium Falcon",
        waypoint: { x: this.w - 2.2, y: doorY },
        assist: null,
        highlight: { x: this.w - 1.5, y: doorY, kind: "door" },
      };
    }
    const open = this.terminals.filter((t) => !t.done && ((this.stage === 1 && t === this.terminals[0]) || (this.stage === 2 && (t === this.terminals[1] || t === this.terminals[2]))));
    if (open.length) {
      const terminal = open.slice().sort((a, b) => dist(hero.x, hero.y, a.x, a.y) - dist(hero.x, hero.y, b.x, b.y))[0]!;
      return {
        line:
          this.episode === "ep6"
            ? this.act === 1
              ? this.stage === 1
                ? "STAGE 1/3: Clear the dungeon and slice the palace gate"
                : "STAGE 2/3: Disable both sail-barge deck clamps"
              : this.act === 2
                ? this.stage === 1
                  ? "STAGE 1/3: Clear the speeder trail and slice the sensor"
                  : "STAGE 2/3: Override both bunker approach relays"
                : "STAGE 1/3: Clear the throne room guards"
            : this.episode === "ep5"
            ? this.act === 1
              ? this.stage === 1
                ? "STAGE 1/3: Clear Probe Droids and slice the shield relay"
                : "STAGE 2/3: Activate both transport relays"
              : this.act === 2
                ? this.stage === 1
                  ? "STAGE 1/3: Clear the ambush and slice the lift terminal"
                  : "STAGE 2/3: Override both bulkhead locks"
                : this.stage === 1
                  ? "STAGE 1/3: Clear the guards and disable the clamp controls"
                  : "STAGE 2/3: Open the reactor gantry"
            : this.act === 1
              ? this.stage === 1
                ? "STAGE 1/3: Clear the patrol and slice the blast-door terminal"
                : "STAGE 2/3: Disable both power terminals and clear the waves"
              : this.stage === 1
                ? "STAGE 1/3: Clear the checkpoint and slice the elevator lock"
                : "STAGE 2/3: Disable both cell locks and free Leia",
        waypoint: { x: terminal.x + 0.5, y: terminal.y + 0.5 },
        assist: this.assistFor(["r2", "c3po"], "Tap to swap to R2-D2 & Slice", 0),
        highlight: { x: terminal.x + 0.5, y: terminal.y + 0.5, kind: "terminal" },
      };
    }
    if (this.episode === "ep4" && this.act === 2 && this.stage === 2 && !this.leiaRescued) {
      return {
        line: "STAGE 2/3: Rescue Princess Leia",
        waypoint: { x: 36.5, y: 8.5 },
        assist: this.assistFor(["luke", "obiwan", "han", "leia"], "Tap to swap & Rescue Leia", 0),
        highlight: { x: 36.5, y: 8.5, kind: "cell" },
      };
    }
    return {
      line: `STAGE ${this.stage}/3: Clear the remaining Imperials`,
      waypoint: { x: hero.x, y: hero.y },
      assist: null,
      highlight: null,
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
    const r = (n: number) => Math.round(n * 100) / 100;
    const staticState = {
      terminals: this.terminals.map((t) => ({ x: t.x, y: t.y, p: Math.round(t.progress), d: t.done ? 1 : 0, l: t.label })),
      doorsOpen: this.doorsOpen,
      doorOpen: this.doorOpen ? 1 : 0,
      leiaRescued: this.leiaRescued ? 1 : 0,
      stage: this.stage,
      squad: this.squad,
      pickups: this.pickups,
    };
    const key = JSON.stringify(staticState);
    const includeStatic = key !== this.staticSnap;
    if (includeStatic) this.staticSnap = key;
    return {
      a: this.actors
        .filter((actor) => !actor.down || actor.kind === "hero")
        .map((actor) => ({
          i: actor.id,
          k: actor.kind,
          c: actor.charId,
          x: r(actor.x),
          y: r(actor.y),
          h: Math.round(actor.hp),
          m: actor.maxHp,
          f: r(actor.facing),
          d: actor.down ? 1 : 0,
          o: actor.onField ? 1 : 0,
          t: actor.team,
        })),
      s: this.shots.map((shot) => ({
        i: shot.id,
        x: r(shot.x),
        y: r(shot.y),
        vx: r(shot.vx),
        vy: r(shot.vy),
        c: shot.color,
        t: shot.team,
      })),
      fx: this.fx.map((f) => ({ i: f.id, x: r(f.x), y: r(f.y), l: r(f.life), m: f.max, k: f.kind, c: f.color, tx: f.tx, ty: f.ty, f: f.facing })),
      st: includeStatic ? staticState : undefined,
      p: this.partner,
      ac: this.active,
      w: this.won ? 1 : 0,
      ls: this.lost ? 1 : 0,
      sl: this.speederLaunch ? 1 : 0,
      fl: this.falconLaunch ? 1 : 0,
    };
  }

  applySnapshot(data: Record<string, unknown>): void {
    if (data.sl) this.speederLaunch = true;
    if (data.fl) this.falconLaunch = true;
    if (data.speederLaunch) this.speederLaunch = true;
    if (data.falconLaunch) this.falconLaunch = true;
    const prevActors = new Map(this.actors.map((actor) => [actor.id, actor]));
    const prevShots = new Map(this.shots.map((shot) => [shot.id, shot]));
    if (Array.isArray(data.a)) {
      this.actors = (data.a as Record<string, unknown>[]).map((row) => {
        const id = String(row.i);
        const prev = prevActors.get(id);
        const x = Number(row.x);
        const y = Number(row.y);
        return {
          id,
          team: row.t === "empire" ? "empire" : "rebel",
          kind: row.k as Actor["kind"],
          charId: typeof row.c === "string" ? (row.c as CharacterId) : prev?.charId,
          x: prev?.x ?? x,
          y: prev?.y ?? y,
          tx: x,
          ty: y,
          hp: Number(row.h),
          maxHp: Number(row.m),
          r: prev?.r ?? 0.4,
          speed: prev?.speed ?? 3,
          facing: Number(row.f),
          cd: prev?.cd ?? [0, 0, 0, 0],
          stun: 0,
          deflect: 0,
          invuln: 0,
          buff: 0,
          shield: 0,
          down: row.d === 1,
          attackCd: 0,
          aiT: 0,
          controlled: prev?.controlled ?? false,
          onField: row.o !== 0,
        };
      });
    } else if (Array.isArray(data.actors)) {
      this.actors = data.actors as Actor[];
    }
    if (Array.isArray(data.s)) {
      this.shots = (data.s as Record<string, unknown>[]).map((row) => {
        const id = Number(row.i);
        const prev = prevShots.get(id);
        const x = Number(row.x);
        const y = Number(row.y);
        return {
          id,
          x: prev?.x ?? x,
          y: prev?.y ?? y,
          vx: Number(row.vx),
          vy: Number(row.vy),
          life: 1,
          dmg: 0,
          team: row.t === "empire" ? "empire" : "rebel",
          color: String(row.c ?? "#ff4d4d"),
          reflectable: false,
          tx: x,
          ty: y,
        } as Shot & { tx: number; ty: number };
      });
    } else if (Array.isArray(data.shots)) {
      this.shots = data.shots as Shot[];
    }
    if (Array.isArray(data.fx)) {
      this.fx = (data.fx as Record<string, unknown>[]).map((row) => ({
        id: Number(row.i),
        x: Number(row.x),
        y: Number(row.y),
        life: Number(row.l),
        max: Number(row.m),
        kind: row.k as Fx["kind"],
        color: String(row.c ?? "#ffffff"),
        tx: typeof row.tx === "number" ? row.tx : undefined,
        ty: typeof row.ty === "number" ? row.ty : undefined,
        facing: typeof row.f === "number" ? row.f : undefined,
      }));
    }
    const st = data.st as
      | {
          terminals: { x: number; y: number; p: number; d: number; l: string }[];
          doorsOpen: boolean[];
          doorOpen: number;
          leiaRescued: number;
          stage: number;
          squad: CharacterId[];
          pickups: { x: number; y: number; taken: boolean }[];
        }
      | undefined;
    if (st) {
      this.terminals = st.terminals.map((t) => ({ x: t.x, y: t.y, progress: t.p, done: t.d === 1, label: t.l }));
      this.doorsOpen = st.doorsOpen;
      this.doorOpen = st.doorOpen === 1;
      this.leiaRescued = st.leiaRescued === 1;
      this.stage = st.stage;
      this.squad = st.squad;
      this.pickups = st.pickups;
    } else if (Array.isArray(data.terminals)) {
      this.terminals = data.terminals as Terminal[];
      if (typeof data.doorOpen === "boolean") this.doorOpen = data.doorOpen;
      if (Array.isArray(data.doorsOpen)) this.doorsOpen = data.doorsOpen as boolean[];
    }
    if (typeof data.p === "number") this.partner = data.p;
    if (typeof data.ac === "number") this.active = data.ac;
    if (typeof data.partner === "number") this.partner = data.partner;
    if (typeof data.active === "number") this.active = data.active;
    if (typeof data.stage === "number") this.stage = data.stage;
    this.won = data.w === 1 || data.won === true;
    this.lost = data.ls === 1 || data.lost === true;
  }

  interpolateGuest(dt: number): void {
    const k = Math.min(1, dt * 14);
    for (const actor of this.actors) {
      if (actor.tx === undefined || actor.ty === undefined) continue;
      actor.x += (actor.tx - actor.x) * k;
      actor.y += (actor.ty - actor.y) * k;
    }
    for (const shot of this.shots) {
      const target = shot as Shot & { tx?: number; ty?: number };
      if (target.tx === undefined || target.ty === undefined) continue;
      shot.x += (target.tx - shot.x) * k;
      shot.y += (target.ty - shot.y) * k;
    }
  }
}
