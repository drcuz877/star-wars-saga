import "./styles.css";
import { audio } from "./audio";
import { CHARACTERS, EP5_SQUADS, EP6_SQUADS, ROSTER, isCharacterId } from "./data/characters";
import { getEpisode } from "./data/episodes";
import { isDifficulty } from "./data/difficulty";
import type { CharacterId, SaveData } from "./data/types";
import { GroundMission } from "./game/ground";
import { TrenchRun } from "./game/trench";
import { Input } from "./input";
import { net } from "./net";
import { GLHost, MenuScene, hasWebGL } from "./render/gl";
import { GroundRenderer } from "./render/ground3d";
import { TrenchRenderer } from "./render/trench3d";
import { loadSave, markEpisode4Complete, markEpisode5Complete, markEpisode6Complete, setDifficulty, writeSave } from "./save";
import {
  renderBrief,
  renderFreePlay,
  renderGroundHud,
  renderHub,
  renderLobby,
  renderMp,
  renderPauseMenu,
  renderResult,
  renderTitle,
  renderTrenchHud,
  patchGroundHud,
  patchTrenchHud,
  syncEnemyBars,
  type Screen,
} from "./ui";

const canvas = document.querySelector<HTMLCanvasElement>("#game")!;
const ui = document.querySelector<HTMLDivElement>("#ui")!;
const input = new Input(canvas);

let save: SaveData = loadSave();
audio.setMuted(save.muted);

let screen: Screen = "title";
let squad: CharacterId[] = [...save.lastSquad];
let freeAct = 1;
let freeHero: CharacterId = "luke";
let ground: GroundMission | null = null;
let trench: TrenchRun | null = null;
let act: 1 | 2 | 3 = 1;
let campaign = true;
let episodeId: "ep4" | "ep5" | "ep6" = "ep4";

function playEpisode(id: string | undefined): "ep4" | "ep5" | "ep6" {
  if (id === "ep6") return "ep6";
  if (id === "ep5") return "ep5";
  return "ep4";
}

function squadFor(ep: "ep4" | "ep5" | "ep6", actNo: 1 | 2 | 3): CharacterId[] {
  if (ep === "ep6") return [...EP6_SQUADS[actNo]];
  if (ep === "ep5") return [...EP5_SQUADS[actNo]];
  return ["obiwan", "luke", "han", "r2"];
}

function squadCap(ep: "ep4" | "ep5" | "ep6"): number {
  return ep === "ep4" ? 4 : ep === "ep5" ? 6 : 7;
}
let last = performance.now();
let hudAcc = 0;
let mpError = "";
let resultTitle = "";
let resultBody = "";
let resultNext = "CONTINUE";
let resultAction = "next-act";
let menuOpen = false;
let lastRelayInput = 0;
let lastSnapAt = 0;
let perfOn = false;
let perfFrames = 0;
let perfFps = 0;
let perfMs = 0;
let perfWindow = performance.now();

const webglOk = hasWebGL();
const gl = webglOk ? new GLHost(canvas) : null;
const menu = webglOk ? new MenuScene() : null;
let groundView: GroundRenderer | null = null;
let trenchView: TrenchRenderer | null = null;

if (!webglOk) {
  ui.innerHTML = `<section class="screen"><div class="brand"><h1>WEBGL REQUIRED</h1></div><p class="help">This 3D saga needs WebGL. Try a current desktop or mobile browser.</p></section>`;
}

function viewportSize(): { w: number; h: number } {
  const vv = window.visualViewport;
  return {
    w: Math.max(1, Math.round(vv?.width ?? window.innerWidth)),
    h: Math.max(1, Math.round(vv?.height ?? window.innerHeight)),
  };
}

function resize(): void {
  const { w, h } = viewportSize();
  gl?.resize();
  menu?.resize(w, h);
  groundView?.resize(w, h);
  trenchView?.resize(w, h);
}

function resetView(): void {
  window.scrollTo(0, 0);
  input.reset();
  resize();
  if (ground && groundView) groundView.snapToHero(ground);
}
window.addEventListener("resize", resize);
window.visualViewport?.addEventListener("resize", resize);
window.addEventListener("gesturestart", (e) => e.preventDefault());
window.addEventListener("dblclick", (e) => e.preventDefault());
resize();

function show(next: Screen): void {
  screen = next;
  paintUi();
}

