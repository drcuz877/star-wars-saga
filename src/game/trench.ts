import { audio } from "../audio";
import { tuneFor, type DifficultyTune } from "../data/difficulty";
import type { Difficulty } from "../data/types";
import type { InputState } from "../input";
import { clamp, dist, rand } from "./math";

export interface TrenchHud {
  mode: "trench" | "hoth";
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
  objectiveLine: string;
  difficulty: string;
  reticleLabel: string;
  torpedoReady: boolean;
  failReason: string;
  distanceMeter: string;
  sectorLabel: string;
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
  id: string;
  x: number;
  y: number;
  z: number;
  hp: number;
  maxHp: number;
  kind: "tie" | "vader" | "turret" | "snow" | "atat";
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
  distance = 108000;
  speed = 62;
  heading = 0;
  fireCd = 0;
  torpCd = 0;
  spawnT = 0;
  vaderSpawned = false;
  won = false;
  lost = false;
  message = "";
  failReason = "";
  locked = false;
  graceT = 3.8;
  bolts: Bolt[] = [];
  foes: Foe[] = [];
  sparks: Spark[] = [];
  wingmen: { x: number; y: number }[] = [];
  difficulty: Difficulty;
  tune: DifficultyTune;
  mode: "trench" | "hoth" = "trench";
  atatHp = 0;
  atatMax = 0;

  constructor(wingmanCount = 0, difficulty: Difficulty = "knight", mode: "trench" | "hoth" = "trench") {
    this.difficulty = difficulty;
    this.tune = tuneFor(difficulty);
    this.mode = mode;
    if (mode === "hoth") {
      this.distance = 62000;
      this.atatMax = Math.round(220 * this.tune.trenchHp);
      this.atatHp = this.atatMax;
    }
    for (let i = 0; i < 6; i++) this.spawnTurret(true);
    for (let i = 0; i < wingmanCount; i++) this.wingmen.push({ x: (i - 0.5) * 1.4, y: 0.4 });
  }

  private spawnTurret(opening = false): void {
    const side = Math.random() < 0.5 ? -1 : 1;
    const hp = Math.round(18 * this.tune.trenchHp);
    this.foes.push({
      id: `turret-${Math.random().toString(36).slice(2, 8)}`,
      x: side * 3.4,
      y: rand(-0.4, 1.1),
      z: opening ? rand(78, 168) : rand(96, 176),
      hp,
      maxHp: hp,
      kind: "turret",
      cd: rand(1.1, 2.2) * this.tune.trenchFireRate,
    });
  }

  private spawnSnow(): void {
    const hp = Math.round(20 * this.tune.trenchHp);
    this.foes.push({
      id: `snow-${Math.random().toString(36).slice(2, 8)}`,
      x: rand(-2.2, 2.2),
      y: rand(-1.2, 0.7),
      z: rand(128, 176),
      hp,
      maxHp: hp,
      kind: "snow",
      cd: rand(0.9, 1.6) * this.tune.trenchFireRate,
    });
  }

  private spawnTie(vader: boolean): void {
    const hp = Math.round((vader ? 80 : 22) * this.tune.trenchHp);
    this.foes.push({
      id: `${vader ? "vader" : "tie"}-${Math.random().toString(36).slice(2, 8)}`,
      x: rand(-2.2, 2.2),
      y: rand(-1.2, 0.7),
      z: rand(128, 176),
      hp,
      maxHp: hp,
      kind: vader ? "vader" : "tie",
      cd: rand(0.8, 1.5) * this.tune.trenchFireRate,
    });
    audio.tie();
  }

  private launchTorpedo(): void {
    if (this.torpedoes <= 0) {
      this.message = this.mode === "hoth" ? "NO TOW CABLE LEFT" : "NO TORPEDOES LEFT";
      return;
    }
    if (!this.locked) {
      this.message = this.mode === "hoth" ? "TOW CABLE NOT LOCKED" : "TARGETING COMPUTER NOT LOCKED";
      return;
    }
    this.torpedoes -= 1;
    this.bolts.push({ x: this.x, y: this.y, z: 4, vz: 70, team: "rebel", torpedo: true });
    this.torpCd = 0.6;
    audio.torpedo();
  }

