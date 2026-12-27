import mqtt, { type MqttClient } from "mqtt";
import { Peer, type DataConnection } from "peerjs";
import type { InputState } from "./input";

export type NetRole = "solo" | "host" | "guest";
export type NetTransport = "none" | "ws" | "poll" | "peer" | "relay";

export interface LobbyPlayer {
  id?: string;
  name: string;
  characterId: string;
  ready: boolean;
  host: boolean;
  you?: boolean;
}

export interface RoomSnapshot {
  code: string;
  players: LobbyPlayer[];
  started: boolean;
  act: number;
  episodeId: string;
  freePlay: boolean;
}

type Handler = (msg: Record<string, unknown>) => void;

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function makeCode(): string {
  let code = "";
  for (let i = 0; i < 4; i++) code += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return code;
}

export function cleanRoomCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
}

function peerRoomId(code: string): string {
  return `sws-room-${cleanRoomCode(code)}`;
}

const MAX_COOP_PLAYERS = 3;

const PEER_OPTIONS = {
  secure: typeof location !== "undefined" && location.protocol === "https:",
  config: {
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
      { urls: "stun:stun2.l.google.com:19302" },
      { urls: "stun:stun.cloudflare.com:3478" },
    ],
  },
};

function prefersRelay(): boolean {
  return location.hostname.endsWith("github.io") || new URLSearchParams(location.search).get("relay") === "1";
}

const RELAY_BROKERS = ["wss://broker.emqx.io:8084/mqtt", "wss://test.mosquitto.org:8081"];

export class NetClient {
  role: NetRole = "solo";
  playerId = "";
  room: RoomSnapshot | null = null;
  connected = false;
  lastError = "";
  lobbyStatus = "";
  transport: NetTransport = "none";
  guestInput: InputState | null = null;
  guestInputs = new Map<string, InputState>();
  private ws: WebSocket | null = null;
  private handlers = new Set<Handler>();
  private pollTimer: number | null = null;
  private outbox: Record<string, unknown>[] = [];
  private peer: Peer | null = null;
  private hostConn: DataConnection | null = null;
  private guestConns = new Map<string, DataConnection>();
  private hostName = "Rebel Host";
  episodeId = "ep4";
  private guestName = "Rebel Pilot";
  private peerPlayers: LobbyPlayer[] = [];
  private mqtt: MqttClient | null = null;
  private relayCode = "";
  private relayWait: ((room: RoomSnapshot | null) => void) | null = null;
  private publishBusy = false;
  private lastPeerAt = 0;
  private lastBeatAt = 0;
  private seen = new Map<string, number>();
  snapHz = 0;
  snapBytes = 0;
  snapCount = 0;
  private snapWindow: number[] = [];

