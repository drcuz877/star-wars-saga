import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { WebSocketServer, type WebSocket } from "ws";

const PORT = Number(process.env.PORT ?? 3000);
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DIST = join(ROOT, "dist");
const PUBLIC = join(ROOT, "public");

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_ROOMS = 80;
const MAX_PLAYERS = 3;
const PLAYER_ID = /^[A-Za-z0-9_-]{8,64}$/;
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self' ws: wss: https://0.peerjs.com wss://0.peerjs.com https://*.peerjs.com wss://*.peerjs.com wss://broker.emqx.io:8084 wss://test.mosquitto.org:8081",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

type CharacterId = "luke" | "leia" | "han" | "chewie" | "obiwan" | "r2" | "c3po";
const ROSTER = new Set<string>(["luke", "leia", "han", "chewie", "obiwan", "r2", "c3po"]);

interface Player {
  id: string;
  name: string;
  characterId: CharacterId;
  ready: boolean;
  host: boolean;
  ws?: WebSocket;
  queue: unknown[];
}

interface Room {
  code: string;
  players: Player[];
  started: boolean;
  act: number;
  episodeId: string;
  freePlay: boolean;
  updated: number;
}

const rooms = new Map<string, Room>();
const players = new Map<string, { room?: string; queue: unknown[] }>();
const sockets = new Map<string, WebSocket>();

function uid(): string {
  return randomBytes(16).toString("hex");
}

function cleanName(raw: unknown, fallback: string): string {
  const text = String(raw ?? fallback)
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .trim()
    .slice(0, 24);
  return text || fallback;
}

function makeCode(): string {
  for (let n = 0; n < 40; n++) {
    let code = "";
    for (let i = 0; i < 4; i++) code += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
    if (!rooms.has(code)) return code;
  }
  return `R${Date.now().toString(36).slice(-3).toUpperCase()}`;
}

function roomView(room: Room, viewerId: string) {
  return {
    code: room.code,
    started: room.started,
    act: room.act,
    episodeId: room.episodeId,
    freePlay: room.freePlay,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      characterId: p.characterId,
      ready: p.ready,
      host: p.host,
      you: p.id === viewerId,
    })),
  };
}

function send(player: Player, msg: unknown): void {
  const raw = JSON.stringify(msg);
  const ws = player.ws ?? sockets.get(player.id);
  if (ws && ws.readyState === 1) ws.send(raw);
  else player.queue.push(msg);
}

function sendId(playerId: string, msg: unknown): void {
  const raw = JSON.stringify(msg);
  const ws = sockets.get(playerId);
  if (ws && ws.readyState === 1) ws.send(raw);
  else {
    const meta = players.get(playerId) ?? { queue: [] };
    meta.queue.push(msg);
    players.set(playerId, meta);
  }
}

function broadcast(room: Room, msg: unknown, except?: string): void {
  for (const p of room.players) {
    if (p.id !== except) send(p, msg);
  }
}

function pushRoom(room: Room): void {
  for (const p of room.players) {
    send(p, { type: "room", room: roomView(room, p.id) });
  }
}

function leave(playerId: string): void {
  const meta = players.get(playerId);
  if (!meta?.room) return;
  const room = rooms.get(meta.room);
  meta.room = undefined;
  if (!room) return;
  room.players = room.players.filter((p) => p.id !== playerId);
  if (room.players.length === 0) {
    rooms.delete(room.code);
    return;
  }
  if (!room.players.some((p) => p.host)) room.players[0]!.host = true;
  pushRoom(room);
}

function handleMessage(playerId: string, raw: unknown): void {
  if (!raw || typeof raw !== "object") return;
  const msg = raw as Record<string, unknown>;
  const type = String(msg.type ?? "");
  const meta = players.get(playerId) ?? { queue: [] };
  players.set(playerId, meta);

  if (type === "create") {
    if (rooms.size >= MAX_ROOMS) {
      sendId(playerId, { type: "error", message: "Too many rooms. Try again shortly." });
      return;
    }
    leave(playerId);
    const code = makeCode();
    const player: Player = {
      id: playerId,
      name: cleanName(msg.name, "Rebel Host"),
      characterId: "luke",
      ready: true,
      host: true,
      queue: meta.queue,
    };
    const room: Room = { code, players: [player], started: false, act: 1, episodeId: "ep4", freePlay: false, updated: Date.now() };
    rooms.set(code, room);
    meta.room = code;
    send(player, { type: "welcome", playerId });
    pushRoom(room);
    return;
  }

  if (type === "join") {
    const code = String(msg.code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!/^[A-Z0-9]{4}$/.test(code)) {
      sendId(playerId, { type: "error", message: "Room codes are 4 characters." });
      return;
    }
    const room = rooms.get(code);
    if (!room) {
      sendId(playerId, { type: "error", message: "Room not found." });
      return;
    }
    if (room.started) {
      sendId(playerId, { type: "error", message: "Mission already started." });
      return;
    }
    if (room.players.length >= MAX_PLAYERS) {
      sendId(playerId, { type: "error", message: "Room is full (max 3 players)." });
      return;
    }
    leave(playerId);
    const player: Player = {
      id: playerId,
      name: cleanName(msg.name, "Rebel Pilot"),
      characterId: "han",
      ready: true,
      host: false,
      queue: meta.queue,
    };
    room.players.push(player);
    meta.room = code;
    room.updated = Date.now();
    send(player, { type: "welcome", playerId });
    pushRoom(room);
    return;
  }

  const room = meta.room ? rooms.get(meta.room) : undefined;
  if (!room) return;
  const player = room.players.find((p) => p.id === playerId);
  if (!player) return;
  room.updated = Date.now();

  if (type === "pick") {
    const id = String(msg.characterId ?? "");
    if (ROSTER.has(id)) player.characterId = id as CharacterId;
    pushRoom(room);
    return;
  }
  if (type === "start" && player.host) {
    room.started = true;
    for (const member of room.players) {
      send(member, { type: "start", room: roomView(room, member.id) });
    }
    return;
  }
  if (type === "input" && !player.host) {
    const host = room.players.find((p) => p.host);
    if (host) send(host, { type: "input", input: msg.input, playerId });
    return;
  }
  if (type === "snap" && player.host) {
    broadcast(room, { type: "snap", ground: msg.ground, trench: msg.trench }, playerId);
  }
}

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "64kb" }));

