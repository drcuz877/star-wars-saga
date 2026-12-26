import type { Difficulty } from "./types";

export interface DifficultyTune {
  id: Difficulty;
  label: string;
  short: string;
  enemyDamage: number;
  enemyHp: number;
  fireRate: number;
  vaderDamage: number;
  vaderSpeed: number;
  vaderMeleeCd: number;
  heroRegen: number;
  trenchDamage: number;
  trenchHp: number;
  trenchFireRate: number;
  trenchRegen: number;
}

export const DIFFICULTIES: Difficulty[] = ["padawan", "knight", "master"];

export const DIFFICULTY_TUNING: Record<Difficulty, DifficultyTune> = {
  padawan: {
    id: "padawan",
    label: "Padawan",
    short: "PADAWAN",
    enemyDamage: 0.65,
    enemyHp: 0.78,
    fireRate: 1.32,
    vaderDamage: 0.65,
    vaderSpeed: 0.88,
    vaderMeleeCd: 1.12,
    heroRegen: 22,
    trenchDamage: 0.62,
    trenchHp: 0.82,
    trenchFireRate: 1.28,
    trenchRegen: 3.4,
  },
  knight: {
    id: "knight",
    label: "Jedi Knight",
    short: "KNIGHT",
    enemyDamage: 1,
    enemyHp: 1,
    fireRate: 1,
    vaderDamage: 0.9,
    vaderSpeed: 1,
    vaderMeleeCd: 1,
    heroRegen: 10,
    trenchDamage: 1,
    trenchHp: 1,
    trenchFireRate: 1,
    trenchRegen: 1.1,
  },
  master: {
    id: "master",
    label: "Jedi Master",
    short: "MASTER",
    enemyDamage: 1.35,
    enemyHp: 1.32,
    fireRate: 0.76,
    vaderDamage: 1.35,
    vaderSpeed: 1.18,
    vaderMeleeCd: 0.78,
    heroRegen: 4,
    trenchDamage: 1.35,
    trenchHp: 1.22,
    trenchFireRate: 0.74,
    trenchRegen: 0.35,
  },
};

export function isDifficulty(value: unknown): value is Difficulty {
  return value === "padawan" || value === "knight" || value === "master";
}

export function tuneFor(difficulty: Difficulty): DifficultyTune {
  return DIFFICULTY_TUNING[difficulty];
}
