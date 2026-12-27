import { CHARACTERS, ROSTER, heroLabel } from "./data/characters";
import { DIFFICULTIES, DIFFICULTY_TUNING } from "./data/difficulty";
import { EPISODES } from "./data/episodes";
import type { CharacterId, Difficulty, SaveData } from "./data/types";
import type { GroundHud } from "./game/ground";
import type { TrenchHud } from "./game/trench";
import type { RoomSnapshot } from "./net";
import { portraitMarkup } from "./portraits";

export type Screen =
  | "title"
  | "hub"
  | "brief"
  | "freeplay"
  | "mp"
  | "lobby"
  | "ground"
  | "trench"
  | "result";

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function portraitFace(id: CharacterId): string {
  return portraitMarkup(id);
}

function renderDifficultyPicker(current: Difficulty): string {
  const pills = DIFFICULTIES.map((id) => {
    const on = current === id;
    return `<button class="diff-pill ${on ? "on" : ""}" data-action="difficulty" data-difficulty="${id}">${DIFFICULTY_TUNING[id].label}</button>`;
  }).join("");
  return `<div class="difficulty-row" role="group" aria-label="Difficulty">
      <span class="diff-label">DIFFICULTY</span>
      ${pills}
    </div>`;
}

export function renderTitle(muted: boolean): string {
  return `
    <section class="screen">
      <button class="mute-btn" data-action="mute">${muted ? "SOUND OFF" : "SOUND ON"}</button>
      <div class="brand">
        <p>A FAN-MADE ARCADE SAGA</p>
        <h1>STAR WARS<br/>SAGA</h1>
        <p>EPISODES I – IX</p>
      </div>
      <p class="help">Play Episodes IV, V, and VI. Solo works offline. Host a 3-player room for co-op.</p>
      <div class="menu-row">
        <button class="primary" data-action="hub">SAGA SELECT</button>
        <button data-action="mp">MULTIPLAYER CO-OP</button>
      </div>
      <p class="disclaimer">Unofficial fan project. Not affiliated with Lucasfilm or Disney.</p>
    </section>`;
}

export function renderHub(save: SaveData): string {
  const cards = EPISODES.map((ep) => {
    const playable = ep.status === "playable";
    return `<article class="card ${playable ? "playable" : "soon"}" ${playable ? `data-action="episode" data-id="${ep.id}"` : ""}>
      <div class="roman">EPISODE ${ep.roman}</div>
      <h3>${ep.title}</h3>
      <div class="meta">${ep.era} · ${ep.year}</div>
      <p class="meta">${ep.blurb}</p>
      <span class="badge ${playable ? "live" : "soon"}">${playable ? "PLAYABLE" : "COMING SOON"}</span>
    </article>`;
  }).join("");
  return `
    <section class="screen">
      <button class="mute-btn" data-action="mute">${save.muted ? "SOUND OFF" : "SOUND ON"}</button>
      <div class="brand"><p>SAGA SELECT</p><h1>CHOOSE AN EPISODE</h1></div>
      <div class="hub-actions">
        <button class="ghost" data-action="title">BACK</button>
        <button data-action="freeplay" ${save.freePlayUnlocked ? "" : "disabled"}>FREE PLAY REMIX</button>
      </div>
      ${renderDifficultyPicker(save.difficulty)}
      <div class="episode-grid">${cards}</div>
    </section>`;
}

