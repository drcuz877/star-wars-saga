import { WebSocket } from "ws";

const base = process.env.BASE ?? "http://127.0.0.1:3000";
const wsUrl = base.replace("http", "ws") + "/ws";

function once(ws, type) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout waiting for " + type)), 4000);
    const onMsg = (raw) => {
      const msg = JSON.parse(String(raw));
      if (msg.type === type || (type === "room" && msg.type === "room")) {
        clearTimeout(t);
        ws.off("message", onMsg);
        resolve(msg);
      }
    };
    ws.on("message", onMsg);
  });
}

const health = await fetch(base + "/api/health").then((r) => r.json());
if (!health.ok) throw new Error("health failed");

const host = new WebSocket(wsUrl);
const hostWelcome = once(host, "welcome");
await new Promise((res, rej) => {
  host.on("open", res);
  host.on("error", rej);
});
await hostWelcome;
host.send(JSON.stringify({ type: "create", name: "Host" }));
const created = await once(host, "room");
const code = created.room.code;
if (!/^[A-Z0-9]{4}$/.test(code)) throw new Error("bad code " + code);

const guest = new WebSocket(wsUrl);
const guestWelcome = once(guest, "welcome");
await new Promise((res, rej) => {
  guest.on("open", res);
  guest.on("error", rej);
});
await guestWelcome;
guest.send(JSON.stringify({ type: "join", code, name: "Guest" }));
const joined = await once(guest, "room");
if (joined.room.players.length !== 2) throw new Error("join failed");

host.close();
guest.close();
console.log("room test ok", code);