const hits = new Map<string, { n: number; t: number }>();
app.use((_req, res, next) => {
  res.setHeader("Content-Security-Policy", CSP);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  next();
});

app.use((req, res, next) => {
  const ip = req.ip ?? "local";
  const now = Date.now();
  const rec = hits.get(ip) ?? { n: 0, t: now };
  if (now - rec.t > 10_000) {
    rec.n = 0;
    rec.t = now;
  }
  rec.n += 1;
  hits.set(ip, rec);
  if (rec.n > 240) {
    res.status(429).json({ error: "rate_limited" });
    return;
  }
  next();
});

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, rooms: rooms.size });
});

app.post("/api/poll", (req, res) => {
  const body = req.body as { playerId?: string; messages?: unknown[] };
  let playerId = typeof body.playerId === "string" && PLAYER_ID.test(body.playerId) ? body.playerId : "";
  if (!playerId || !players.has(playerId)) {
    playerId = uid();
    players.set(playerId, { queue: [{ type: "welcome", playerId }] });
  }
  const messages = Array.isArray(body.messages) ? body.messages.slice(0, 20) : [];
  for (const m of messages) handleMessage(playerId, m);
  const meta = players.get(playerId)!;
  const room = meta.room ? rooms.get(meta.room) : undefined;
  const player = room?.players.find((p) => p.id === playerId);
  const queued = [...(player?.queue ?? meta.queue)];
  if (player) player.queue = [];
  meta.queue = [];
  res.json({ playerId, messages: queued });
});

function safeFile(base: string, reqPath: string): string | null {
  const cleaned = normalize(reqPath).replace(/^(\.\.[/\\])+/, "");
  const full = join(base, cleaned);
  if (!full.startsWith(base)) return null;
  return full;
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".json": "application/json",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

app.use((req, res, next) => {
  if (req.path.startsWith("/api") || req.path === "/ws") {
    next();
    return;
  }
  const rel = req.path === "/" ? "/index.html" : req.path;
  const distFile = safeFile(DIST, rel);
  const pubFile = safeFile(PUBLIC, rel);
  const file = distFile && existsSync(distFile) && statSync(distFile).isFile() ? distFile : pubFile && existsSync(pubFile) && statSync(pubFile).isFile() ? pubFile : null;
  if (file) {
    res.setHeader("content-type", MIME[extname(file)] ?? "application/octet-stream");
    res.end(readFileSync(file));
    return;
  }
  const index = join(DIST, "index.html");
  if (existsSync(index)) {
    res.setHeader("content-type", "text/html; charset=utf-8");
    res.end(readFileSync(index));
    return;
  }
  next();
});

const server = createServer(app);
const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 64 * 1024 });

wss.on("connection", (ws) => {
  const playerId = uid();
  players.set(playerId, { queue: [] });
  sockets.set(playerId, ws);
  ws.send(JSON.stringify({ type: "welcome", playerId }));
  ws.on("message", (data) => {
    try {
      handleMessage(playerId, JSON.parse(String(data)) as unknown);
      const roomCode = players.get(playerId)?.room;
      const room = roomCode ? rooms.get(roomCode) : undefined;
      const player = room?.players.find((p) => p.id === playerId);
      if (player) player.ws = ws;
    } catch {
      ws.send(JSON.stringify({ type: "error", message: "Bad message." }));
    }
  });
  ws.on("close", () => {
    sockets.delete(playerId);
    leave(playerId);
  });
});

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (now - room.updated > 45 * 60_000) rooms.delete(code);
  }
}, 60_000);

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Star Wars Saga listening on http://127.0.0.1:${PORT}`);
});