export function renderBrief(squad: CharacterId[], difficulty: Difficulty, episodeId = "ep4"): string {
  const ep = EPISODES.find((item) => item.id === episodeId) ?? EPISODES.find((item) => item.id === "ep4")!;
  const roster = ROSTER.filter((id) => CHARACTERS[id].episodeIds.includes(ep.id));
  const picks = roster.map((id) => {
    const on = squad.includes(id);
    return `<button class="pick ${on ? "on" : ""}" data-action="toggle-squad" data-id="${id}">
      ${portraitFace(id)}<div>${heroLabel(id)}</div>
    </button>`;
  }).join("");
  return `
    <section class="screen">
      <div class="brand"><p>EPISODE ${ep.roman}</p><h1>${ep.title.toUpperCase()}</h1></div>
      <p class="help">${ep.id === "ep6" ? "Episode VI uses each act's squad. Two heroes fight at once. Swap anytime with portraits, 1–7, or Tab. Acts: Tatooine, Endor, Death Star II." : ep.id === "ep5" ? "Episode V uses each act's squad. Two heroes fight at once. Swap anytime with portraits, 1–7, or Tab. Acts: Hoth, Cloud City, Carbon Chamber." : "Pick a squad of four. Move with WASD / Arrows / Numpad. Two heroes fight at once. Swap anytime with portraits, 1–7, or Tab. Acts: Hangar Bay 327, Detention Block AA-23, Trench Run."}</p>
      ${renderDifficultyPicker(difficulty)}
      <div class="squad-pick">${picks}</div>
      <div class="menu-row">
        <button class="ghost" data-action="hub">BACK</button>
        <button class="primary" data-action="start-campaign" ${squad.length >= 2 ? "" : "disabled"}>BEGIN MISSION</button>
      </div>
    </section>`;
}

export function renderFreePlay(save: SaveData, act: number, hero: CharacterId, episodeId = "ep4"): string {
  const roster = ROSTER.filter((id) => CHARACTERS[id].episodeIds.includes(episodeId));
  const picks = roster.map((id) => `<button class="pick ${hero === id ? "on" : ""}" data-action="free-hero" data-id="${id}">
      ${portraitFace(id)}<div>${heroLabel(id)}</div>
    </button>`).join("");
  return `
    <section class="screen">
      <div class="brand"><p>FREE PLAY REMIX</p><h1>ANY ACT, ANY HERO</h1></div>
      <p class="help">${save.freePlayUnlocked ? "Replay a single act with your chosen lead. Move with WASD / Arrows / Numpad." : "Complete an episode to unlock Free Play."}</p>
      ${renderDifficultyPicker(save.difficulty)}
      <div class="menu-row">
        <button data-action="free-episode" data-id="ep4" ${save.episode4Complete ? "" : "disabled"}>EPISODE IV</button>
        <button data-action="free-episode" data-id="ep5" ${save.episode5Complete ? "" : "disabled"}>EPISODE V</button>
        <button data-action="free-episode" data-id="ep6" ${save.episode6Complete ? "" : "disabled"}>EPISODE VI</button>
      </div>
      <div class="menu-row">
        <button data-action="free-act" data-act="1">${episodeId === "ep6" ? "ACT 1 TATOOINE" : episodeId === "ep5" ? "ACT 1 HOTH" : "ACT 1 HANGAR"}</button>
        <button data-action="free-act" data-act="2">${episodeId === "ep6" ? "ACT 2 ENDOR" : episodeId === "ep5" ? "ACT 2 CLOUD CITY" : "ACT 2 DETENTION"}</button>
        <button data-action="free-act" data-act="3">${episodeId === "ep6" ? "ACT 3 THRONE" : episodeId === "ep5" ? "ACT 3 DUEL" : "ACT 3 TRENCH"}</button>
      </div>
      <div class="squad-pick">${picks}</div>
      <div class="menu-row">
        <button class="ghost" data-action="hub">BACK</button>
        <button class="primary" data-action="start-free" ${save.freePlayUnlocked ? "" : "disabled"}>LAUNCH ACT ${act}</button>
      </div>
    </section>`;
}

export function renderMp(error: string): string {
  return `
    <section class="screen">
      <div class="brand"><p>CO-OP</p><h1>3-PLAYER ROOM</h1></div>
      <p class="help">Host a room and share the code. Up to two friends can join, pick a hero, and play together.</p>
      <p class="build-badge">v3.4</p>
      <div class="menu-row">
        <button class="primary" data-action="host">HOST ROOM</button>
      </div>
      <div class="menu-row">
        <input class="code" maxlength="8" data-code placeholder="CODE" />
        <button data-action="join">JOIN</button>
      </div>
      <p class="help">${escapeHtml(error)}</p>
      <div class="menu-row"><button class="ghost" data-action="title">BACK</button></div>
    </section>`;
}

