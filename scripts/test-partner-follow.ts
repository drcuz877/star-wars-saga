class FakeAudioContext {
  state = "running";
  currentTime = 0;
  destination = {};
  createGain() {
    return { gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} };
  }
  createOscillator() {
    return { type: "sine", frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, start() {}, stop() {} };
  }
  resume() {
    return Promise.resolve();
  }
  createBuffer(_channels: number, length: number) {
    return { getChannelData: () => new Float32Array(length) };
  }
  createBufferSource() {
    return { buffer: null, connect() {}, start() {} };
  }
  createBiquadFilter() {
    return { type: "highpass", frequency: { value: 0 }, connect() {} };
  }
  get sampleRate() {
    return 44100;
  }
}

(globalThis as unknown as { AudioContext: typeof FakeAudioContext }).AudioContext = FakeAudioContext;

const { GroundMission } = await import("../src/game/ground.ts");

const idle = {
  moveX: 0,
  moveY: 0,
  aimX: 0,
  aimY: 0,
  firing: false,
  ability: null,
  swap: null,
  tabSwap: false,
  torpedo: false,
  mute: false,
  usingTouch: false,
};

function assert(cond: unknown, message: string): void {
  if (!cond) throw new Error(message);
}

function roomOf(x: number): number {
  if (x < 17) return 1;
  if (x < 35) return 2;
  return 3;
}

const game = new GroundMission(1, ["luke", "han", "leia", "r2"], "TEST", "TEST", "knight", false, "ep4");
const hero = () => game.actors.find((a) => a.id === `p${game.active}`)!;
const partner = () => game.actors.find((a) => a.id === `p${game.partner}`)!;

for (const enemy of game.actors) {
  if (enemy.team === "empire") {
    enemy.hp = 0;
    enemy.down = true;
  }
}
game.terminals[0]!.done = true;
game.terminals[0]!.progress = 100;

for (let i = 0; i < 20; i++) game.update(0.05, idle, 1280, 800);
assert(game.doorsOpen[0], "stage 1 door should open");

hero().x = 18.6;
hero().y = 12;
for (let i = 0; i < 8; i++) game.update(0.05, idle, 1280, 800);
assert(game.stage === 2, `expected stage 2, got ${game.stage}`);

partner().x = 8;
partner().y = 12;
const samples: { x: number; y: number }[] = [];
for (let i = 0; i < 50; i++) {
  game.update(0.05, idle, 1280, 800);
  samples.push({ x: partner().x, y: partner().y });
}

const caught = { x: partner().x, y: partner().y };
assert(roomOf(caught.x) === 2, `partner stayed in room ${roomOf(caught.x)} at ${caught.x.toFixed(2)},${caught.y.toFixed(2)}`);
assert(caught.x >= 19 && caught.x <= 33 && caught.y >= 3 && caught.y <= 20, `partner left stage 2 bounds at ${caught.x.toFixed(2)},${caught.y.toFixed(2)}`);
assert(!game.solid(partner().x, partner().y), "partner clipped into a wall");

const tail = samples.slice(-12);
const travel = tail.reduce((sum, p, i) => (i === 0 ? 0 : sum + Math.hypot(p.x - tail[i - 1]!.x, p.y - tail[i - 1]!.y)), 0);
assert(travel < 8, `partner oscillated after catch-up, travel ${travel.toFixed(2)}`);

game.setActive(2);
assert(roomOf(hero().x) === 2, "swapped hero stranded in prior room");
assert(roomOf(partner().x) === 2, "partner stranded after swap");
assert(!game.solid(hero().x, hero().y) && !game.solid(partner().x, partner().y), "swap placed a hero in a wall");

game.setActive(game.partner);
for (let i = 0; i < 30; i++) game.update(0.05, idle, 1280, 800);
assert(roomOf(partner().x) === 2 && roomOf(hero().x) === 2, "partner swap left someone behind");
assert(
  partner().x >= 19 && partner().x <= 33 && hero().x >= 19 && hero().x <= 33,
  `a hero remained outside stage 2 bounds hero=${hero().x.toFixed(2)} partner=${partner().x.toFixed(2)} stage=${game.stage}`,
);
assert(!game.solid(hero().x, hero().y) && !game.solid(partner().x, partner().y), "a hero clipped into a wall after swap");

