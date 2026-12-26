export type NetRole = "solo" | "host" | "guest";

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

export class NetClient {
  role: NetRole = "solo";
  playerId = "";
  room: RoomSnapshot | null = null;
  connected = false;
  lastError = "";
  private ws: WebSocket | null = null;
  private handlers = new Set<Handler>();
  private pollTimer: number | null = null;
  private outbox: Record<string, unknown>[] = [];

  on(handler: Handler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  private emit(msg: Record<string, unknown>): void {
    for (const h of this.handlers) h(msg);
  }

  async connect(): Promise<boolean> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return true;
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
      return this.startPollingFallback();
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
      this.pollTimer = window.setInterval(() => void this.poll(), 120);
      return true;
    } catch {
      return false;
    }
  }

  private handleRaw(raw: string): void {
    try {
      const msg = JSON.parse(raw) as Record<string, unknown>;
      if (msg.type === "room" && msg.room) this.room = msg.room as RoomSnapshot;
      if (msg.type === "welcome") this.playerId = String(msg.playerId ?? "");
      if (msg.type === "error") this.lastError = String(msg.message ?? "Error");
      this.emit(msg);
    } catch {
      /* ignore malformed */
    }
  }

  send(msg: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
      return;
    }
    this.outbox.push(msg);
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

  async createRoom(name: string): Promise<boolean> {
    const ok = await this.connect();
    if (!ok) {
      this.lastError = "Co-op server is offline. Solo play still works.";
      return false;
    }
    this.role = "host";
    this.send({ type: "create", name });
    return true;
  }

  async joinRoom(code: string, name: string): Promise<boolean> {
    const ok = await this.connect();
    if (!ok) {
      this.lastError = "Co-op server is offline. Solo play still works.";
      return false;
    }
    this.role = "guest";
    this.send({ type: "join", code: code.toUpperCase(), name });
    return true;
  }

  disconnect(): void {
    this.role = "solo";
    this.room = null;
    if (this.pollTimer) window.clearInterval(this.pollTimer);
    this.pollTimer = null;
    this.ws?.close();
    this.ws = null;
    this.connected = false;
  }
}

export const net = new NetClient();