export function renderLobby(room: RoomSnapshot | null, you: string, isHost: boolean, status = "", episodeId = "ep4"): string {
  const players = (room?.players ?? [])
    .map((p) => {
      const mine = p.you === true || (typeof p.id === "string" && p.id === you);
      return `<div class="player-row"><span>${escapeHtml(p.name)}${p.host ? " · HOST" : ""}${mine ? " · YOU" : ""}</span><span>${escapeHtml(String(p.characterId ?? "").toUpperCase())}</span></div>`;
    })
    .join("");
  const picks = ROSTER.filter((id) => CHARACTERS[id].episodeIds.includes(room?.episodeId || episodeId))
    .map((id) => `<button class="pick" data-action="mp-hero" data-id="${id}">${portraitFace(id)}<div>${heroLabel(id)}</div></button>`)
    .join("");
  const code = room?.code && /^[A-Z0-9]{4}$/.test(room.code) ? room.code : "----";
  return `
    <section class="screen">
      <div class="brand"><p>LOBBY</p><h1>ROOM CODE</h1></div>
      <div class="lobby-code">${code}</div>
      <p class="help">${escapeHtml(status || (room ? ((room.players.length > 1) ? "Partner joined" : "Waiting for partner") : "Waiting for the room…"))}</p>
      <div class="player-list">${players || "<p class='help'>Waiting for partner…</p>"}</div>
      <div class="squad-pick">${picks}</div>
      <div class="lobby-actions">
        <button class="ghost" data-action="leave">LEAVE</button>
        ${isHost ? `<button class="primary" data-action="mp-start">START MISSION</button>` : `<span class="help">Waiting for host…</span>`}
      </div>
    </section>`;
}

export function renderGroundHud(hud: GroundHud, muted: boolean): string {
  const portraits = hud.portraits
    .map(
      (p, i) => `<button class="portrait ${p.active ? "active" : ""} ${p.partner ? "partner" : ""} ${p.bench ? "bench" : ""}" data-swap="${i}" data-action="swap" data-i="${i}">
        ${portraitFace(p.id)}
        <div class="hpbar">${Array.from({ length: 6 }, (_, n) => `<span class="${p.hp / p.maxHp > n / 6 ? "on" : ""}"></span>`).join("")}</div>
      </button>`,
    )
    .join("");
  const abilities = hud.abilities
    .map((a, i) => {
      const pct = a.max <= 0 ? 0 : (a.cd / a.max) * 100;
      return `<button class="ability" data-ability="${i}" data-action="ability" data-i="${i}">
        <span class="k">${a.key}</span>
        <div class="ic">${a.icon}</div>
        <div class="lb">${a.short}</div>
        <div class="cd" style="--p:${pct}%"></div>
      </button>`;
    })
    .join("");
  return `
    <div class="hud">
      <button class="mute-btn" data-action="mute">${muted ? "MUTED" : "SOUND"}</button>
      <button class="view-btn" data-action="reset-view">View</button>
      <button class="menu-btn" data-action="game-menu">MENU</button>
      <div class="enemy-hp-layer" data-hp-layer></div>
      <div class="hud-top">
        <div class="portraits">${portraits}</div>
        <div class="banner"><div class="act">${escapeHtml(hud.banner)}</div><div class="obj">${escapeHtml(hud.objectiveLine || hud.objective)}</div></div>
        <div class="chip">${escapeHtml(hud.counter)}</div>
        <div class="diff-badge">${escapeHtml(hud.difficulty)}</div>
      </div>
      <div class="objective-banner">${escapeHtml(hud.objectiveLine || hud.objective)}</div>
      <div class="stick" data-stick><div class="knob" data-knob></div></div>
      <div class="touch-actions">
        <button class="touch-btn" data-fire>FIRE</button>
      </div>
      ${hud.assist ? `<button class="touch-btn assist-btn" data-action="assist" data-assist data-swap="${hud.assist.swap}" data-ability="${hud.assist.ability}">${escapeHtml(hud.assist.label)}</button>` : ""}
      <div class="abilities">${abilities}</div>
      ${hud.message ? `<div class="overlay-msg">${escapeHtml(hud.message)}</div>` : ""}
    </div>`;
}