const corridor = new GroundMission(2, ["lando", "leia", "chewie", "r2"], "TEST", "TEST", "knight", false, "ep5");
const cHero = () => corridor.actors.find((a) => a.id === `p${corridor.active}`)!;
const cPartner = () => corridor.actors.find((a) => a.id === `p${corridor.partner}`)!;
for (const enemy of corridor.actors) {
  if (enemy.team === "empire") {
    enemy.hp = 0;
    enemy.down = true;
  }
}
corridor.terminals[0]!.done = true;
corridor.terminals[0]!.progress = 100;
for (let i = 0; i < 20; i++) corridor.update(0.05, idle, 1280, 800);
assert(corridor.doorsOpen[0], "episode V stage 1 door should open");
cHero().x = 20.6;
cHero().y = 8.5;
for (let i = 0; i < 8; i++) corridor.update(0.05, idle, 1280, 800);
assert(corridor.stage === 2, `episode V expected stage 2, got ${corridor.stage}`);
cPartner().x = 8;
cPartner().y = 8.5;
for (let i = 0; i < 50; i++) corridor.update(0.05, idle, 1280, 800);
assert(cPartner().x >= 21 && cPartner().x <= 39, `episode V partner left stage 2 at ${cPartner().x.toFixed(2)}`);
corridor.setActive(2);
for (let i = 0; i < 30; i++) corridor.update(0.05, idle, 1280, 800);
assert(cHero().x >= 19.4 && cPartner().x >= 19.4, `episode V swap stranded a hero hero=${cHero().x.toFixed(2)} partner=${cPartner().x.toFixed(2)} stage=${corridor.stage}`);
assert(!corridor.solid(cHero().x, cHero().y) && !corridor.solid(cPartner().x, cPartner().y), "episode V swap clipped a hero");

const walker = new GroundMission(1, ["luke", "han", "leia", "r2"], "TEST", "TEST", "knight", false, "ep4");
const walkHero = () => walker.actors.find((a) => a.id === `p${walker.active}`)!;
for (const enemy of walker.actors) {
  if (enemy.team === "empire") {
    enemy.hp = 0;
    enemy.down = true;
  }
}
walker.terminals[0]!.done = true;
walker.terminals[0]!.progress = 100;
for (let i = 0; i < 16; i++) walker.update(0.05, idle, 1280, 800);
const walk = { ...idle, moveX: 1, moveY: 0 };
let lastX = walkHero().x;
let furthest = lastX;
for (let i = 0; i < 90; i++) {
  walker.update(0.05, walk, 1280, 800);
  const x = walkHero().x;
  if (x + 0.05 < lastX && x + 0.4 < furthest) {
    throw new Error(`player pulled backward from ${lastX.toFixed(2)} to ${x.toFixed(2)} at step ${i}`);
  }
  lastX = x;
  furthest = Math.max(furthest, x);
}
assert(walker.stage >= 2, `walker should reach stage 2, got ${walker.stage}`);
assert(walkHero().x > 18, `player did not keep forward progress, x=${walkHero().x.toFixed(2)}`);

const stranded = new GroundMission(1, ["luke", "han", "leia", "r2"], "TEST", "TEST", "knight", false, "ep4");
for (const enemy of stranded.actors) {
  if (enemy.team === "empire") {
    enemy.hp = 0;
    enemy.down = true;
  }
}
stranded.terminals[0]!.done = true;
stranded.terminals[0]!.progress = 100;
for (let i = 0; i < 16; i++) stranded.update(0.05, idle, 1280, 800);
const lead = stranded.actors.find((a) => a.id === "p0")!;
const lag = stranded.actors.find((a) => a.id === "p1")!;
lead.x = 22;
lead.y = 12;
stranded.doorsOpen[0] = true;
stranded.update(0.05, idle, 1280, 800);
lag.x = 8;
lag.y = 12;
const before = lead.x;
stranded.setActive(1);
assert(stranded.hero().x > 18, `swap handed control to a hero still behind at ${stranded.hero().x.toFixed(2)}`);
assert(lead.x + 0.2 >= before, "previous player hero was pulled backward by the swap");

console.log("partner follow regression passed", {
  stage: game.stage,
  hero: { x: hero().x, y: hero().y, room: roomOf(hero().x) },
  partner: { x: partner().x, y: partner().y, room: roomOf(partner().x) },
});
