import puppeteer from "puppeteer-core";

const BASE = "http://127.0.0.1:4173";
const errors = [];
function fail(msg) {
  errors.push(msg);
  console.error("FAIL", msg);
}

async function waitReady(page, pred, label, timeout = 25000) {
  const start = Date.now();
  let last = null;
  while (Date.now() - start < timeout) {
    try {
      last = await page.evaluate(pred);
      if (last) return last;
    } catch (err) {
      last = String(err);
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`${label} timed out: ${JSON.stringify(last)}`);
}

async function open(browser, viewport) {
  const page = await browser.newPage();
  await page.setViewport(viewport);
  const consoleErrors = [];
  page.on("pageerror", (err) => consoleErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  return { page, consoleErrors };
}

async function combatSample(page) {
  await page.evaluate(() => {
    const g = window.__saga.getGround();
    g.debugEnterStage(2);
  });
  await page.keyboard.down("Space");
  await waitReady(page, () => (window.__saga.perf()?.textures ?? 0) >= 6, "textures");
  await new Promise((r) => setTimeout(r, 1500));
  const first = await page.evaluate(() => window.__saga.perf());
  await new Promise((r) => setTimeout(r, 5200));
  const second = await page.evaluate(() => ({
    perf: window.__saga.perf(),
    meshes: window.__saga.meshStats(),
    hud: document.querySelector(".hud")?.textContent || "",
    menu: Boolean(document.querySelector('[data-action="game-menu"]')),
  }));
  await page.keyboard.up("Space");
  return { first, second };
}

async function runEpisode(browser, viewport, label, ep, act) {
  const { page, consoleErrors } = await open(browser, viewport);
  await page.goto(`${BASE}/?debug=1&perf=1&ep=${ep}&act=${act}`, { waitUntil: "domcontentloaded", timeout: 45000 });
  await waitReady(page, () => Boolean(window.__saga?.getGround?.() && document.querySelector(".hud")), `${label} ep${ep} hud`);
  const sample = await combatSample(page);
  if (sample.second.perf.calls <= 0) fail(`${label} ep${ep} no draw calls`);
  if (sample.second.perf.calls >= 80) fail(`${label} ep${ep} draw calls ${sample.second.perf.calls}`);
  const geoDrift = Math.abs(sample.second.perf.geometries - sample.first.geometries);
  const texDrift = Math.abs(sample.second.perf.textures - sample.first.textures);
  if (geoDrift > 2) fail(`${label} ep${ep} geometry leak ${sample.first.geometries} -> ${sample.second.perf.geometries}`);
  if (texDrift > 1) fail(`${label} ep${ep} texture leak ${sample.first.textures} -> ${sample.second.perf.textures}`);
  if (!sample.second.menu) fail(`${label} ep${ep} missing MENU`);
  await page.evaluate(() => document.querySelector('[data-action="game-menu"]')?.click());
  await waitReady(page, () => Boolean(document.querySelector("[data-pause]")), `${label} pause`);
  await page.evaluate(() => document.querySelector('[data-action="resume"]')?.click());
  const real = consoleErrors.filter((e) => !/favicon|React DevTools|swiftshader|GPU stall/i.test(e));
  if (real.length) fail(`${label} ep${ep} console ${real.slice(0, 5).join(" | ")}`);
  console.log("SAMPLE", label, `ep${ep}`, JSON.stringify({ first: sample.first, second: sample.second.perf, meshes: sample.second.meshes }));
  await page.close();
  return sample.second.perf;
}

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: "new",
  protocolTimeout: 60000,
  args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
});

