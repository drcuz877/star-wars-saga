import type { CharacterDef, CharacterId } from "./types";

export const CHARACTERS: Record<CharacterId, CharacterDef> = {
  luke: {
    id: "luke",
    name: "Luke Skywalker",
    title: "Farmboy Jedi",
    episodeIds: ["ep4", "ep5"],
    color: "#d8c39a",
    accent: "#6ec8ff",
    maxHp: 120,
    speed: 148,
    radius: 13,
    weapon: "saber",
    saberColor: "#6ec8ff",
    abilities: [
      { key: "Q", id: "saber", name: "Saber Strike", short: "Cleave", cooldown: 0.45, icon: "⚔" },
      { key: "W", id: "push", name: "Force Push", short: "Push", cooldown: 5.5, icon: "〰" },
      { key: "E", id: "sense", name: "Force Sense", short: "Sense", cooldown: 10, icon: "◉" },
      { key: "R", id: "deflect", name: "Deflect", short: "Guard", cooldown: 7, icon: "◈" },
    ],
  },
  obiwan: {
    id: "obiwan",
    name: "Obi-Wan Kenobi",
    title: "Jedi Master",
    episodeIds: ["ep4"],
    color: "#c4b49a",
    accent: "#7ad0ff",
    maxHp: 140,
    speed: 138,
    radius: 13,
    weapon: "saber",
    saberColor: "#7ad0ff",
    abilities: [
      { key: "Q", id: "saber", name: "Saber Strike", short: "Cleave", cooldown: 0.42, icon: "⚔" },
      { key: "W", id: "push", name: "Force Push", short: "Push", cooldown: 5, icon: "〰" },
      { key: "E", id: "mind", name: "Jedi Mind Trick", short: "Trick", cooldown: 11, icon: "✧" },
      { key: "R", id: "deflect", name: "Saber Deflect", short: "Guard", cooldown: 6.5, icon: "◈" },
    ],
  },
  han: {
    id: "han",
    name: "Han Solo",
    title: "Corellian Smuggler",
    episodeIds: ["ep4", "ep5", "ep6"],
    color: "#3d4a63",
    accent: "#f0c14a",
    maxHp: 110,
    speed: 156,
    radius: 12,
    weapon: "blaster",
    abilities: [
      { key: "Q", id: "dl44", name: "DL-44 Blaster", short: "Blast", cooldown: 0.28, icon: "➤" },
      { key: "W", id: "fan", name: "Rapid Fan-Fire", short: "Fan", cooldown: 4.5, icon: "⁂" },
      { key: "E", id: "det", name: "Thermal Detonator", short: "Det", cooldown: 9, icon: "✹" },
      { key: "R", id: "roll", name: "Scoundrel Roll", short: "Roll", cooldown: 4, icon: "↻" },
    ],
  },
  chewie: {
    id: "chewie",
    name: "Chewbacca",
    title: "Wookiee Warrior",
    episodeIds: ["ep4", "ep5", "ep6"],
    color: "#8a5a32",
    accent: "#e8a15a",
    maxHp: 170,
    speed: 128,
    radius: 15,
    weapon: "bowcaster",
    abilities: [
      { key: "Q", id: "bow", name: "Heavy Bowcaster Bolt", short: "Bolt", cooldown: 0.5, icon: "➠" },
      { key: "W", id: "charge", name: "Charged Bowcaster Blast", short: "Charge", cooldown: 6, icon: "✪" },
      { key: "E", id: "roar", name: "Wookiee Roar", short: "Roar", cooldown: 10, icon: "♬" },
      { key: "R", id: "slam", name: "Ground Slam", short: "Slam", cooldown: 7.5, icon: "▼" },
    ],
  },
  leia: {
    id: "leia",
    name: "Leia Organa",
    title: "Rebel Princess",
    episodeIds: ["ep4", "ep5", "ep6"],
    color: "#f2f0ea",
    accent: "#f4d27a",
    maxHp: 105,
    speed: 150,
    radius: 12,
    weapon: "blaster",
    abilities: [
      { key: "Q", id: "precision", name: "Precision Blaster", short: "Shot", cooldown: 0.32, icon: "➤" },
      { key: "W", id: "stun", name: "Stun Blast", short: "Stun", cooldown: 5, icon: "⚡" },
      { key: "E", id: "rally", name: "Rebel Rally", short: "Rally", cooldown: 12, icon: "✚" },
      { key: "R", id: "dash", name: "Tactical Dash", short: "Dash", cooldown: 4.2, icon: "↠" },
    ],
  },
  r2: {
    id: "r2",
    name: "R2-D2",
    title: "Astromech",
    episodeIds: ["ep4", "ep5", "ep6"],
    color: "#dfe7f2",
    accent: "#3ec6ff",
    maxHp: 95,
    speed: 142,
    radius: 12,
    weapon: "droid",
    abilities: [
      { key: "Q", id: "slice", name: "Terminal Slice", short: "Slice", cooldown: 0.2, icon: "⌁" },
      { key: "W", id: "shock", name: "Electro-Shock Prod", short: "Shock", cooldown: 3.5, icon: "⚡" },
      { key: "E", id: "smoke", name: "Smoke Screen", short: "Smoke", cooldown: 9, icon: "☁" },
      { key: "R", id: "thruster", name: "Thruster Dash", short: "Boost", cooldown: 4, icon: "↠" },
    ],
  },
  c3po: {
    id: "c3po",
    name: "C-3PO",
    title: "Protocol Droid",
    episodeIds: ["ep4", "ep5", "ep6"],
    color: "#e0b84a",
    accent: "#ffe08a",
    maxHp: 90,
    speed: 118,
    radius: 12,
    weapon: "droid",
    abilities: [
      { key: "Q", id: "override", name: "Protocol Override", short: "Hack", cooldown: 0.25, icon: "⌘" },
      { key: "W", id: "chatter", name: "Distract Chatter", short: "Talk", cooldown: 8, icon: "💬" },
      { key: "E", id: "shield", name: "Shield Boost", short: "Shield", cooldown: 11, icon: "⬡" },
      { key: "R", id: "shuffle", name: "Emergency Shuffle", short: "Flee", cooldown: 5, icon: "↠" },
    ],
  },
  lando: {
    id: "lando",
    name: "Lando Calrissian",
    title: "Baron Administrator",
    episodeIds: ["ep5", "ep6"],
    color: "#3a4d78",
    accent: "#f0c14a",
    maxHp: 115,
    speed: 150,
    radius: 12,
    weapon: "blaster",
    abilities: [
      { key: "Q", id: "twin", name: "Twin Shot", short: "Twin", cooldown: 0.26, icon: "➤" },
      { key: "W", id: "flare", name: "Stun Flare", short: "Flare", cooldown: 5.2, icon: "✹" },
      { key: "E", id: "smoke", name: "Smoke Screen", short: "Smoke", cooldown: 9, icon: "☁" },
      { key: "R", id: "dash", name: "Cape Dash", short: "Dash", cooldown: 4.2, icon: "↠" },
    ],
  },
  lukebespin: {
    id: "lukebespin",
    name: "Luke Skywalker",
    title: "Bespin Jedi",
    episodeIds: ["ep5"],
    color: "#2c3344",
    accent: "#6ec8ff",
    maxHp: 130,
    speed: 150,
    radius: 13,
    weapon: "saber",
    saberColor: "#6ec8ff",
    abilities: [
      { key: "Q", id: "saber", name: "Saber Strike", short: "Cleave", cooldown: 0.42, icon: "⚔" },
      { key: "W", id: "push", name: "Force Push", short: "Push", cooldown: 5.2, icon: "〰" },
      { key: "E", id: "sense", name: "Force Sense", short: "Sense", cooldown: 10, icon: "◉" },
      { key: "R", id: "deflect", name: "Deflect", short: "Guard", cooldown: 7, icon: "◈" },
    ],
  },
  lukejedi: {
    id: "lukejedi",
    name: "Luke Skywalker",
    title: "Jedi Knight",
    episodeIds: ["ep6"],
    color: "#1c1c1c",
    accent: "#5dff7a",
    maxHp: 140,
    speed: 152,
    radius: 13,
    weapon: "saber",
    saberColor: "#5dff7a",
    abilities: [
      { key: "Q", id: "saber", name: "Saber Strike", short: "Cleave", cooldown: 0.4, icon: "⚔" },
      { key: "W", id: "push", name: "Force Push", short: "Push", cooldown: 5, icon: "〰" },
      { key: "E", id: "sense", name: "Force Sense", short: "Sense", cooldown: 10, icon: "◉" },
      { key: "R", id: "deflect", name: "Deflect", short: "Guard", cooldown: 6.5, icon: "◈" },
    ],
  },
  wicket: {
    id: "wicket",
    name: "Wicket",
    title: "Ewok Warrior",
    episodeIds: ["ep6"],
    color: "#8a5a32",
    accent: "#d7b07a",
    maxHp: 100,
    speed: 146,
    radius: 11,
    weapon: "spear",
    abilities: [
      { key: "Q", id: "spear", name: "Spear Thrust", short: "Spear", cooldown: 0.32, icon: "➶" },
      { key: "W", id: "sling", name: "Stun Sling", short: "Sling", cooldown: 4.8, icon: "◎" },
      { key: "E", id: "logtrap", name: "Log Trap", short: "Trap", cooldown: 8.5, icon: "▤" },
      { key: "R", id: "dash", name: "Forest Dash", short: "Dash", cooldown: 4, icon: "↠" },
    ],
  },
};