  on(handler: Handler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  private emit(msg: Record<string, unknown>): void {
    for (const h of this.handlers) h(msg);
  }

  takeGuestInput(): InputState | null {
    const input = this.guestInput;
    this.guestInput = null;
    return input;
  }

  takeGuestInputs(): { id: string; input: InputState }[] {
    const entries = [...this.guestInputs.entries()].map(([id, input]) => ({ id, input }));
    this.guestInputs.clear();
    this.guestInput = null;
    return entries;
  }

  localSlot(): number {
    const players = this.room?.players ?? [];
    const index = players.findIndex((p) => p.you || (p.id && p.id === this.playerId));
    return index < 0 ? 0 : index;
  }

  async connect(): Promise<boolean> {
    if (this.transport === "relay" && this.mqtt?.connected) return true;
    if (this.transport === "peer" && this.connected) return true;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return true;
    if (prefersRelay()) return this.startRelay();
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const url = `${proto}://${location.host}/ws`;
    try {
      await new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(url);
        const timer = window.setTimeout(() => {
          ws.close();
          reject(new Error("timeout"));
        }, 2500);
        ws.onopen = () => {
          window.clearTimeout(timer);
          this.ws = ws;
          this.connected = true;
          this.transport = "ws";
          resolve();
        };
        ws.onerror = () => {
          window.clearTimeout(timer);
          reject(new Error("ws"));
        };
        ws.onmessage = (ev) => this.handleRaw(String(ev.data));
        ws.onclose = () => {
          this.connected = false;
          this.ws = null;
        };
      });
      return true;
    } catch {
      this.connected = false;
      if (await this.startPollingFallback()) return true;
      return this.startPeer();
    }
  }

  private async startPollingFallback(): Promise<boolean> {
    try {
      const res = await fetch("/api/health");
      if (!res.ok) return false;
      const hello = await fetch("/api/poll", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ playerId: "", messages: [] }),
      });
      if (!hello.ok) return false;
      const data = (await hello.json()) as { playerId?: string; messages?: Record<string, unknown>[] };
      this.playerId = String(data.playerId ?? "");
      for (const msg of data.messages ?? []) this.handleRaw(JSON.stringify(msg));
      this.connected = true;
      this.transport = "poll";
      this.pollTimer = window.setInterval(() => void this.poll(), 120);
      return true;
    } catch {
      return false;
    }
  }

  private async startPeer(): Promise<boolean> {
    this.transport = "peer";
    this.connected = true;
    this.lobbyStatus = "Connecting co-op signaling…";
    return true;
  }

  private handleRaw(raw: string): void {
    try {
      const msg = JSON.parse(raw) as Record<string, unknown>;
      if (msg.type === "room" && msg.room) this.room = msg.room as RoomSnapshot;
      if (msg.type === "welcome") this.playerId = String(msg.playerId ?? "");
      if (msg.type === "error") this.lastError = String(msg.message ?? "Error");
      if (msg.type === "input" && msg.input) {
        this.guestInput = msg.input as InputState;
        const id = String(msg.playerId ?? "guest");
        this.guestInputs.set(id, msg.input as InputState);
      }
      this.emit(msg);
    } catch {
      /* ignore malformed */
    }
  }

  send(msg: Record<string, unknown>): void {
    if (this.transport === "relay") {
      if (this.role === "host") {
        if (msg.type === "pick" || msg.type === "start") this.handleHostMessage(msg, "host");
        if (msg.type === "snap" || msg.type === "start") this.publishRelay("out", msg);
      } else {
        this.publishRelay("in", msg);
      }
      return;
    }
    if (this.transport === "peer") {
      this.sendPeer(msg);
      return;
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
      return;
    }
    this.outbox.push(msg);
  }

  private sendPeer(msg: Record<string, unknown>): void {
    if (this.role === "guest" && this.hostConn?.open) {
      this.hostConn.send(msg);
      return;
    }
    if (this.role === "host") {
      if (msg.type === "pick" || msg.type === "start") this.handleHostMessage(msg, "host");
      const raw = msg;
      for (const conn of this.guestConns.values()) {
        if (conn.open) conn.send(raw);
      }
    }
  }

  private async poll(): Promise<void> {
    const batch = this.outbox.splice(0, this.outbox.length);
    try {
      const res = await fetch("/api/poll", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ playerId: this.playerId, messages: batch }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { messages?: Record<string, unknown>[] };
      for (const msg of data.messages ?? []) this.handleRaw(JSON.stringify(msg));
    } catch {
      /* solo fallback stays quiet */
    }
  }

  async createRoom(name: string, episodeId = "ep4"): Promise<boolean> {
    this.episodeId = episodeId === "ep6" ? "ep6" : episodeId === "ep5" ? "ep5" : "ep4";
    const ok = await this.connect();
    if (!ok) {
      this.lastError = "Co-op is offline. Solo play still works.";
      return false;
    }
    this.role = "host";
    this.hostName = name;
    if (this.transport === "relay") return this.hostRelayRoom();
    if (this.transport === "peer") return this.hostPeerRoom();
    this.send({ type: "create", name });
    return true;
  }

  async joinRoom(code: string, name: string): Promise<boolean> {
    const ok = await this.connect();
    if (!ok) {
      this.lastError = "Co-op is offline. Solo play still works.";
      return false;
    }
    this.role = "guest";
    this.guestName = name;
    const clean = cleanRoomCode(code);
    if (this.transport === "relay") return this.joinRelayRoom(clean);
    if (this.transport === "peer") return this.joinPeerRoom(clean);
    this.send({ type: "join", code: clean, name });
    return true;
  }

  private startRelay(): Promise<boolean> {
    this.transport = "relay";
    this.connected = true;
    this.lobbyStatus = "Connecting co-op relay…";
    return Promise.resolve(true);
  }

  private connectBroker(): Promise<MqttClient> {
    return new Promise((resolve, reject) => {
      const tryBroker = (index: number) => {
        if (index >= RELAY_BROKERS.length) {
          reject(new Error("relay unavailable"));
          return;
        }
        const client = mqtt.connect(RELAY_BROKERS[index]!, {
          clientId: `sws-${Math.random().toString(36).slice(2, 10)}`,
          clean: true,
          reconnectPeriod: 2000,
          connectTimeout: 6000,
        });
        const timer = window.setTimeout(() => {
          client.end(true);
          tryBroker(index + 1);
        }, 6500);
        client.on("connect", () => {
          window.clearTimeout(timer);
          resolve(client);
        });
        client.on("error", () => {
          window.clearTimeout(timer);
          client.end(true);
          tryBroker(index + 1);
        });
      };
      tryBroker(0);
    });
  }

  private relayTopic(kind: "in" | "out"): string {
    return `sws-saga-v4/${this.relayCode}/${kind}`;
  }

  private closeMqtt(): void {
    if (!this.mqtt) return;
    this.mqtt.removeAllListeners();
    this.mqtt.end(true);
    this.mqtt = null;
  }

  private publishRelay(kind: "in" | "out", msg: Record<string, unknown>): boolean {
    if (!this.mqtt?.connected) return false;
    if (msg.type === "snap" && this.publishBusy) return false;
    const raw = JSON.stringify({ from: this.playerId, msg });
    if (msg.type === "snap") {
      this.publishBusy = true;
      this.snapBytes = raw.length;
      const now = performance.now();
      this.snapWindow.push(now);
      this.snapWindow = this.snapWindow.filter((t) => now - t < 1000);
      this.snapHz = this.snapWindow.length;
      this.snapCount += 1;
    }
    this.mqtt.publish(this.relayTopic(kind), raw, { qos: 0 }, () => {
      if (msg.type === "snap") this.publishBusy = false;
    });
    return true;
  }

  tick(now = performance.now()): void {
    if (this.role === "solo" || this.transport !== "relay") return;
    if (now - this.lastBeatAt > 2000) {
      this.lastBeatAt = now;
      this.publishRelay(this.role === "host" ? "out" : "in", { type: "beat" });
    }
    if (this.role === "guest" && this.lastPeerAt > 0 && now - this.lastPeerAt > 8000) {
      this.disconnect();
      this.emit({ type: "error", message: "Host disconnected." });
      return;
    }
    if (this.role === "host") {
      const before = this.peerPlayers.length;
      this.peerPlayers = this.peerPlayers.filter((p) => p.host || !p.id || now - (this.seen.get(p.id) ?? now) < 8000);
      if (this.peerPlayers.length !== before) {
        this.lastError = "A partner disconnected.";
        if (this.room) this.room = { ...this.room, players: this.peerPlayers };
        this.emit({ type: "room", room: this.room });
        const view = this.roomView("host");
        if (view) this.publishRelay("out", { type: "room", room: view });
      }
    }
  }

  sendSnapshot(msg: Record<string, unknown>): boolean {
    const before = this.snapCount;
    if (this.transport === "relay") {
      const ok = this.publishRelay(this.role === "host" ? "out" : "in", msg);
      return ok;
    }
    this.send(msg);
    this.snapCount += 1;
    const now = performance.now();
    this.snapWindow.push(now);
    this.snapWindow = this.snapWindow.filter((t) => now - t < 1000);
    this.snapHz = this.snapWindow.length;
    this.snapBytes = JSON.stringify(msg).length;
    return this.snapCount > before;
  }

  private async hostRelayRoom(): Promise<boolean> {
    this.closeMqtt();
    try {
      this.mqtt = await this.connectBroker();
    } catch {
      this.lastError = "Could not reach the co-op relay. Check your connection and try again.";
      return false;
    }
    const code = makeCode();
    this.relayCode = code;
    this.playerId = "host";
    this.peerPlayers = [{ id: "host", name: this.hostName, characterId: "luke", ready: true, host: true, you: true }];
    this.room = { code, players: this.peerPlayers, started: false, act: 1, episodeId: this.episodeId, freePlay: false };
    this.lobbyStatus = this.lobbyLine();
    await new Promise<void>((resolve, reject) => {
      this.mqtt!.subscribe(this.relayTopic("in"), (err) => (err ? reject(err) : resolve()));
    });
    this.mqtt.on("message", (_topic, payload) => this.onRelayMessage(payload));
    this.emit({ type: "welcome", playerId: "host" });
    this.emit({ type: "room", room: this.roomView("host") });
    this.publishRelay("out", { type: "room", room: this.roomView("host") });
    return true;
  }

  private async joinRelayRoom(code: string): Promise<boolean> {
    const clean = cleanRoomCode(code);
    this.closeMqtt();
    try {
      this.mqtt = await this.connectBroker();
    } catch {
      this.lastError = "Could not reach the co-op relay. Check your connection and try again.";
      return false;
    }
    this.relayCode = clean;
    this.playerId = `g-${Math.random().toString(36).slice(2, 10)}`;
    await new Promise<void>((resolve, reject) => {
      this.mqtt!.subscribe(this.relayTopic("out"), (err) => (err ? reject(err) : resolve()));
    });
    this.mqtt.on("message", (_topic, payload) => this.onRelayMessage(payload));
    const room = await new Promise<RoomSnapshot | null>((resolve) => {
      this.relayWait = resolve;
      this.publishRelay("in", { type: "join", code: clean, name: this.guestName, playerId: this.playerId });
      window.setTimeout(() => {
        if (this.relayWait) {
          this.relayWait = null;
          resolve(null);
        }
      }, 5000);
    });
    if (!room) {
      this.lastError = "Room not found. Check the 4-letter code and try again.";
      return false;
    }
    this.room = room;
    this.lobbyStatus = `Room online · Players (${room.players.length}/3)`;
    this.emit({ type: "welcome", playerId: this.playerId });
    this.emit({ type: "room", room });
    return true;
  }

  private onRelayMessage(payload: Uint8Array | string): void {
    let parsed: { from?: string; msg?: Record<string, unknown> };
    try {
      parsed = JSON.parse(String(payload)) as { from?: string; msg?: Record<string, unknown> };
    } catch {
      return;
    }
    const msg = parsed.msg;
    const from = String(parsed.from ?? "");
    if (!msg) return;
    if (from && from !== this.playerId) {
      this.lastPeerAt = performance.now();
      this.seen.set(from, this.lastPeerAt);
    }
    if (msg.type === "beat") return;
    if (this.role === "host") {
      if (msg.type === "join") {
        if (this.peerPlayers.length >= MAX_COOP_PLAYERS && !this.peerPlayers.some((p) => p.id === from)) {
          this.publishRelay("out", { type: "error", message: "Room is full (max 3 players).", to: from });
          return;
        }
        if (!this.peerPlayers.some((p) => p.id === from)) {
          this.peerPlayers.push({
            id: from,
            name: String(msg.name ?? "Rebel Pilot").slice(0, 24),
            characterId: "han",
            ready: true,
            host: false,
          });
        }
        this.publishRoom();
        return;
      }
      if (msg.type === "ping") {
        this.publishRelay("out", { type: "room", room: this.roomView(from) });
        return;
      }
      this.handleHostMessage(msg, from);
      return;
    }
    if (msg.to && msg.to !== this.playerId) return;
    if (msg.type === "room" && msg.room) {
      const room = msg.room as RoomSnapshot;
      const mine = {
        ...room,
        players: room.players.map((p) => ({ ...p, you: p.id === this.playerId })),
      };
      this.room = mine;
      if (this.relayWait) {
        const done = this.relayWait;
        this.relayWait = null;
        done(mine);
      }
    }
    this.handlePeerData(msg);
  }

  private roomView(recipientId: string): RoomSnapshot {
    const code = this.room?.code ?? "----";
    return {
      code,
      started: this.room?.started ?? false,
      act: 1,
      episodeId: this.episodeId,
      freePlay: false,
      players: this.peerPlayers.map((p) => ({ ...p, you: p.id === recipientId })),
    };
  }

  private lobbyLine(): string {
    const n = this.peerPlayers.length;
    if (n >= MAX_COOP_PLAYERS) return `Room online · Players (${n}/${MAX_COOP_PLAYERS})`;
    return `Room online · Waiting for players (${n}/${MAX_COOP_PLAYERS})`;
  }

  private publishRoom(): void {
    if (!this.room) return;
    const hostView = this.roomView("host");
    this.room = hostView;
    this.lobbyStatus = this.lobbyLine();
    this.emit({ type: "room", room: hostView });
    for (const [id, conn] of this.guestConns.entries()) {
      if (conn.open) conn.send({ type: "room", room: this.roomView(id) });
    }
    if (this.transport === "relay") this.publishRelay("out", { type: "room", room: hostView });
  }

  private async hostPeerRoom(): Promise<boolean> {
    for (let attempt = 0; attempt < 8; attempt++) {
      const code = makeCode();
      try {
        await this.openPeer(peerRoomId(code));
        this.peerPlayers = [{ id: "host", name: this.hostName, characterId: "luke", ready: true, host: true, you: true }];
        this.room = {
          code,
          players: this.peerPlayers,
          started: false,
          act: 1,
          episodeId: this.episodeId,
          freePlay: false,
        };
        this.lobbyStatus = this.lobbyLine();
        this.peer?.on("connection", (conn) => this.acceptGuest(conn));
        this.peer?.on("disconnected", () => {
          if (this.peer && !this.peer.destroyed) this.peer.reconnect();
        });
        this.emit({ type: "welcome", playerId: "host" });
        this.emit({ type: "room", room: this.roomView("host") });
        return true;
      } catch (err) {
        this.peer?.destroy();
        this.peer = null;
        const message = err instanceof Error ? err.message : "";
        if (!/taken|unavailable-id|ID is taken/i.test(message) && attempt === 0) {
          this.lastError = "Could not reach co-op signaling. Check your connection and try again.";
          this.lobbyStatus = this.lastError;
          return false;
        }
      }
    }
    this.lastError = "Could not create a co-op room. Try again.";
    return false;
  }

  private async joinPeerRoom(code: string): Promise<boolean> {
    const clean = cleanRoomCode(code);
    try {
      await this.openPeer();
    } catch {
      this.lastError = "Could not reach co-op signaling. Check your connection and try again.";
      return false;
    }
    return await new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (ok: boolean, error = "") => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (!ok) this.lastError = error;
        resolve(ok);
      };
      const conn = this.peer!.connect(peerRoomId(clean), { reliable: true, serialization: "json" });
      const timer = window.setTimeout(() => {
        finish(false, "Could not connect to host (network/firewall). Try same Wi-Fi or host from the other device.");
      }, 14000);
      this.peer!.on("error", (err) => {
        const type = String((err as { type?: string }).type ?? "");
        if (type === "peer-unavailable") finish(false, "Room not found. Check the 4-letter code and try again.");
      });
      conn.on("open", () => {
        this.hostConn = conn;
        conn.send({ type: "join", code: clean, name: this.guestName });
        this.lobbyStatus = "Joined room. Waiting for host…";
        finish(true);
      });
      conn.on("data", (data) => this.handlePeerData(data));
      conn.on("close", () => {
        this.lastError = "Host disconnected.";
        this.emit({ type: "error", message: this.lastError });
      });
      conn.on("error", () => {
        finish(false, "Could not connect to host (network/firewall). Try same Wi-Fi or host from the other device.");
      });
    });
  }

  private openPeer(id?: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const peer = id ? new Peer(id, PEER_OPTIONS) : new Peer(PEER_OPTIONS);
      this.peer = peer;
      const timer = window.setTimeout(() => reject(new Error("PeerJS signaling timed out")), 8000);
      peer.on("open", () => {
        window.clearTimeout(timer);
        this.playerId = peer.id;
        resolve();
      });
      peer.on("error", (err) => {
        window.clearTimeout(timer);
        reject(err);
      });
    });
  }

  private acceptGuest(conn: DataConnection): void {
    conn.on("open", () => {
      this.guestConns.set(conn.peer, conn);
    });
    conn.on("data", (data) => this.handleHostData(conn, data));
    conn.on("close", () => {
      this.guestConns.delete(conn.peer);
      this.peerPlayers = this.peerPlayers.filter((p) => p.id !== conn.peer);
      this.guestInputs.delete(conn.peer);
      this.publishRoom();
    });
  }

  private handleHostData(conn: DataConnection, data: unknown): void {
    if (!data || typeof data !== "object") return;
    const msg = data as Record<string, unknown>;
    if (msg.type === "join") {
      if (this.peerPlayers.length >= MAX_COOP_PLAYERS) {
        conn.send({ type: "error", message: "Room is full (max 3 players)." });
        return;
      }
      this.guestConns.set(conn.peer, conn);
      if (!this.peerPlayers.some((p) => p.id === conn.peer)) {
        this.peerPlayers.push({
          id: conn.peer,
          name: String(msg.name ?? "Rebel Pilot").slice(0, 24),
          characterId: "han",
          ready: true,
          host: false,
        });
      }
      conn.send({ type: "welcome", playerId: conn.peer });
      this.publishRoom();
      return;
    }
    this.handleHostMessage(msg, conn.peer);
  }

  private handleHostMessage(msg: Record<string, unknown>, senderId: string): void {
    if (msg.type === "pick") {
      const target = this.peerPlayers.find((p) => p.id === senderId);
      if (target) target.characterId = String(msg.characterId ?? target.characterId);
      this.publishRoom();
      return;
    }
    if (msg.type === "start" && this.room) {
      this.room.started = true;
      for (const [id, conn] of this.guestConns.entries()) {
        if (conn.open) conn.send({ type: "start", room: this.roomView(id) });
      }
      this.emit({ type: "start", room: this.roomView("host") });
      return;
    }
    if (msg.type === "input" && msg.input) {
      this.guestInput = msg.input as InputState;
      this.guestInputs.set(senderId, msg.input as InputState);
      this.emit({ ...msg, playerId: senderId });
    }
  }

  private handlePeerData(data: unknown): void {
    if (!data || typeof data !== "object") return;
    const msg = data as Record<string, unknown>;
    if (msg.type === "room" && msg.room) {
      this.room = msg.room as RoomSnapshot;
      this.lobbyStatus = `Room online · Players (${this.room.players.length}/3)`;
    }
    if (msg.type === "error") this.lastError = String(msg.message ?? "Error");
    this.emit(msg);
  }

  disconnect(): void {
    this.role = "solo";
    this.room = null;
    this.lobbyStatus = "";
    this.guestInput = null;
    this.guestInputs.clear();
    if (this.pollTimer) window.clearInterval(this.pollTimer);
    this.pollTimer = null;
    this.ws?.close();
    this.ws = null;
    this.hostConn?.close();
    this.hostConn = null;
    for (const conn of this.guestConns.values()) conn.close();
    this.guestConns.clear();
    this.closeMqtt();
    this.publishBusy = false;
    this.lastPeerAt = 0;
    this.relayCode = "";
    this.peer?.destroy();
    this.peer = null;
    this.peerPlayers = [];
    this.connected = false;
    this.transport = "none";
  }
}

export const net = new NetClient();