export function patchGroundHud(root: HTMLElement, hud: GroundHud, muted: boolean): boolean {
  const host = root.querySelector(".hud");
  if (!host) return false;
  if (host.querySelectorAll(".portrait").length !== hud.portraits.length) return false;
  const mute = host.querySelector(".mute-btn");
  if (mute) mute.textContent = muted ? "MUTED" : "SOUND";
  const act = host.querySelector(".banner .act");
  const obj = host.querySelector(".banner .obj");
  const line = host.querySelector(".objective-banner");
  const chip = host.querySelector(".chip");
  if (act) act.textContent = hud.banner;
  if (obj) obj.textContent = hud.objectiveLine || hud.objective;
  if (line) line.textContent = hud.objectiveLine || hud.objective;
  if (chip) chip.textContent = hud.counter;
  const badge = host.querySelector(".diff-badge");
  if (badge) badge.textContent = hud.difficulty;
  hud.portraits.forEach((p, i) => {
    const btn = host.querySelector<HTMLElement>(`.portrait[data-swap="${i}"]`);
    if (!btn) return;
    btn.classList.toggle("active", p.active);
    btn.classList.toggle("partner", p.partner);
    btn.classList.toggle("bench", p.bench);
    btn.querySelectorAll(".hpbar span").forEach((pip, n) => {
      pip.classList.toggle("on", p.hp / p.maxHp > n / 6);
    });
  });
  const abilities = host.querySelector(".abilities");
  if (abilities) {
    hud.abilities.forEach((a, i) => {
      const btn = abilities.querySelector<HTMLElement>(`[data-ability="${i}"]`);
      if (!btn) return;
      const pct = a.max <= 0 ? 0 : (a.cd / a.max) * 100;
      const key = btn.querySelector(".k");
      const icon = btn.querySelector(".ic");
      const label = btn.querySelector(".lb");
      const cd = btn.querySelector<HTMLElement>(".cd");
      if (key) key.textContent = a.key;
      if (icon) icon.textContent = a.icon;
      if (label) label.textContent = a.short;
      if (cd) cd.style.setProperty("--p", `${pct}%`);
    });
  }
  const existing = host.querySelector<HTMLElement>("[data-assist]");
  if (hud.assist) {
    if (existing) {
      existing.textContent = hud.assist.label;
      existing.dataset.swap = String(hud.assist.swap);
      existing.dataset.ability = String(hud.assist.ability);
    } else {
      host.insertAdjacentHTML(
        "beforeend",
        `<button class="touch-btn assist-btn" data-action="assist" data-assist data-swap="${hud.assist.swap}" data-ability="${hud.assist.ability}">${escapeHtml(hud.assist.label)}</button>`,
      );
    }
  } else if (existing) {
    existing.remove();
  }
  const overlay = host.querySelector(".overlay-msg");
  if (hud.message) {
    if (overlay) overlay.textContent = hud.message;
    else host.insertAdjacentHTML("beforeend", `<div class="overlay-msg">${escapeHtml(hud.message)}</div>`);
  } else if (overlay) {
    overlay.remove();
  }
  return true;
}