export const ROSTER: CharacterId[] = ["luke", "leia", "han", "chewie", "obiwan", "r2", "c3po", "lando", "lukebespin", "lukejedi", "wicket"];

export const EP6_SQUADS: Record<1 | 2 | 3, CharacterId[]> = {
  1: ["lukejedi", "leia", "han", "chewie", "lando", "r2", "c3po"],
  2: ["wicket", "han", "leia", "chewie", "r2", "c3po"],
  3: ["lukejedi", "lando", "chewie", "han", "leia", "r2"],
};

export const EP5_SQUADS: Record<1 | 2 | 3, CharacterId[]> = {
  1: ["luke", "han", "leia", "chewie", "r2", "c3po"],
  2: ["lando", "leia", "chewie", "r2", "c3po"],
  3: ["lukebespin", "lando", "leia", "chewie", "r2"],
};

export function charactersForEpisode(episodeId: string): CharacterDef[] {
  return ROSTER.map((id) => CHARACTERS[id]).filter((c) => c.episodeIds.includes(episodeId));
}

export function isCharacterId(value: string): value is CharacterId {
  return value in CHARACTERS;
}

export function heroLabel(id: CharacterId): string {
  if (id === "lukejedi") return "Luke (Jedi)";
  if (id === "lukebespin") return "Luke (Bespin)";
  if (id === "r2") return "R2-D2";
  if (id === "c3po") return "C-3PO";
  return CHARACTERS[id].name.split(" ")[0] ?? id;
}
