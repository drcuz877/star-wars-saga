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

async function openClient() {
  const ws = new WebSocket(wsUrl);
  const welcome = once(ws, "welcome");
  await new Promise((res, rej) => {
    ws.on("open", res);
    ws.on("error", rej);
  });
  await welcome;
  return ws;
}

const health = await fetch(base + "/api/health").then((r) => r.json());
if (!health.ok) throw new Error("health failed");

const host = await openClient();
host.send(JSON.stringify({ type: "create", name: "Host" }));
const created = await once(host, "room");
const code = created.room.code;
if (!/^[A-Z0-9]{4}$/.test(code)) throw new Error("bad code " + code);

const padded = ` ${code.slice(0, 2).toLowerCase()} ${code.slice(2)} `;
const guest1 = await openClient();
guest1.send(JSON.stringify({ type: "join", code: padded, name: "Guest 1" }));
const joined1 = await once(guest1, "room");
if (joined1.room.players.length !== 2) throw new Error("guest 1 join failed");
if (!joined1.room.players.some((p) => p.you && !p.host)) throw new Error("guest 1 missing YOU");

const guest2 = await openClient();
guest2.send(JSON.stringify({ type: "join", code, name: "Guest 2" }));
const joined2 = await once(guest2, "room");
if (joined2.room.players.length !== 3) throw new Error("guest 2 join failed");
const guest2You = joined2.room.players.filter((p) => p.you);
if (guest2You.length !== 1 || guest2You[0].name !== "Guest 2") throw new Error("guest 2 YOU mismatch");

guest1.send(JSON.stringify({ type: "pick", characterId: "leia" }));
guest2.send(JSON.stringify({ type: "pick", characterId: "chewie" }));
await new Promise((r) => setTimeout(r, 200));
host.send(JSON.stringify({ type: "pick", characterId: "luke" }));
const picked = await once(host, "room");
const byName = Object.fromEntries(picked.room.players.map((p) => [p.name, p.characterId]));
if (byName["Guest 1"] !== "leia" || byName["Guest 2"] !== "chewie" || byName.Host !== "luke") {
  throw new Error("hero picks crossed players: " + JSON.stringify(byName));
}

const guest3 = await openClient();
guest3.send(JSON.stringify({ type: "join", code, name: "Guest 3" }));
const full = await once(guest3, "error");
if (!/full/i.test(String(full.message ?? ""))) throw new Error("4th player was not rejected");

host.close();
guest1.close();
guest2.close();
guest3.close();
console.log("room test ok", code, "sanitized", padded.trim());