export function renderTrenchHud(hud: TrenchHud, muted: boolean): string {
  const shields = Array.from({ length: 10 }, (_, i) => `<b class="${hud.shield > i * 10 ? "on" : ""}"></b>`).join("");
  const speed = Array.from({ length: 8 }, (_, i) => `<b class="${hud.speed > i * 8 ? "on" : ""}"></b>`).join("");
  const mm = Math.floor(hud.time / 60)
    .toString()
    .padStart(2, "0");
  const ss = Math.floor(hud.time % 60)
    .toString()
    .padStart(2, "0");
  return `
    <div class="trench-hud">
      <button class="mute-btn" data-action="mute">${muted ? "MUTED" : "SOUND"}</button>
      <button class="view-btn" data-action="reset-view">View</button>
      <button class="menu-btn" data-action="game-menu">MENU</button>
      <div class="enemy-hp-layer" data-hp-layer></div>
      <div class="tl">MISSION: ${hud.mode === "hoth" ? "SNOWSPEEDER" : hud.mode === "falcon" ? "REACTOR RUN" : "TRENCH RUN"}<br/>${escapeHtml(hud.sectorLabel)}</div>
      <div class="diff-badge trench-diff">${escapeHtml(hud.difficulty)}</div>
      <div class="objective-banner">${escapeHtml(hud.objectiveLine)}</div>
      <div class="distance-meter">${escapeHtml(hud.distanceMeter)}</div>
      <div class="tc"><div class="compass"><i style="left:${50 + hud.heading}%"></i></div></div>
      <div class="tr">SCORE ${hud.score.toString().padStart(6, "0")}<br/>TIME ${mm}:${ss}</div>
      <div class="ml">SHIELD ${Math.round(hud.shield)}%<div class="shields">${shields}</div></div>
      <div class="radar" data-radar></div>
      <div class="reticle ${hud.locked ? "lock" : ""}"><span class="reticle-label">${escapeHtml(hud.reticleLabel)}</span></div>
      <div class="mr ${hud.torpedoReady ? "torp-ready" : ""}">${hud.mode === "hoth" ? escapeHtml(hud.distanceMeter) : `${hud.mode === "falcon" ? "CONCUSSION MISSILE" : "PROTON TORPEDO"}<br/>${String(hud.torpedoes).padStart(2, "0")}/06`}<div class="torp-icon"></div></div>
      <div class="bc">SPEED<div class="speedbar">${speed}</div></div>
      <div class="br">${hud.mode === "hoth" ? "TOW CABLE" : "TARGETING COMPUTER"} ${hud.locked ? "LOCKED" : "STANDBY"}<br/>${escapeHtml(hud.distanceMeter)}</div>
      <div class="stick" data-stick><div class="knob" data-knob></div></div>
      <div class="touch-actions">
        <button class="touch-btn" data-fire>FIRE</button>
        <button class="touch-btn ${hud.torpedoReady ? "torp-ready" : ""}" data-torpedo>${hud.mode === "hoth" ? "FIRE TOW CABLE" : hud.mode === "falcon" ? "MISSILE" : "TORPEDO"}</button>
      </div>
      ${hud.message ? `<div class="overlay-msg">${escapeHtml(hud.message)}</div>` : ""}
    </div>`;
}

export interface EnemyBar {
  id: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  boss?: boolean;
}

const enemyBarCache = new Map<string, { el: HTMLElement; fill: HTMLElement | null; x: number; y: number; pct: number }>();

export function syncEnemyBars(root: HTMLElement, bars: EnemyBar[]): void {
  const layer = root.querySelector<HTMLElement>("[data-hp-layer]");
  if (!layer) return;
  const seen = new Set<string>();
  for (const bar of bars) {
    seen.add(bar.id);
    let cached = enemyBarCache.get(bar.id);
    if (!cached || !cached.el.isConnected) {
      const el = document.createElement("div");
      el.className = `enemy-hp${bar.boss ? " boss" : ""}`;
      el.dataset.enemy = bar.id;
      el.innerHTML = `<i></i>`;
      layer.appendChild(el);
      cached = { el, fill: el.querySelector("i"), x: Number.NaN, y: Number.NaN, pct: Number.NaN };
      enemyBarCache.set(bar.id, cached);
    }
    const pct = Math.max(0, Math.min(1, bar.maxHp <= 0 ? 0 : bar.hp / bar.maxHp));
    const x = Math.round(bar.x);
    const y = Math.round(bar.y);
    if (cached.x !== x || cached.y !== y) {
      cached.el.style.transform = `translate(${x}px, ${y}px)`;
      cached.x = x;
      cached.y = y;
    }
    if (cached.fill && cached.pct !== pct) {
      cached.fill.style.width = `${pct * 100}%`;
      cached.pct = pct;
    }
  }
  for (const [id, cached] of enemyBarCache) {
    if (!seen.has(id)) {
      cached.el.remove();
      enemyBarCache.delete(id);
    }
  }
}