  update(dt: number, input: InputState): void {
    if (this.won || this.lost) return;
    this.time += dt;
    this.fireCd = Math.max(0, this.fireCd - dt);
    this.torpCd = Math.max(0, this.torpCd - dt);
    this.spawnT -= dt;
    this.graceT = Math.max(0, this.graceT - dt);
    this.message = "";

    this.vx += input.moveX * 18 * dt;
    this.vy += -input.moveY * 14 * dt;
    this.vx *= 0.9;
    this.vy *= 0.9;
    this.x = clamp(this.x + this.vx * dt * 8, -2.6, 2.6);
    this.y = clamp(this.y + this.vy * dt * 8, -1.6, 1.5);
    this.heading = this.x * 12;

    this.distance = Math.max(0, this.distance - this.speed * dt * 18);
    this.locked =
      this.mode === "hoth"
        ? this.distance < 4200 && this.atatHp <= this.atatMax * 0.55 && Math.abs(this.x) < 1.05 && Math.abs(this.y) < 0.85
        : this.distance < 3200 && Math.abs(this.x) < 0.85 && Math.abs(this.y) < 0.7;

    if (input.firing && this.locked && this.torpCd <= 0) {
      this.launchTorpedo();
    } else if (input.firing && this.fireCd <= 0) {
      this.bolts.push({ x: this.x - 0.42, y: this.y + 0.12, z: 3.4, vz: 96, team: "rebel" });
      this.bolts.push({ x: this.x + 0.42, y: this.y + 0.12, z: 3.4, vz: 96, team: "rebel" });
      this.bolts.push({ x: this.x - 0.28, y: this.y - 0.08, z: 3.2, vz: 96, team: "rebel" });
      this.bolts.push({ x: this.x + 0.28, y: this.y - 0.08, z: 3.2, vz: 96, team: "rebel" });
      this.fireCd = 0.12;
      audio.blaster();
    }
    if (input.torpedo && this.torpCd <= 0) this.launchTorpedo();

    for (const b of this.bolts) b.z += b.vz * dt;
    for (const f of this.foes) {
      f.z -= this.speed * dt * (f.kind === "turret" ? 1 : 1.15);
      f.cd -= dt;
      if (f.kind !== "turret") {
        f.x += Math.sin(this.time * 1.7 + f.z) * dt * 1.4;
        f.y += Math.cos(this.time * 1.3 + f.x) * dt * 0.8;
      }
      if (this.graceT <= 0 && f.cd <= 0 && f.z < 110 && f.z > 10) {
        this.bolts.push({
          x: f.x,
          y: f.y,
          z: f.z,
          vz: -48,
          team: "empire",
        });
        f.cd = (f.kind === "vader" ? 0.55 : 1.05) * this.tune.trenchFireRate;
      }
      if (this.graceT <= 0 && f.z < 3 && f.kind !== "turret" && dist(f.x, f.y, this.x, this.y) < 0.9) {
        this.shield -= 16 * this.tune.trenchDamage;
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
            this.sparks.push({ x: f.x, y: f.y, z: f.z, life: 0.42, color: "#ffe08a" });
            this.sparks.push({ x: f.x + 0.2, y: f.y + 0.15, z: f.z, life: 0.28, color: "#ff6b4a" });
            if (f.hp <= 0) {
              const gain = f.kind === "vader" ? 1500 : f.kind === "turret" ? 200 : 350;
              this.score += gain;
              this.message = `${f.kind === "turret" ? "TURRET" : f.kind === "vader" ? "VADER" : "TIE"} DESTROYED +${gain}`;
              this.sparks.push({ x: f.x, y: f.y, z: f.z, life: 0.55, color: "#fff4c4" });
              audio.explosion();
            } else {
              this.message = "HIT";
            }
          }
        }
        if (b.torpedo && this.locked && b.z > 18 && this.distance < (this.mode === "hoth" ? 4600 : 3600)) {
          this.won = true;
          this.score += 5000;
          this.message = this.mode === "hoth" ? "AT-AT TOPPLED" : "THERMAL EXHAUST PORT DESTROYED";
          audio.explosion();
        }
        if (this.mode === "hoth" && !b.torpedo && this.distance < 18000 && b.z > 16 && b.z < 40) {
          this.atatHp = Math.max(0, this.atatHp - 8);
          b.z = 999;
          this.message = this.atatHp <= this.atatMax * 0.55 ? "LEGS WEAKENED — LOCK TOW CABLE" : "AT-AT LEGS HIT";
        }
      } else if (b.z < 5 && b.z > 1 && dist(b.x, b.y, this.x, this.y) < 0.7) {
        this.shield -= 8 * this.tune.trenchDamage;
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

    const sector = this.sector();
    if (this.spawnT <= 0) {
      const turretCap = sector === 1 ? 5 : sector === 2 ? 9 : 7;
      const tieCap = sector === 1 ? 2 : sector === 2 ? 4 : 3;
      if (this.foes.filter((f) => f.kind === "turret").length < turretCap) this.spawnTurret();
      if (this.mode === "hoth") {
        if (this.graceT <= 0 && this.foes.filter((f) => f.kind === "snow").length < tieCap) this.spawnSnow();
      } else if (this.graceT <= 0 && this.foes.filter((f) => f.kind === "tie").length < tieCap) this.spawnTie(false);
      this.spawnT = sector === 2 ? 1.25 : 1.7;
    }
    if (this.mode !== "hoth" && !this.vaderSpawned && sector === 3) {
      this.spawnTie(true);
      this.spawnTie(false);
      this.spawnTie(false);
      this.vaderSpawned = true;
      this.message = "VADER'S WINGMEN INBOUND";
    }
    if (this.shield < 100) this.shield = Math.min(100, this.shield + this.tune.trenchRegen * dt);
    if (this.shield <= 0) {
      this.lost = true;
      this.message = this.mode === "hoth" ? "SNOWSPEEDER DOWN" : "X-WING DESTROYED";
      this.failReason =
        this.mode === "hoth"
          ? "Shields depleted. The snowspeeder was shot down before the tow-cable takedown."
          : "Shields depleted. Trench fire destroyed the X-Wing before the exhaust port.";
    }
    if (this.distance <= 0 && !this.won) {
      this.lost = true;
      this.message = this.mode === "hoth" ? "AT-AT STILL STANDING" : "MISSED THE EXHAUST PORT";
      this.failReason =
        this.mode === "hoth"
          ? "The AT-AT was not toppled. Weaken the legs, align the reticle, and fire the tow cable during the lock window."
          : "The exhaust port was missed. Align the reticle and fire a proton torpedo during the lock window.";
    }
  }

