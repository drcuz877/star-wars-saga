import { audio } from "../audio";
import { tuneFor, type DifficultyTune } from "../data/difficulty";
import type { Difficulty } from "../data/types";
import type { InputState } from "../input";
import { clamp, dist, rand } from "./math";

export interface TrenchHud {
  mode: "trench" | "hoth" | "falcon";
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
  id: number;
  x: number;
  y: number;
  z: number;
  vz: number;
  team: "rebel" | "empire";
  torpedo?: boolean;
  tx?: number;
  ty?: number;
  tz?: number;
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
  tx?: number;
  ty?: number;
  tz?: number;
}

interface Spark {
  id: number;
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
  private nextBoltId = 1;
  private nextFoeId = 1;
  private nextSparkId = 1;
  wingmen: { x: number; y: number }[] = [];
  difficulty: Difficulty;
  tune: DifficultyTune;
  mode: "trench" | "hoth" | "falcon" = "trench";
  atatHp = 0;
  atatMax = 0;
  hothPhase: 1 | 2 | 3 = 1;
  wraps = 0;
  orbitAngle = 0;
  orbitLift = 0;
  orbitSlip = 0;
  cutsceneT = 0;
  cableT = 0;
  phaseT = 0;
  speederZ = 2.2;

  constructor(wingmanCount = 0, difficulty: Difficulty = "knight", mode: "trench" | "hoth" | "falcon" = "trench") {
    this.difficulty = difficulty;
    this.tune = tuneFor(difficulty);
    this.mode = mode;
    if (mode === "hoth") {
      this.distance = 16000;
      this.atatMax = Math.round(160 * this.tune.trenchHp);
      this.atatHp = this.atatMax;
      this.torpedoes = 6;
    }
    for (let i = 0; i < 6; i++) this.spawnTurret(true);
    for (let i = 0; i < wingmanCount; i++) this.wingmen.push({ x: (i - 0.5) * 1.4, y: 0.4 });
  }