export function patchTrenchHud(root: HTMLElement, hud: TrenchHud, muted: boolean): boolean {
  const host = root.querySelector(".trench-hud");
  if (!host) return false;
  const mute = host.querySelector(".mute-btn");
  if (mute) mute.textContent = muted ? "MUTED" : "SOUND";
  const line = host.querySelector(".objective-banner");
  if (line) line.textContent = hud.objectiveLine;
  const sector = host.querySelector(".tl");
  if (sector) sector.innerHTML = `MISSION: ${hud.mode === "hoth" ? "SNOWSPEEDER" : hud.mode === "falcon" ? "REACTOR RUN" : "TRENCH RUN"}<br/>${escapeHtml(hud.sectorLabel)}`;
  const badge = host.querySelector(".diff-badge");
  if (badge) badge.textContent = hud.difficulty;
  const score = host.querySelector(".tr");
  if (score) {
    const mm = Math.floor(hud.time / 60).toString().padStart(2, "0");
    const ss = Math.floor(hud.time % 60).toString().padStart(2, "0");
    score.innerHTML = `SCORE ${hud.score.toString().padStart(6, "0")}<br/>TIME ${mm}:${ss}`;
  }
  const shield = host.querySelector(".ml");
  if (shield) {
    const pips = Array.from({ length: 10 }, (_, i) => `<b class="${hud.shield > i * 10 ? "on" : ""}"></b>`).join("");
    shield.innerHTML = `SHIELD ${Math.round(hud.shield)}%<div class="shields">${pips}</div>`;
  }
  const torp = host.querySelector(".mr");
  if (torp) torp.innerHTML = `${hud.mode === "hoth" ? hud.distanceMeter : `${hud.mode === "falcon" ? "CONCUSSION MISSILE" : "PROTON TORPEDO"}<br/>${String(hud.torpedoes).padStart(2, "0")}/06`}<div class="torp-icon"></div>`;
  const speed = host.querySelector(".bc");
  if (speed) {
    const pips = Array.from({ length: 8 }, (_, i) => `<b class="${hud.speed > i * 8 ? "on" : ""}"></b>`).join("");
    speed.innerHTML = `SPEED<div class="speedbar">${pips}</div>`;
  }
  const meter = host.querySelector(".distance-meter");
  if (meter) meter.textContent = hud.distanceMeter;
  const distEl = host.querySelector(".br");
  if (distEl) distEl.innerHTML = `${hud.mode === "hoth" ? "TOW CABLE" : "TARGETING COMPUTER"} ${hud.locked ? "LOCKED" : "STANDBY"}<br/>${escapeHtml(hud.distanceMeter)}`;
  const reticleLabel = host.querySelector(".reticle-label");
  if (reticleLabel) reticleLabel.textContent = hud.reticleLabel;
  host.querySelector(".mr")?.classList.toggle("torp-ready", hud.torpedoReady);
  const cableBtn = host.querySelector("[data-torpedo]");
  cableBtn?.classList.toggle("torp-ready", hud.torpedoReady);
  if (cableBtn && hud.mode === "hoth") cableBtn.textContent = "FIRE TOW CABLE";
  else if (cableBtn && hud.mode === "falcon") cableBtn.textContent = "MISSILE";
  const compass = host.querySelector<HTMLElement>(".compass i");
  if (compass) compass.style.left = `${50 + hud.heading}%`;
  host.querySelector(".reticle")?.classList.toggle("lock", hud.locked);
  const overlay = host.querySelector(".overlay-msg");
  if (hud.message) {
    if (overlay) overlay.textContent = hud.message;
    else host.insertAdjacentHTML("beforeend", `<div class="overlay-msg">${escapeHtml(hud.message)}</div>`);
  } else if (overlay) overlay.remove();
  return true;
}

export function renderPauseMenu(): string {
  return `<div class="pause-modal" data-pause>
    <div class="pause-card">
      <h2>PAUSED</h2>
      <button class="primary" data-action="resume">RESUME</button>
      <button data-action="restart-act">RESTART ACT</button>
      <button data-action="quit-hub">RETURN TO SAGA SELECT</button>
    </div>
  </div>`;
}

export function renderResult(title: string, body: string, nextLabel: string, nextAction: string): string {
  return `
    <section class="screen">
      <div class="brand"><p>MISSION REPORT</p><h1>${escapeHtml(title)}</h1></div>
      <p class="help">${escapeHtml(body)}</p>
      <div class="menu-row">
        <button class="primary" data-action="${escapeHtml(nextAction)}">${escapeHtml(nextLabel)}</button>
        <button class="ghost" data-action="hub">SAGA SELECT</button>
      </div>
    </section>`;
}