  hud(): TrenchHud {
    return {
      mode: this.mode,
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
      difficulty: this.tune.short,
      failReason: this.failReason,
      torpedoReady: this.locked && this.torpedoes > 0,
      reticleLabel: this.locked ? "LOCKED" : this.distance < (this.mode === "hoth" ? 4200 : 2200) ? "ALIGN RETICLE" : this.mode === "hoth" ? "ICE PLAINS" : "TRENCH",
      distanceMeter: this.mode === "hoth" ? `AT-AT ${Math.round(this.distance)}m` : `EXHAUST PORT ${Math.round(this.distance)}m`,
      sectorLabel: this.mode === "hoth" ? (this.sector() === 3 ? "SECTOR 3/3 — AT-AT" : `SECTOR ${this.sector()}/3`) : this.sector() === 3 ? "SECTOR 3/3 — VADER" : `SECTOR ${this.sector()}/3`,
      objectiveLine: this.locked
        ? this.mode === "hoth"
          ? "TOW CABLE LOCKED! TAP TORPEDO OR FIRE!"
          : "TARGET LOCKED! TAP TORPEDO OR FIRE!"
        : this.mode === "hoth"
          ? this.distance < 4200
            ? this.atatHp <= this.atatMax * 0.55
              ? "AT-AT LEGS WEAK — ALIGN AND FIRE TOW CABLE"
              : "BLAST THE AT-AT LEGS"
            : this.sector() === 3
              ? "SECTOR 3/3 — AT-AT AHEAD, WEAKEN THE LEGS"
              : this.sector() === 2
                ? "SECTOR 2/3 — TURRET AND SNOWTROOPER FIRE"
                : "SECTOR 1/3 — SNOWSPEEDER APPROACH"
          : this.distance < 3200
            ? "EXHAUST PORT AHEAD — ALIGN RETICLE"
            : this.sector() === 3
              ? "SECTOR 3/3 — VADER'S WINGMEN, THEN LOCK ON"
              : this.sector() === 2
                ? "SECTOR 2/3 — TURRET GAUNTLET"
                : "SECTOR 1/3 — OUTER TRENCH APPROACH",
    };
  }

  sector(): 1 | 2 | 3 {
    if (this.distance > 72000) return 1;
    if (this.distance > 36000) return 2;
    return 3;
  }

  snapshot(): unknown {
    return {
      x: this.x,
      y: this.y,
      vx: this.vx,
      vy: this.vy,
      shield: this.shield,
      torpedoes: this.torpedoes,
      score: this.score,
      time: this.time,
      distance: this.distance,
      speed: this.speed,
      heading: this.heading,
      locked: this.locked,
      won: this.won,
      lost: this.lost,
      message: this.message,
      failReason: this.failReason,
      graceT: this.graceT,
      bolts: this.bolts,
      foes: this.foes,
      sparks: this.sparks,
      wingmen: this.wingmen,
    };
  }

  applySnapshot(data: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    shield: number;
    torpedoes: number;
    score: number;
    time: number;
    distance: number;
    speed: number;
    heading: number;
    locked: boolean;
    won: boolean;
    lost: boolean;
    message: string;
    failReason?: string;
    graceT?: number;
    bolts: Bolt[];
    foes: Foe[];
    sparks: Spark[];
    wingmen: { x: number; y: number }[];
  }): void {
    this.x = data.x;
    this.y = data.y;
    this.vx = data.vx;
    this.vy = data.vy;
    this.shield = data.shield;
    this.torpedoes = data.torpedoes;
    this.score = data.score;
    this.time = data.time;
    this.distance = data.distance;
    this.speed = data.speed;
    this.heading = data.heading;
    this.locked = data.locked;
    this.won = data.won;
    this.lost = data.lost;
    this.message = data.message;
    if (typeof data.failReason === "string") this.failReason = data.failReason;
    if (typeof data.graceT === "number") this.graceT = data.graceT;
    this.bolts = data.bolts;
    this.foes = data.foes;
    this.sparks = data.sparks;
    this.wingmen = data.wingmen;
  }
}