function paintUi(): void {
  if (!webglOk) return;
  if (screen === "title") ui.innerHTML = renderTitle(save.muted);
  else if (screen === "hub") ui.innerHTML = renderHub(save);
  else if (screen === "brief") ui.innerHTML = renderBrief(squad, save.difficulty, episodeId);
  else if (screen === "freeplay") ui.innerHTML = renderFreePlay(save, freeAct, freeHero, episodeId);
  else if (screen === "mp") ui.innerHTML = renderMp(mpError);
  else if (screen === "lobby") ui.innerHTML = renderLobby(net.room, net.playerId, net.role === "host", net.lobbyStatus || net.lastError, episodeId);
  else if (screen === "ground" && ground) ui.innerHTML = renderGroundHud(ground.hud(), save.muted);
  else if (screen === "trench" && trench) ui.innerHTML = renderTrenchHud(trench.hud(), save.muted);
  else if (screen === "result") ui.innerHTML = renderResult(resultTitle, resultBody, resultNext, resultAction);
  if (menuOpen && (screen === "ground" || screen === "trench")) ui.insertAdjacentHTML("beforeend", renderPauseMenu());
  input.bindTouchUi(ui);
}

ui.addEventListener("click", (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>("[data-action]");
  if (!t) return;
  audio.unlock();
  audio.ui();
  const action = t.dataset.action;
  if (action === "reset-view") {
    resetView();
    return;
  }
  if (action === "game-menu") {
    menuOpen = true;
    paintUi();
    return;
  }
  if (action === "resume") {
    menuOpen = false;
    paintUi();
    return;
  }
  if (action === "restart-act") {
    menuOpen = false;
    startAct(act);
    return;
  }
  if (action === "quit-hub") {
    menuOpen = false;
    audio.stopHum();
    ground = null;
    trench = null;
    disposeViews();
    net.disconnect();
    show("hub");
    return;
  }
  if (action === "difficulty") {
    const next = t.dataset.difficulty ?? "";
    if (isDifficulty(next)) {
      save = setDifficulty(save, next);
      paintUi();
    }
    return;
  }
  if (action === "mute") {
    save = { ...save, muted: !save.muted };
    writeSave(save);
    audio.setMuted(save.muted);
    paintUi();
    return;
  }
  if (action === "hub") {
    net.disconnect();
    show("hub");
  }
  if (action === "title") {
    net.disconnect();
    show("title");
  }
  if (action === "mp") show("mp");
  if (action === "episode") {
    episodeId = playEpisode(t.dataset.id);
    squad = squadFor(episodeId, 1);
    show("brief");
  }
  if (action === "freeplay") {
    if (!save.episode4Complete && save.episode6Complete) episodeId = "ep6";
    else if (!save.episode4Complete && save.episode5Complete) episodeId = "ep5";
    show("freeplay");
  }
  if (action === "free-episode") {
    const next = playEpisode(t.dataset.id);
    if (next === "ep4" && !save.episode4Complete) return;
    if (next === "ep5" && !save.episode5Complete) return;
    if (next === "ep6" && !save.episode6Complete) return;
    episodeId = next;
    freeHero = episodeId === "ep6" ? "lukejedi" : "luke";
    paintUi();
    return;
  }
  if (action === "toggle-squad") {
    const id = t.dataset.id ?? "";
    if (!isCharacterId(id)) return;
    if (squad.includes(id)) squad = squad.filter((s) => s !== id);
    else if (squad.length < squadCap(episodeId)) squad = [...squad, id];
    paintUi();
  }
  if (action === "start-campaign") {
    if (net.role !== "solo") net.disconnect();
    campaign = true;
    save = { ...save, lastSquad: [...squad] };
    writeSave(save);
    startAct(1);
  }
  if (action === "free-act") {
    freeAct = Number(t.dataset.act ?? 1);
    paintUi();
  }
  if (action === "free-hero") {
    const id = t.dataset.id ?? "";
    if (isCharacterId(id)) freeHero = id;
    paintUi();
  }
  if (action === "start-free") {
    if (net.role !== "solo") net.disconnect();
    campaign = false;
    squad = [freeHero, ...(episodeId === "ep4" ? ROSTER : squadFor(episodeId, freeAct as 1 | 2 | 3)).filter((id) => id !== freeHero)].slice(0, squadCap(episodeId)) as CharacterId[];
    startAct(freeAct as 1 | 2 | 3);
  }
  if (action === "host") void hostRoom();
  if (action === "join") void joinRoom();
  if (action === "leave") {
    net.disconnect();
    show("title");
  }
  if (action === "mp-hero") {
    const id = t.dataset.id ?? "";
    if (isCharacterId(id)) net.send({ type: "pick", characterId: id });
  }
  if (action === "mp-start") net.send({ type: "start" });
  if (action === "swap") ground?.setActive(Number(t.dataset.i ?? t.dataset.swap ?? 0));
  if (action === "assist") {
    ground?.setActive(Number(t.dataset.swap ?? 0));
    if (t.dataset.ability !== undefined) input.setAbility(Number(t.dataset.ability));
  }
  if (action === "ability") input.setAbility(Number(t.dataset.i ?? 0));
  if (action === "next-act") startAct((act + 1) as 1 | 2 | 3);
  if (action === "retry") {
    if (episodeId === "ep5" && act === 1 && trench?.mode === "hoth") startSpeeder();
    else if (episodeId === "ep6" && act === 3 && trench?.mode === "falcon") startFalcon();
    else startAct(act);
  }
});