  private spawnTurret(opening = false): void {
    const side = Math.random() < 0.5 ? -1 : 1;
    const hp = Math.round(18 * this.tune.trenchHp);
    this.foes.push({
      id: `turret-${this.nextFoeId++}`,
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
      id: `snow-${this.nextFoeId++}`,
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
      id: `${vader ? "vader" : "tie"}-${this.nextFoeId++}`,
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

  debugArmCoreShot(): void {
    this.distance = 1800;
    this.x = 0;
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    this.locked = true;
    this.launchTorpedo();
    const idle = {
      moveX: 0,
      moveY: 0,
      aimX: 0,
      aimY: 0,
      firing: false,
      torpedo: false,
      swap: null,
      ability: null,
      usingTouch: false,
      mute: false,
      tabSwap: false,
    };
    for (let i = 0; i < 24 && !this.won && !this.lost; i++) this.update(0.05, idle);
  }

  private launchTorpedo(): void {
    if (this.torpedoes <= 0) {
      this.message = this.mode === "hoth" ? "NO TOW CABLE LEFT" : "NO TORPEDOES LEFT";
      return;
    }
    if (!this.locked) {
      this.message = this.mode === "hoth" ? "TOW CABLE NOT LOCKED" : this.mode === "falcon" ? "REACTOR CORE NOT LOCKED" : "TARGETING COMPUTER NOT LOCKED";
      return;
    }
    this.torpedoes -= 1;
    this.bolts.push({ id: this.nextBoltId++, x: this.x, y: this.y, z: 4, vz: 70, team: "rebel", torpedo: true });
    this.torpCd = 0.6;
    audio.torpedo();
  }

  update(dt: number, input: InputState): void {
    if (this.won || this.lost) return;
    if (this.mode === "hoth") {
      this.updateHoth(dt, input);
      return;
    }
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
    this.locked = this.distance < 3200 && Math.abs(this.x) < 0.85 && Math.abs(this.y) < 0.7;

    if (input.firing && this.locked && this.torpCd <= 0) {
      this.launchTorpedo();
    } else if (input.firing && this.fireCd <= 0) {
      this.bolts.push({ id: this.nextBoltId++, x: this.x - 0.42, y: this.y + 0.12, z: 3.4, vz: 96, team: "rebel" });
      this.bolts.push({ id: this.nextBoltId++, x: this.x + 0.42, y: this.y + 0.12, z: 3.4, vz: 96, team: "rebel" });
      this.bolts.push({ id: this.nextBoltId++, x: this.x - 0.28, y: this.y - 0.08, z: 3.2, vz: 96, team: "rebel" });
      this.bolts.push({ id: this.nextBoltId++, x: this.x + 0.28, y: this.y - 0.08, z: 3.2, vz: 96, team: "rebel" });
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
          id: this.nextBoltId++,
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
            this.sparks.push({ id: this.nextSparkId++, x: f.x, y: f.y, z: f.z, life: 0.42, color: "#ffe08a" });
            this.sparks.push({ id: this.nextSparkId++, x: f.x + 0.2, y: f.y + 0.15, z: f.z, life: 0.28, color: "#ff6b4a" });
            if (f.hp <= 0) {
              const gain = f.kind === "vader" ? 1500 : f.kind === "turret" ? 200 : 350;
              this.score += gain;
              this.message = `${f.kind === "turret" ? "TURRET" : f.kind === "vader" ? "VADER" : "TIE"} DESTROYED +${gain}`;
              this.sparks.push({ id: this.nextSparkId++, x: f.x, y: f.y, z: f.z, life: 0.55, color: "#fff4c4" });
              audio.explosion();
            } else {
              this.message = "HIT";
            }
          }
        }
        if (b.torpedo && this.locked && b.z > 18 && this.distance < 3600) {
          this.won = true;
          this.score += 5000;
          this.message = this.mode === "falcon" ? "REACTOR CORE DESTROYED — FALCON ESCAPES THE TUNNEL" : "THERMAL EXHAUST PORT DESTROYED";
          audio.explosion();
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
      if (this.graceT <= 0 && this.foes.filter((f) => f.kind === "tie").length < tieCap) this.spawnTie(false);
      this.spawnT = sector === 2 ? 1.25 : 1.7;
    }
    if (!this.vaderSpawned && sector === 3) {
      this.spawnTie(true);
      this.spawnTie(false);
      this.spawnTie(false);
      this.vaderSpawned = true;
      this.message = "VADER'S WINGMEN INBOUND";
    }
    if (this.shield < 100) this.shield = Math.min(100, this.shield + this.tune.trenchRegen * dt);
    if (this.shield <= 0) {
      this.lost = true;
      this.message = this.mode === "falcon" ? "FALCON DESTROYED" : "X-WING DESTROYED";
      this.failReason = this.mode === "falcon" ? "Shields depleted. The Falcon was destroyed before the reactor core." : "Shields depleted. Trench fire destroyed the X-Wing before the exhaust port.";
    }
    if (this.distance <= 0 && !this.won) {
      this.lost = true;
      this.message = this.mode === "falcon" ? "MISSED THE REACTOR CORE" : "MISSED THE EXHAUST PORT";
      this.failReason = this.mode === "falcon" ? "The reactor core was missed. Align the reticle and fire concussion missiles during the lock window." : "The exhaust port was missed. Align the reticle and fire a proton torpedo during the lock window.";
    }
  }

  private updateHoth(dt: number, input: InputState): void {
    this.time += dt;
    this.fireCd = Math.max(0, this.fireCd - dt);
    this.torpCd = Math.max(0, this.torpCd - dt);
    this.graceT = Math.max(0, this.graceT - dt);
    this.cableT = Math.max(0, this.cableT - dt);
    this.phaseT += dt;
    this.message = "";

    if (this.hothPhase === 1) {
      this.vx += input.moveX * 18 * dt;
      this.vy += -input.moveY * 14 * dt;
      this.vx *= 0.9;
      this.vy *= 0.9;
      this.x = clamp(this.x + this.vx * dt * 8, -2.6, 2.6);
      this.y = clamp(this.y + this.vy * dt * 8, -1.6, 1.5);
      this.heading = this.x * 12;
      this.speederZ = 2.2;
      this.distance = Math.max(0, this.distance - this.speed * dt * 18);
      this.locked = false;
      if (input.firing && this.fireCd <= 0) {
        this.bolts.push({ id: this.nextBoltId++, x: this.x - 0.28, y: this.y, z: 3.2, vz: 96, team: "rebel" });
        this.bolts.push({ id: this.nextBoltId++, x: this.x + 0.28, y: this.y, z: 3.2, vz: 96, team: "rebel" });
        this.fireCd = 0.12;
        audio.blaster();
      }
      for (const b of this.bolts) b.z += b.vz * dt;
      const legZ = Math.max(18, this.distance / 700);
      for (const b of this.bolts) {
        if (b.team !== "rebel" || b.z < legZ - 4 || b.z > legZ + 6) continue;
        if (Math.abs(b.x) < 2.4 && b.y < 1.2) {
          this.atatHp = Math.max(0, this.atatHp - 10);
          b.z = 999;
          this.message = "AT-AT LEG HIT";
          this.sparks.push({ id: this.nextSparkId++, x: b.x, y: 0.2, z: legZ, life: 0.35, color: "#ffe08a" });
        }
      }
      this.bolts = this.bolts.filter((b) => b.z > -2 && b.z < 180);
      if (this.spawnT <= 0) {
        if (this.foes.filter((f) => f.kind === "turret").length < 4) this.spawnTurret();
        if (this.graceT <= 0 && this.foes.filter((f) => f.kind === "snow").length < 2) this.spawnSnow();
        this.spawnT = 1.4;
      }
      this.spawnT -= dt;
      this.advanceHothShots(dt);
      const weakened = this.atatHp <= this.atatMax * 0.45 || this.phaseT >= 12;
      if (weakened && this.phaseT >= 8) {
        this.hothPhase = 2;
        this.phaseT = 0;
        this.orbitAngle = 0.2;
        this.message = "LEGS WEAKENED — ENTERING TOW-CABLE ORBIT!";
        this.foes = [];
        audio.alarm();
      }
      return;
    }

    if (this.hothPhase === 2) {
      this.orbitAngle += dt * 0.92;
      this.orbitSlip = clamp(this.orbitSlip + input.moveX * dt * 1.6, -0.9, 0.9);
      this.orbitLift = clamp(this.orbitLift + input.moveY * dt * 2.1, -1.3, 1.5);
      this.orbitSlip *= 0.985;
      const radius = 8.4;
      this.x = Math.sin(this.orbitAngle) * radius + this.orbitSlip;
      this.speederZ = Math.cos(this.orbitAngle) * radius;
      this.y = 0.7 + this.orbitLift;
      this.heading = this.orbitAngle * 40;
      this.distance = 0;
      const wrapAngle = this.orbitAngle;
      const aligned = Math.abs(Math.sin(wrapAngle)) < 0.28 && Math.abs(this.orbitLift) < 0.42 && Math.abs(this.orbitSlip) < 0.34;
      this.locked = aligned;
      if ((input.torpedo || input.firing) && this.torpCd <= 0) {
        if (!this.locked) this.message = "ALIGN THE LEG-WRAP RING";
        else {
          this.wraps = Math.min(6, this.wraps + 1);
          this.torpedoes = Math.max(0, 6 - this.wraps);
          this.cableT = 0.55;
          this.torpCd = 0.7;
          this.message = `CABLE WRAP ${this.wraps} / 6`;
          audio.torpedo();
          if (this.wraps >= 6) {
            this.hothPhase = 3;
            this.cutsceneT = 0;
            this.locked = false;
            this.message = "AT-AT LEGS BOUND";
          }
        }
      }
      this.advanceHothShots(dt);
      return;
    }

    this.cutsceneT += dt;
    this.orbitAngle += dt * 0.35;
    this.x = Math.sin(this.orbitAngle) * 11;
    this.speederZ = Math.cos(this.orbitAngle) * 11;
    this.y = 2.4;
    if (this.cutsceneT >= 4) {
      this.won = true;
      this.score += 5000;
      this.message = "AT-AT TOPPLED — ECHO BASE EVACUATION COMPLETE!";
      audio.explosion();
    }
  }

  private advanceHothShots(dt: number): void {
    for (const f of this.foes) {
      f.z -= this.speed * dt;
      f.cd -= dt;
      if (this.graceT <= 0 && f.cd <= 0 && f.z < 90 && f.z > 8) {
        this.bolts.push({ id: this.nextBoltId++, x: f.x, y: f.y, z: f.z, vz: -48, team: "empire" });
        f.cd = 1.1 * this.tune.trenchFireRate;
      }
    }
    for (const b of this.bolts) {
      if (b.team === "empire" && b.z < 5 && b.z > 1 && dist(b.x, b.y, this.x, this.y) < 0.7) {
        this.shield -= 8 * this.tune.trenchDamage;
        b.z = -10;
      }
    }
    this.bolts = this.bolts.filter((b) => b.z > -2 && b.z < 180);
    this.foes = this.foes.filter((f) => f.hp > 0 && f.z > 2);
    if (this.shield < 100) this.shield = Math.min(100, this.shield + this.tune.trenchRegen * dt);
    if (this.shield <= 0) {
      this.lost = true;
      this.message = "SNOWSPEEDER DOWN";
      this.failReason = "Shields depleted. The snowspeeder was shot down before the tow-cable takedown.";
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
      torpedoReady: this.mode === "hoth" ? this.hothPhase === 2 && this.locked && this.wraps < 6 : this.locked && this.torpedoes > 0,
      reticleLabel: this.mode === "hoth" ? (this.locked ? "WRAP LOCK" : this.hothPhase === 2 ? "ALIGN LEGS" : "LEGS") : this.locked ? "LOCKED" : this.distance < 2200 ? "ALIGN RETICLE" : this.mode === "falcon" ? "CORE" : "TRENCH",
      distanceMeter:
        this.mode === "hoth"
          ? this.hothPhase === 1
            ? `AT-AT ${Math.round(this.distance)}m`
            : `CABLES WRAPPED: ${this.wraps} / 6 · ${6 - this.wraps} LEFT`
          : this.mode === "falcon"
            ? `REACTOR CORE ${Math.round(this.distance)}m`
            : `EXHAUST PORT ${Math.round(this.distance)}m`,
      sectorLabel:
        this.mode === "hoth"
          ? this.hothPhase === 3
            ? "AT-AT TOPPLE"
            : this.hothPhase === 2
              ? `CABLES WRAPPED: ${this.wraps} / 6 · ${6 - this.wraps} LEFT`
              : "PHASE 1 — AT-AT LEGS"
          : this.mode === "falcon"
            ? this.sector() === 3
              ? "TUNNEL 3/3 — REACTOR CORE"
              : `TUNNEL ${this.sector()}/3`
            : this.sector() === 3
              ? "SECTOR 3/3 — VADER"
              : `SECTOR ${this.sector()}/3`,
      objectiveLine:
        this.mode === "hoth"
          ? this.hothPhase === 3
            ? "AT-AT TOPPLED — ECHO BASE EVACUATION COMPLETE!"
            : this.hothPhase === 2
              ? this.locked
                ? `FIRE TOW CABLE · CABLES WRAPPED: ${this.wraps} / 6 · ${6 - this.wraps} LEFT`
                : `CABLES WRAPPED: ${this.wraps} / 6 · ${6 - this.wraps} LEFT — LINE UP THE LEG RING`
              : "SHOOT THE GLOWING AT-AT LEGS TO EXPOSE TOW POINT"
          : this.locked
            ? this.mode === "falcon"
              ? "CORE LOCKED! TAP MISSILE OR FIRE!"
              : "TARGET LOCKED! TAP TORPEDO OR FIRE!"
            : this.distance < 3200
            ? this.mode === "falcon"
              ? "REACTOR CORE AHEAD — ALIGN RETICLE"
              : "EXHAUST PORT AHEAD — ALIGN RETICLE"
            : this.mode === "falcon"
              ? "BLAST TIE INTERCEPTORS AND POWER CONDUITS"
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
    const r = (n: number) => Math.round(n * 100) / 100;
    return {
      x: r(this.x),
      y: r(this.y),
      vx: r(this.vx),
      vy: r(this.vy),
      shield: Math.round(this.shield),
      torpedoes: this.torpedoes,
      score: this.score,
      time: r(this.time),
      distance: Math.round(this.distance),
      speed: this.speed,
      heading: r(this.heading),
      locked: this.locked,
      won: this.won,
      lost: this.lost,
      message: this.message,
      failReason: this.failReason,
      graceT: r(this.graceT),
      mode: this.mode,
      bolts: this.bolts.map((b) => ({ id: b.id, x: r(b.x), y: r(b.y), z: r(b.z), vz: b.vz, team: b.team, torpedo: b.torpedo ? 1 : 0 })),
      foes: this.foes.map((f) => ({ id: f.id, x: r(f.x), y: r(f.y), z: r(f.z), hp: Math.round(f.hp), maxHp: f.maxHp, kind: f.kind })),
      sparks: this.sparks.map((s) => ({ id: s.id, x: r(s.x), y: r(s.y), z: r(s.z), life: r(s.life), color: s.color })),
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
    const prevBolts = new Map(this.bolts.map((b) => [b.id, b]));
    const prevFoes = new Map(this.foes.map((f) => [f.id, f]));
    this.bolts = data.bolts.map((b) => {
      const prev = prevBolts.get(b.id);
      return { ...b, torpedo: Boolean(b.torpedo), x: prev?.x ?? b.x, y: prev?.y ?? b.y, z: prev?.z ?? b.z, tx: b.x, ty: b.y, tz: b.z };
    });
    this.foes = data.foes.map((f) => {
      const prev = prevFoes.get(f.id);
      return { ...f, cd: prev?.cd ?? 0, x: prev?.x ?? f.x, y: prev?.y ?? f.y, z: prev?.z ?? f.z, tx: f.x, ty: f.y, tz: f.z };
    });
    this.sparks = data.sparks;
    this.wingmen = data.wingmen;
  }

  interpolateGuest(dt: number): void {
    const k = Math.min(1, dt * 14);
    for (const bolt of this.bolts) {
      if (bolt.tx === undefined || bolt.ty === undefined || bolt.tz === undefined) continue;
      bolt.x += (bolt.tx - bolt.x) * k;
      bolt.y += (bolt.ty - bolt.y) * k;
      bolt.z += (bolt.tz - bolt.z) * k;
    }
    for (const foe of this.foes) {
      if (foe.tx === undefined || foe.ty === undefined || foe.tz === undefined) continue;
      foe.x += (foe.tx - foe.x) * k;
      foe.y += (foe.ty - foe.y) * k;
      foe.z += (foe.tz - foe.z) * k;
    }
  }
}