try {
  const desktop = { width: 1280, height: 800 };
  const portrait = { width: 390, height: 844 };
  const landscape = { width: 844, height: 390 };
  await runEpisode(browser, desktop, "desktop", 6, 1);
  await runEpisode(browser, portrait, "portrait", 6, 1);
  await runEpisode(browser, landscape, "landscape", 6, 1);
  await runEpisode(browser, desktop, "desktop", 4, 1);
  await runEpisode(browser, desktop, "desktop", 5, 1);
  await runEpisode(browser, desktop, "desktop", 5, 3);
  await runEpisode(browser, desktop, "desktop", 6, 2);
  await runEpisode(browser, desktop, "desktop", 6, 3);

  const falconPage = await open(browser, desktop);
  await falconPage.page.goto(`${BASE}/?debug=1&perf=1&ep=6&act=3`, { waitUntil: "domcontentloaded", timeout: 45000 });
  await waitReady(falconPage.page, () => Boolean(window.__saga?.getGround?.()), "falcon act");
  await falconPage.page.evaluate(() => window.__saga.startFalcon());
  await waitReady(falconPage.page, () => Boolean(window.__saga?.getTrench?.() && document.querySelector(".trench-hud")), "falcon hud");
  await new Promise((r) => setTimeout(r, 1200));
  const falcon = await falconPage.page.evaluate(() => {
    const trench = window.__saga.getTrench();
    return { mode: trench?.mode, hud: document.querySelector(".trench-hud")?.textContent || "", perf: window.__saga.perf() };
  });
  if (falcon.mode !== "falcon" || !/REACTOR RUN/.test(falcon.hud)) fail(`falcon run ${JSON.stringify(falcon)}`);
  await falconPage.page.screenshot({ path: "/tmp/falcon-reactor.png" });
  console.log("FALCON", JSON.stringify(falcon.perf));
  await falconPage.page.close();

  const { page, consoleErrors } = await open(browser, desktop);
  await page.goto(`${BASE}/?debug=1&perf=1&ep=6&act=1`, { waitUntil: "domcontentloaded", timeout: 45000 });
  await waitReady(page, () => Boolean(window.__saga?.getGround?.()), "reuse boot");
  const reuse = await page.evaluate(() => {
    const saga = window.__saga;
    const snap = saga.groundSnap();
    saga.applyGroundSnap(snap);
    const a = saga.meshStats();
    saga.applyGroundSnap(saga.groundSnap());
    const b = saga.meshStats();
    return { a, b };
  });
  if (!reuse.a || !reuse.b) fail("mesh stats missing");
  console.log("REUSE", JSON.stringify(reuse));

  await page.goto(`${BASE}/?debug=1`, { waitUntil: "domcontentloaded", timeout: 45000 });
  await waitReady(page, () => Boolean(document.querySelector('[data-action="hub"]')), "title");
  await page.evaluate(() => document.querySelector('[data-action="hub"]')?.click());
  await waitReady(page, () => Boolean(document.querySelector('[data-action="mp"]') || document.body.innerText.includes("SAGA SELECT")), "hub");
  const hubScroll = await page.evaluate(() => {
    const screen = document.querySelector(".screen");
    return screen ? getComputedStyle(screen).overflowY : "";
  });
  if (hubScroll !== "auto" && hubScroll !== "scroll") fail(`saga select overflow ${hubScroll}`);

  await page.goto(`${BASE}/?debug=1`, { waitUntil: "domcontentloaded", timeout: 45000 });
  await waitReady(page, () => Boolean(document.querySelector('[data-action="mp"]')), "mp button");
  await page.evaluate(() => document.querySelector('[data-action="mp"]')?.click());
  const badge = await page.evaluate(() => document.querySelector(".build-badge")?.textContent || "");
  if (badge !== "v3.4") fail(`badge ${badge}`);
  await page.evaluate(() => document.querySelector('[data-action="host"]')?.click());
  await new Promise((r) => setTimeout(r, 4000));
  const hosted = await page.evaluate(() => ({
    role: window.__saga?.getRole?.() ?? null,
    text: document.body.innerText.slice(0, 240),
  }));
  console.log("HOST", JSON.stringify(hosted));
  if (hosted.text.includes("ROOM CODE") || hosted.role === "host") {
    await page.evaluate(() => document.querySelector('[data-action="mp-start"]')?.click());
    await new Promise((r) => setTimeout(r, 1500));
    const hz = [];
    for (let i = 0; i < 8; i++) {
      await new Promise((r) => setTimeout(r, 250));
      hz.push(await page.evaluate(() => window.__saga.perf().snapHz));
    }
    const maxHz = Math.max(...hz, 0);
    console.log("SNAP", hz.join(","));
    if (maxHz > 20) fail(`snapshot hz ${maxHz}`);
    await page.evaluate(() => {
      const saga = window.__saga;
      const ground = saga.getGround?.();
      if (ground) ground.won = true;
    });
    await new Promise((r) => setTimeout(r, 400));
  }
  await page.evaluate(() => document.querySelector('[data-action="hub"]')?.click());
  await new Promise((r) => setTimeout(r, 300));
  const role = await page.evaluate(() => window.__saga?.getRole?.() ?? "solo");
  if (role !== "solo") fail(`role after hub ${role}`);

  const real = consoleErrors.filter((e) => !/favicon|React DevTools|swiftshader|GPU stall/i.test(e));
  if (real.length) fail(`coop console ${real.slice(0, 5).join(" | ")}`);
  await page.close();
} finally {
  await browser.close();
}

if (errors.length) {
  console.error(JSON.stringify(errors, null, 2));
  process.exit(1);
}
console.log("perf verification passed");