async function hostRoom(): Promise<void> {
  mpError = "";
  const ok = await net.createRoom("Rebel Host", episodeId);
  if (!ok) {
    mpError = net.lastError;
    paintUi();
    return;
  }
  show("lobby");
}

async function joinRoom(): Promise<void> {
  const field = ui.querySelector<HTMLInputElement>("[data-code]");
  const code = (field?.value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
  if (code.length !== 4) {
    mpError = "Enter a 4-character room code.";
    paintUi();
    return;
  }
  const ok = await net.joinRoom(code, "Rebel Pilot");
  if (!ok) {
    mpError = net.lastError;
    paintUi();
    return;
  }
  show("lobby");
}

net.on((msg) => {
  if (msg.type === "error") {
    mpError = String(msg.message ?? "Error");
    if (screen === "mp" || screen === "lobby") paintUi();
  }
  if (msg.type === "room" && (screen === "lobby" || screen === "mp")) show("lobby");
  if (msg.type === "start") {
    campaign = true;
    episodeId = playEpisode(net.room?.episodeId);
    const players = net.room?.players ?? [];
    const ids = players.map((p) => p.characterId).filter(isCharacterId);
    const base = episodeId === "ep4" ? ROSTER : squadFor(episodeId, 1);
    squad = (ids.length ? ids : squad).slice(0, squadCap(episodeId)) as CharacterId[];
    for (const id of base) {
      if (squad.length >= squadCap(episodeId)) break;
      if (!squad.includes(id)) squad.push(id);
    }
    startAct(1);
  }
  if (msg.type === "snap" && net.role === "guest") {
    if (ground && msg.ground) ground.applySnapshot(msg.ground as Record<string, unknown>);
    if (trench && msg.trench) trench.applySnapshot(msg.trench as Parameters<TrenchRun["applySnapshot"]>[0]);
  }
});

function syncGroundBars(viewW: number, viewH: number): void {
  if (!ground || !groundView) return;
  const lockId = ground.lockId;
  const bars = ground.actors
    .filter((a) => a.team === "empire" && !a.down)
    .filter((a) => a.kind === "vader" || a.kind === "boba" || a.kind === "heavy" || a.hp < a.maxHp || a.id === lockId)
    .map((a) => {
      const head = a.kind === "vader" || a.kind === "boba" ? 3.15 : 2.45;
      const p = groundView!.project(a.x, head, a.y, viewW, viewH);
      return { id: a.id, x: p.x, y: p.y, hp: a.hp, maxHp: a.maxHp, boss: a.kind === "vader" || a.kind === "boba", visible: p.visible };
    })
    .filter((b) => b.visible);
  syncEnemyBars(ui, bars);
}

function syncTrenchBars(viewW: number, viewH: number): void {
  if (!trench || !trenchView) return;
  const bars = trench.foes
    .filter((f) => {
      const maxHp = f.maxHp;
      const lockedOn = Math.abs(f.x - trench!.x) < 1.6 && Math.abs(f.y - trench!.y) < 1.3 && f.z < 95 && f.z > 5;
      return f.kind === "vader" || f.hp < maxHp || lockedOn;
    })
    .map((f) => {
      const maxHp = f.maxHp;
      const p = trenchView!.project(f.x, f.y + 1.15, -f.z, viewW, viewH);
      return { id: f.id, x: p.x, y: p.y, hp: f.hp, maxHp, boss: f.kind === "vader", visible: p.visible && f.z > 4 };
    })
    .filter((b) => b.visible);
  syncEnemyBars(ui, bars);
}

function disposeViews(): void {
  groundView?.dispose();
  trenchView?.dispose();
  groundView = null;
  trenchView = null;
}

function startSpeeder(): void {
  ground = null;
  trench = null;
  disposeViews();
  trench = new TrenchRun(Math.max(0, (net.room?.players.length ?? 1) - 1), save.difficulty, "hoth");
  trenchView = new TrenchRenderer();
  trenchView.resize(window.innerWidth, window.innerHeight);
  show("trench");
}

function startFalcon(): void {
  ground = null;
  trench = null;
  disposeViews();
  trench = new TrenchRun(Math.max(0, (net.room?.players.length ?? 1) - 1), save.difficulty, "falcon");
  trenchView = new TrenchRenderer();
  trenchView.resize(window.innerWidth, window.innerHeight);
  show("trench");
}

function startAct(next: 1 | 2 | 3): void {
  act = next;
  ground = null;
  trench = null;
  disposeViews();
  if ((episodeId === "ep5" || episodeId === "ep6") && campaign) squad = squadFor(episodeId, next);
  const ep = getEpisode(episodeId)!;
  const def = ep.acts[next - 1]!;
  if (episodeId === "ep4" && next === 3) {
    trench = new TrenchRun(Math.max(0, (net.room?.players.length ?? 1) - 1), save.difficulty);
    trenchView = new TrenchRenderer();
    trenchView.resize(window.innerWidth, window.innerHeight);
    show("trench");
  } else {
    ground = new GroundMission(next, squad, def.banner, def.objective, save.difficulty, net.role !== "solo", episodeId, net.room?.players.length ?? 1);
    ground.localHero = net.role === "guest" ? net.localSlot() : 0;
    groundView = new GroundRenderer(episodeId, next);
    groundView.resize(window.innerWidth, window.innerHeight);
    ground.aimProjector = (sx, sy, w, h) => groundView!.aim(sx, sy, w, h);
    ground.moveProjector = (mx, my) => groundView!.move(mx, my);
    if (CHARACTERS[squad[0]!]?.weapon === "saber") audio.startHum();
    show("ground");
  }
}

function finishAct(won: boolean): void {
  audio.stopHum();
  if (!won) {
    if (trench) {
      resultTitle = trench.mode === "hoth" ? "SNOWSPEEDER RUN FAILED" : trench.mode === "falcon" ? "REACTOR RUN FAILED" : "TRENCH RUN FAILED";
      resultBody = trench.failReason || trench.message || "The flight run failed.";
      resultNext = trench.mode === "hoth" ? "RETRY SNOWSPEEDER" : trench.mode === "falcon" ? "RETRY REACTOR RUN" : "Retry Trench Run";
    } else {
      resultTitle = "MISSION FAILED";
      resultBody = "The squad was overwhelmed. Retry the act or return to the saga hub.";
      resultNext = "RETRY ACT";
    }
    resultAction = "retry";
    show("result");
    return;
  }
  if (act < 3 && campaign) {
    resultTitle = episodeId === "ep6" ? (act === 1 ? "SAIL BARGE DESTROYED" : "SHIELD GENERATOR DOWN") : episodeId === "ep5" ? (act === 1 ? "HOTH EVACUATED" : "CLOUD CITY SECURED") : act === 1 ? "HANGAR SECURED" : "PRINCESS RESCUED";
    resultBody =
      episodeId === "ep6"
        ? act === 1
          ? "Jabba's sail barge is gone. The battle for Endor begins."
          : "The deflector shield is down. Face the Emperor."
        : episodeId === "ep5"
          ? act === 1
            ? "The AT-AT is down. Press on to Cloud City."
            : "Boba Fett is beaten. Enter the carbon-freezing chamber."
          : act === 1
            ? "Tractor beam down. Press on to Detention Block AA-23."
            : "Leia is free. Launch the trench run.";
    resultNext = "NEXT ACT";
    resultAction = "next-act";
    show("result");
    return;
  }
  if (campaign) {
    if (episodeId === "ep6") {
      save = markEpisode6Complete(save);
      resultTitle = "RETURN OF THE JEDI";
      resultBody = "The Death Star II is destroyed. Episode VI Free Play is now unlocked.";
    } else if (episodeId === "ep5") {
      save = markEpisode5Complete(save);
      resultTitle = "THE EMPIRE STRIKES BACK";
      resultBody = "The Falcon escapes Bespin. Episode V Free Play is now unlocked.";
    } else {
      save = markEpisode4Complete(save);
      resultTitle = "A NEW HOPE";
      resultBody = "The Death Star is destroyed. Free Play Remix is now unlocked.";
    }
  } else {
    resultTitle = "ACT COMPLETE";
    resultBody = "Free Play run finished.";
  }
  resultNext = "SAGA SELECT";
  resultAction = "hub";
  show("result");
}

function loop(now: number): void {
  const rawMs = now - last;
  const dt = Math.min(0.1, rawMs / 1000);
  last = now;
  gl?.noteFrame(rawMs);
  net.tick(now);
  if (perfOn) {
    perfFrames += 1;
    perfMs = rawMs;
    if (now - perfWindow >= 500) {
      perfFps = (perfFrames * 1000) / (now - perfWindow);
      perfFrames = 0;
      perfWindow = now;
      paintPerf();
    }
  }
  if (!gl || !menu) {
    requestAnimationFrame(loop);
    return;
  }
  if (menuOpen && (screen === "ground" || screen === "trench") && net.role === "solo") {
    if (screen === "ground" && ground && groundView) {
      groundView.sync(ground, 0);
      gl.render(groundView.scene, groundView.camera);
    } else if (screen === "trench" && trench && trenchView) {
      trenchView.sync(trench, 0);
      gl.render(trenchView.scene, trenchView.camera);
    }
    requestAnimationFrame(loop);
    return;
  }

  const sample = input.sample();
  if (sample.mute) {
    save = { ...save, muted: !save.muted };
    writeSave(save);
    audio.setMuted(save.muted);
    paintUi();
  }

  const { w, h } = viewportSize();

  if (screen === "ground" && ground && groundView) {
    if (net.role === "guest") {
      const nowMs = performance.now();
      if (nowMs - lastRelayInput > 40) {
        lastRelayInput = nowMs;
        net.send({ type: "input", input: sample });
      }
      ground.localHero = net.localSlot();
      ground.interpolateGuest(dt);
      ground.followCam(dt);
      if (ground.speederLaunch) startSpeeder();
      else if (ground.falconLaunch) startFalcon();
    } else {
      const guests = net.takeGuestInputs();
      const players = net.room?.players ?? [];
      ground.guestInputs = [];
      for (const guest of guests) {
        const slot = players.findIndex((p) => p.id === guest.id);
        if (slot > 0) ground.guestInputs[slot] = guest.input;
      }
      if (!guests.length) {
        const guest = net.takeGuestInput();
        if (guest) ground.guestInput = guest;
      }
      ground.update(dt, sample, w, h);
      if (net.role === "host" && now - lastSnapAt >= 55) {
        lastSnapAt = now;
        net.sendSnapshot({ type: "snap", ground: ground.snapshot() });
      }
    }
    groundView.sync(ground, dt);
    gl.render(groundView.scene, groundView.camera);
    syncGroundBars(w, h);
    hudAcc += dt;
    if (hudAcc > 0.12) {
      hudAcc = 0;
      if (!patchGroundHud(ui, ground.hud(), save.muted)) ui.innerHTML = renderGroundHud(ground.hud(), save.muted);
      if (menuOpen && !ui.querySelector("[data-pause]")) ui.insertAdjacentHTML("beforeend", renderPauseMenu());
      input.bindTouchUi(ui);
    }
    if (ground.speederLaunch) startSpeeder();
    else if (ground.falconLaunch) startFalcon();
    else if (ground.won) finishAct(true);
    else if (ground.lost) finishAct(false);
  } else if (screen === "trench" && trench && trenchView) {
    if (net.role === "guest") {
      const nowMs = performance.now();
      if (nowMs - lastRelayInput > 40) {
        lastRelayInput = nowMs;
        net.send({ type: "input", input: sample });
      }
      trench.interpolateGuest(dt);
    } else {
      trench.update(dt, sample);
      if (net.role === "host" && now - lastSnapAt >= 55) {
        lastSnapAt = now;
        net.sendSnapshot({ type: "snap", trench: trench.snapshot() });
      }
    }
    trenchView.sync(trench, dt);
    gl.render(trenchView.scene, trenchView.camera);
    syncTrenchBars(w, h);
    hudAcc += dt;
    if (hudAcc > 0.1) {
      hudAcc = 0;
      if (!patchTrenchHud(ui, trench.hud(), save.muted)) ui.innerHTML = renderTrenchHud(trench.hud(), save.muted);
      if (menuOpen && !ui.querySelector("[data-pause]")) ui.insertAdjacentHTML("beforeend", renderPauseMenu());
      input.bindTouchUi(ui);
    }
    trenchView.drawRadar(trench);
    if (trench.won) finishAct(true);
    if (trench.lost) finishAct(false);
  } else {
    menu.update(dt);
    gl.render(menu.scene, menu.camera);
  }
  requestAnimationFrame(loop);
}

function paintPerf(): void {
  if (!perfOn || !gl) return;
  let el = document.querySelector<HTMLElement>("[data-perf]");
  if (!el) {
    el = document.createElement("div");
    el.dataset.perf = "1";
    el.style.cssText = "position:fixed;left:8px;bottom:8px;z-index:40;padding:6px 8px;background:rgba(0,0,0,0.72);color:#d7ffe8;font:11px/1.35 monospace;pointer-events:none;white-space:pre";
    document.body.appendChild(el);
  }
  const info = gl.renderer.info;
  el.textContent = `FPS ${perfFps.toFixed(0)}  ${perfMs.toFixed(1)}ms\nDRAW ${info.render.calls}  TRI ${info.render.triangles}\nGEO ${info.memory.geometries}  TEX ${info.memory.textures}\nSNAP ${net.snapHz}Hz  ${net.snapBytes}B  ${net.role}`;
}

const bootParams = new URLSearchParams(location.search);
perfOn = bootParams.get("perf") === "1";
const bootAct = Number(bootParams.get("act") ?? "");
if (bootParams.get("ep") === "5") episodeId = "ep5";
if (bootParams.get("ep") === "6") episodeId = "ep6";
if (webglOk && (bootAct === 1 || bootAct === 2 || bootAct === 3)) {
  campaign = false;
  if (episodeId === "ep5" || episodeId === "ep6") squad = squadFor(episodeId, bootAct as 1 | 2 | 3);
  startAct(bootAct);
} else if (webglOk) {
  paintUi();
}
requestAnimationFrame(loop);

window.addEventListener("pointerdown", () => audio.unlock(), { once: true });
window.addEventListener("keydown", (e) => {
  if (e.code !== "Escape") return;
  if (screen !== "ground" && screen !== "trench") return;
  e.preventDefault();
  menuOpen = !menuOpen;
  paintUi();
});

if (bootParams.get("debug") === "1" || bootParams.get("perf") === "1") {
  (window as unknown as { __saga: unknown }).__saga = {
    getGround: () => ground,
    getTrench: () => trench,
    getEpisode: () => episodeId,
    startAct,
    startSpeeder,
    startFalcon,
    enterStage: (stage: number) => ground?.debugEnterStage(stage) ?? [],
    slash: () => ground?.debugSlash() ?? null,
    armCoreShot: () => trench?.debugArmCoreShot(),
    getRole: () => net.role,
    meshStats: () => groundView?.debugMeshStats() ?? null,
    applyGroundSnap: (snap: Record<string, unknown>) => ground?.applySnapshot(snap),
    groundSnap: () => ground?.snapshot() ?? null,
    perf: () => ({
      fps: perfFps,
      frameMs: perfMs,
      calls: gl?.renderer.info.render.calls ?? 0,
      triangles: gl?.renderer.info.render.triangles ?? 0,
      geometries: gl?.renderer.info.memory.geometries ?? 0,
      textures: gl?.renderer.info.memory.textures ?? 0,
      snapHz: net.snapHz,
      snapBytes: net.snapBytes,
      snapCount: net.snapCount,
      role: net.role,
    }),
  };
}
