import mqtt from "mqtt";

const broker = process.env.RELAY ?? "wss://broker.emqx.io:8084/mqtt";
const code = "T" + Math.random().toString(36).slice(2, 5).toUpperCase().replace(/[^A-Z0-9]/g, "A").slice(0, 3);
const topicIn = `sws-saga-v4/${code}/in`;
const topicOut = `sws-saga-v4/${code}/out`;

function connect(id) {
  return new Promise((resolve, reject) => {
    const client = mqtt.connect(broker, { clientId: id, clean: true, connectTimeout: 8000, reconnectPeriod: 0 });
    const timer = setTimeout(() => reject(new Error("connect timeout " + id)), 9000);
    client.on("connect", () => {
      clearTimeout(timer);
      resolve(client);
    });
    client.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function waitFor(client, predicate, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout " + label)), 5000);
    const onMsg = (_topic, payload) => {
      const parsed = JSON.parse(String(payload));
      if (predicate(parsed)) {
        clearTimeout(timer);
        client.off("message", onMsg);
        resolve(parsed);
      }
    };
    client.on("message", onMsg);
  });
}

const players = [{ id: "host", name: "Host", characterId: "luke", ready: true, host: true }];

function roomFor(id) {
  return {
    code,
    started: false,
    act: 1,
    episodeId: "ep5",
    freePlay: false,
    players: players.map((p) => ({ ...p, you: p.id === id })),
  };
}

const host = await connect(`sws-test-host-${Date.now()}`);
await new Promise((resolve, reject) => host.subscribe(topicIn, (err) => (err ? reject(err) : resolve())));
host.on("message", (_topic, payload) => {
  const { from, msg } = JSON.parse(String(payload));
  if (msg.type === "join") {
    if (players.length >= 3 && !players.some((p) => p.id === from)) {
      host.publish(topicOut, JSON.stringify({ from: "host", msg: { type: "error", message: "Room is full (max 3 players).", to: from } }));
      return;
    }
    if (!players.some((p) => p.id === from)) {
      players.push({ id: from, name: msg.name, characterId: "han", ready: true, host: false });
    }
    host.publish(topicOut, JSON.stringify({ from: "host", msg: { type: "room", room: roomFor(from) } }));
  }
  if (msg.type === "pick") {
    const target = players.find((p) => p.id === from);
    if (target) target.characterId = msg.characterId;
    host.publish(topicOut, JSON.stringify({ from: "host", msg: { type: "room", room: roomFor(from) } }));
  }
  if (msg.type === "start") {
    host.publish(topicOut, JSON.stringify({ from: "host", msg: { type: "start" } }));
  }
  if (msg.type === "input") {
    host.publish(topicOut, JSON.stringify({ from: "host", msg: { type: "input-ack", playerId: from } }));
  }
});

async function join(name) {
  const id = `g-${name}-${Date.now()}`;
  const client = await connect(id);
  await new Promise((resolve, reject) => client.subscribe(topicOut, (err) => (err ? reject(err) : resolve())));
  const pending = waitFor(client, (parsed) => parsed.msg?.type === "room" || parsed.msg?.type === "error", name);
  client.publish(topicIn, JSON.stringify({ from: id, msg: { type: "join", name, playerId: id } }));
  const reply = await pending;
  return { client, id, reply };
}

const g1 = await join("Guest1");
if (g1.reply.msg.type !== "room" || g1.reply.msg.room.players.length !== 2) throw new Error("guest 1 join failed");
const g2 = await join("Guest2");
if (g2.reply.msg.type !== "room" || g2.reply.msg.room.players.length !== 3) throw new Error("guest 2 join failed");

g1.client.publish(topicIn, JSON.stringify({ from: g1.id, msg: { type: "pick", characterId: "leia" } }));
const pick1 = await waitFor(g1.client, (parsed) => parsed.msg?.room?.players?.some((p) => p.id === g1.id && p.characterId === "leia"), "pick1");
g2.client.publish(topicIn, JSON.stringify({ from: g2.id, msg: { type: "pick", characterId: "chewie" } }));
const pick2 = await waitFor(g2.client, (parsed) => parsed.msg?.room?.players?.some((p) => p.id === g2.id && p.characterId === "chewie"), "pick2");
if (!pick1 || !pick2) throw new Error("picks failed");

const g3 = await join("Guest3");
if (g3.reply.msg.type !== "error" || !/full/i.test(g3.reply.msg.message)) throw new Error("4th client was not rejected");

const started = waitFor(g1.client, (parsed) => parsed.msg?.type === "start", "start");
host.publish(topicIn, JSON.stringify({ from: "host", msg: { type: "start" } }));
await started;

const ack = waitFor(g1.client, (parsed) => parsed.msg?.type === "input-ack" && parsed.msg.playerId === g1.id, "input");
g1.client.publish(topicIn, JSON.stringify({ from: g1.id, msg: { type: "input", input: { moveX: 1 } } }));
await ack;

host.end(true);
g1.client.end(true);
g2.client.end(true);
g3.client.end(true);
console.log("relay test ok", code);
