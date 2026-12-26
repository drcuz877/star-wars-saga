import type { CharacterId, Difficulty, SaveData } from "./data/types";
import { isCharacterId } from "./data/characters";
import { isDifficulty } from "./data/difficulty";

const KEY = "sw-saga-save-v1";

const DEFAULT_SAVE: SaveData = {
  episode4Complete: false,
  episode5Complete: false,
  episode6Complete: false,
  freePlayUnlocked: false,
  muted: false,
  lastSquad: ["obiwan", "luke", "han", "r2"],
  difficulty: "knight",
};

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_SAVE, lastSquad: [...DEFAULT_SAVE.lastSquad] };
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const squad = Array.isArray(parsed.lastSquad)
      ? parsed.lastSquad.filter((id): id is CharacterId => typeof id === "string" && isCharacterId(id))
      : [];
    return {
      episode4Complete: Boolean(parsed.episode4Complete),
      episode5Complete: Boolean(parsed.episode5Complete),
      episode6Complete: Boolean(parsed.episode6Complete),
      freePlayUnlocked: Boolean(parsed.freePlayUnlocked || parsed.episode4Complete || parsed.episode5Complete || parsed.episode6Complete),
      muted: Boolean(parsed.muted),
      lastSquad: squad.length >= 2 ? squad : [...DEFAULT_SAVE.lastSquad],
      difficulty: isDifficulty(parsed.difficulty) ? parsed.difficulty : DEFAULT_SAVE.difficulty,
    };
  } catch {
    return { ...DEFAULT_SAVE, lastSquad: [...DEFAULT_SAVE.lastSquad] };
  }
}

export function writeSave(data: SaveData): void {
  localStorage.setItem(KEY, JSON.stringify(data));
}

export function markEpisode4Complete(save: SaveData): SaveData {
  const next = { ...save, episode4Complete: true, freePlayUnlocked: true };
  writeSave(next);
  return next;
}

export function markEpisode5Complete(save: SaveData): SaveData {
  const next = { ...save, episode5Complete: true, freePlayUnlocked: true };
  writeSave(next);
  return next;
}

export function markEpisode6Complete(save: SaveData): SaveData {
  const next = { ...save, episode6Complete: true, freePlayUnlocked: true };
  writeSave(next);
  return next;
}

export function setDifficulty(save: SaveData, difficulty: Difficulty): SaveData {
  const next = { ...save, difficulty };
  writeSave(next);
  return next;
}
