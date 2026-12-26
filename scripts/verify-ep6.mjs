import puppeteer from "puppeteer-core";

const BASE = process.env.SAGA_URL ?? "http://127.0.0.1:4173";
const ASSETS = [
  "art/sprites/luke_jedi.png",
  "art/sprites/wicket.png",
  "art/sprites/palpatine.png",
  "art/sprites/scout_trooper.png",
  "art/sprites/gamorrean.png",
  "art/portraits/luke_jedi.png",
  "art/portraits/wicket.png",
  "art/portraits/palpatine.png",
  "art/textures/tatooine_floor.png",
  "art/textures/tatooine_wall.png",
  "art/textures/endor_floor.png",
  "art/textures/endor_wall.png",
  "art/textures/throne_floor.png",
  "art/textures/throne_wall.png",
];

const errors = [];

function fail(msg) {
  errors.push(msg);
  console.error("FAIL", msg);
}

async function assets() {
  for (const path of ASSETS) {
    const res = await fetch(`${BASE}/${path}`);
    if (res.status !== 200) fail(`asset ${path} -> ${res.status}`);
  }
}

async function open(browser, viewport) {
  const page = await browser.newPage();
  await page.setViewport(viewport);
  const consoleErrors = [];
  page.on("pageerror", (err) => consoleErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("response", (res) => {
    if (res.status() >= 400) consoleErrors.push(`${res.status()} ${res.url()}`);
  });
  return { page, consoleErrors };
}

async function sagaSelectEpisode(page, ep) {
  await page.goto(`${BASE}/?debug=1`, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForSelector('[data-action="hub"]', { timeout: 8000 });
  await page.$eval('[data-action="hub"]', (el) => el.click());
  await page.waitForSelector(`[data-action="episode"][data-id="${ep}"]`, { timeout: 8000 });
  const playable = await page.$eval(`[data-action="episode"][data-id="${ep}"]`, (el) => el.textContent || "");
  if (!/PLAYABLE/.test(playable)) fail(`${ep} card not playable: ${playable}`);
  await page.$eval(`[data-action="episode"][data-id="${ep}"]`, (el) => el.click());
  await page.waitForSelector('[data-action="start-campaign"]', { timeout: 8000 });
  const brief = await page.$eval(".help", (el) => el.textContent || "");
  if (ep === "ep6" && !/Luke \(Jedi\)/.test(await page.content())) fail("brief missing Luke (Jedi)");
  if (ep === "ep6" && !/Tatooine/.test(brief)) fail(`brief copy ${brief}`);
  await page.$eval('[data-action="start-campaign"]', (el) => el.click());
  try {
    await waitFor(page, () => Boolean(document.querySelector(".hud") && window.__saga?.getGround?.()), "act hud");
  } catch (err) {
    const text = await page.evaluate(() => document.body.innerText.slice(0, 500)).catch(() => "evaluate failed");
    throw new Error(`HUD missing after start: ${text}`);
  }
}

async function waitFor(page, fn, label, timeout = 25000) {
  const start = Date.now();
  let last = null;
  while (Date.now() - start < timeout) {
    try {
      last = await page.evaluate(fn);
      if (last) return last;
    } catch (err) {
      last = String(err);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`${label} timed out: ${JSON.stringify(last)}`);
}

async function hudText(page) {
  return page.evaluate(() => document.querySelector(".hud, .trench-hud")?.textContent || "");
}

async function menuWorks(page) {
  await page.$eval('[data-action="game-menu"]', (el) => el.click());
  await waitFor(page, () => Boolean(document.querySelector("[data-pause]")), "pause menu");
  const text = await page.$eval("[data-pause]", (el) => el.textContent || "");
  await page.$eval('[data-action="resume"]', (el) => el.click());
  await waitFor(page, () => !document.querySelector("[data-pause]"), "resume");
  return text;
}

async function runViewport(browser, viewport, label) {
  const { page, consoleErrors } = await open(browser, viewport);
  await sagaSelectEpisode(page, "ep6");
  let hud = await hudText(page);
  if (!/TATOOINE/.test(hud)) fail(`${label} act 1 hud ${hud.slice(0, 160)}`);

  const slash = await page.evaluate(() => {
    const hit = window.__saga.slash();
    return { charId: hit?.charId ?? null, color: hit?.color ?? null, episode: window.__saga.getEpisode() };
  });
  if (slash.episode !== "ep6") fail(`${label} episode ${slash.episode}`);
  if (slash.charId !== "lukejedi") fail(`${label} lead ${slash.charId}`);
  if (slash.color !== "#5dff7a") fail(`${label} saber ${slash.color}`);

  const menu = await menuWorks(page);
  if (!/RESUME/i.test(menu) || !/SAGA SELECT/i.test(menu)) fail(`${label} menu ${menu}`);

  const boba = await page.evaluate(() => window.__saga.enterStage(3));
  if (!boba.includes("boba")) fail(`${label} boba gate ${boba.join(",")}`);

  await page.evaluate(() => window.__saga.startAct(2));
  await waitFor(page, () => Boolean(document.querySelector(".hud") && window.__saga?.getGround?.()), "hud");
  hud = await hudText(page);
  if (!/ENDOR/.test(hud)) fail(`${label} act 2 hud ${hud.slice(0, 160)}`);
  const squad = await page.evaluate(() => window.__saga.getGround().squad);
  if (!squad.includes("wicket")) fail(`${label} wicket missing ${squad}`);
  const wicketLead = await page.evaluate(() => window.__saga.getGround().hero().charId);
  if (wicketLead !== "wicket") fail(`${label} act 2 lead ${wicketLead}`);
  const atst = await page.evaluate(() => window.__saga.enterStage(3));
  if (!atst.includes("atst")) fail(`${label} atst gate ${atst.join(",")}`);

  await page.evaluate(() => window.__saga.startAct(3));
  await waitFor(page, () => Boolean(document.querySelector(".hud") && window.__saga?.getGround?.()), "hud");
  hud = await hudText(page);
  if (!/DEATH STAR II|THRONE/.test(hud)) fail(`${label} act 3 hud ${hud.slice(0, 160)}`);
  const pal = await page.evaluate(() => window.__saga.enterStage(2));
  if (!pal.includes("palpatine")) fail(`${label} palpatine ${pal.join(",")}`);

  await page.evaluate(() => window.__saga.startFalcon());
  await waitFor(page, () => Boolean(document.querySelector(".trench-hud") && window.__saga?.getTrench?.()), "falcon hud");
  const falconHud = await hudText(page);
  if (!/REACTOR RUN/.test(falconHud)) fail(`${label} falcon hud ${falconHud.slice(0, 180)}`);
  const won = await page.evaluate(() => {
    window.__saga.armCoreShot();
    const trench = window.__saga.getTrench();
    return { won: trench?.won, mode: trench?.mode, message: trench?.message, locked: trench?.locked };
  });
  if (!won.won || won.mode !== "falcon") fail(`${label} falcon win ${JSON.stringify(won)}`);

  await page.goto(`${BASE}/?debug=1&ep=4&act=1`, { waitUntil: "domcontentloaded", timeout: 45000 });
  await waitFor(page, () => Boolean(document.querySelector(".hud") && window.__saga?.getGround?.()), "hud");
  const ep4 = await page.evaluate(() => window.__saga.getEpisode());
  if (ep4 !== "ep4") fail(`${label} ep4 boot ${ep4}`);

  await page.goto(`${BASE}/?debug=1&ep=5&act=1`, { waitUntil: "domcontentloaded", timeout: 45000 });
  await waitFor(page, () => Boolean(document.querySelector(".hud") && window.__saga?.getGround?.()), "hud");
  const ep5 = await page.evaluate(() => window.__saga.getEpisode());
  if (ep5 !== "ep5") fail(`${label} ep5 boot ${ep5}`);

  const realErrors = consoleErrors.filter((e) => !/favicon|React DevTools/i.test(e));
  if (realErrors.length) fail(`${label} console ${realErrors.slice(0, 8).join(" | ")}`);
  console.log("OK", label);
  await page.close();
}

await assets();
const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: "new",
  protocolTimeout: 60000,
  args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
});
try {
  await runViewport(browser, { width: 1280, height: 800 }, "desktop");
  await runViewport(browser, { width: 390, height: 844 }, "portrait");
  await runViewport(browser, { width: 844, height: 390 }, "landscape");
} finally {
  await browser.close();
}

if (errors.length) {
  console.error(JSON.stringify(errors, null, 2));
  process.exit(1);
}
console.log("episode VI verification passed");
