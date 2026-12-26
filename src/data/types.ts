export type AbilityKey = "Q" | "W" | "E" | "R";

export type CharacterId =
  | "luke"
  | "leia"
  | "han"
  | "chewie"
  | "obiwan"
  | "r2"
  | "c3po"
  | "lando"
  | "lukebespin"
  | "lukejedi"
  | "wicket";

export type EnemyKind = "trooper" | "officer" | "heavy" | "vader" | "boba" | "snow" | "probe" | "gamorrean" | "scout" | "palpatine" | "atst" | "tie" | "turret" | "atat";

export type Difficulty = "padawan" | "knight" | "master";

export interface AbilityDef {
  key: AbilityKey;
  id: string;
  name: string;
  short: string;
  cooldown: number;
  icon: string;
}

export interface CharacterDef {
  id: CharacterId;
  name: string;
  title: string;
  episodeIds: string[];
  color: string;
  accent: string;
  maxHp: number;
  speed: number;
  radius: number;
  weapon: "saber" | "blaster" | "bowcaster" | "droid" | "spear";
  saberColor?: string;
  abilities: [AbilityDef, AbilityDef, AbilityDef, AbilityDef];
}

export interface ActDef {
  id: string;
  index: 1 | 2 | 3;
  title: string;
  banner: string;
  objective: string;
  kind: "ground" | "trench";
}

export interface EpisodeDef {
  id: string;
  number: number;
  roman: string;
  title: string;
  year: string;
  era: string;
  status: "playable" | "coming-soon";
  blurb: string;
  acts: ActDef[];
  defaultSquad: CharacterId[];
}

export interface SaveData {
  episode4Complete: boolean;
  episode5Complete: boolean;
  episode6Complete: boolean;
  freePlayUnlocked: boolean;
  muted: boolean;
  lastSquad: CharacterId[];
  difficulty: Difficulty;
}
