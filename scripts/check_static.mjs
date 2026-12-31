// Check the static build in headless Chrome, served under /shelf-dost/ like GitHub Pages.
//
//   node scripts/check_static.mjs
//
// Run node scripts/build_static.mjs first. Everything stays on this computer.
// Needs Node.js 22 or newer (for the built-in WebSocket) and Chrome or Chromium.
import http from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { readFileSync, existsSync, statSync, mkdtempSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

process.env.SHELF_DOST_IGNORE_ENV_FILE = "1";
delete process.env.NEBIUS_API_KEY;
const { server: appServer } = await import("../server.mjs");

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SITE = path.join(ROOT, "pages-site");
const PREFIX = "/shelf-dost/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (!existsSync(path.join(SITE, "index.html"))) { console.error("Run node scripts/build_static.mjs first."); process.exit(1); }

const results = [];
function check(name, ok, detail = "") {
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + name + (!ok && detail ? "\n      " + detail : ""));
}

// ---------- File checks ----------
const files = readdirSync(SITE, { recursive: true }).filter((f) => statSync(path.join(SITE, f)).isFile());
check("no .env, key files or Nebius client in the build", !files.some((f) => /\.env|\.key$|\.pem$|nebius\.mjs|load-env/.test(f)));
const text = files.map((f) => readFileSync(path.join(SITE, f), "utf8")).join("\n");
check("no API key value or Bearer token in the build", !/NEBIUS_API_KEY\s*=\s*\S|Bearer\s+[A-Za-z0-9_-]{10,}/.test(text));
check("diff logic is an exact copy of lib/", ["diff.mjs", "briefs.mjs", "csv.mjs", "custom.mjs"].every((f) => readFileSync(path.join(SITE, "lib", f), "utf8") === readFileSync(path.join(ROOT, "lib", f), "utf8")));
check("page script is an exact copy of public/app.js", readFileSync(path.join(SITE, "app.js"), "utf8") === readFileSync(path.join(ROOT, "public/app.js"), "utf8"));

// ---------- A tiny static host that only serves /shelf-dost/ ----------
const MIME = { ".html": "text/html; charset=utf-8", ".js": "application/javascript", ".mjs": "application/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
const misses = [];
const host = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const rel = p.startsWith(PREFIX) ? (p.slice(PREFIX.length) || "index.html") : null;
  const file = rel && path.join(SITE, rel);
  if (!file || !file.startsWith(SITE + path.sep) || !existsSync(file) || !statSync(file).isFile()) {
    misses.push(p); res.writeHead(404); return res.end("Not found");
  }
  res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
  res.end(readFileSync(file));
});
const listen = (s) => new Promise((r) => s.listen(0, "127.0.0.1", () => r("http://127.0.0.1:" + s.address().port)));
const origin = await listen(host);
const appOrigin = await listen(appServer);

// ---------- Headless Chrome ----------
const chromePath = ["google-chrome", "chromium", "chromium-browser"].find((c) => spawnSync("which", [c]).status === 0);
if (!chromePath || typeof WebSocket === "undefined") { console.error("Needs Chrome/Chromium and Node.js 22+."); process.exit(1); }
const profile = mkdtempSync(path.join(tmpdir(), "shelf-dost-static-"));
const debugPort = 9800 + Math.floor(Math.random() * 150);
const chrome = spawn(chromePath, ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + debugPort, "--user-data-dir=" + profile, "--window-size=1280,1000", "about:blank"], { stdio: "ignore" });

try {
  let targets;
  for (let i = 0; i < 40 && !targets; i++) { await sleep(250); try { targets = await fetch("http://127.0.0.1:" + debugPort + "/json").then((r) => r.json()); } catch {} }
  const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pending = new Map(); const problems = []; const requests = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
    if (d.method === "Runtime.exceptionThrown") problems.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
    if (d.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(d.params.type)) problems.push(d.params.args.map((a) => a.value ?? a.description).join(" "));
    if (d.method === "Log.entryAdded" && d.params.entry.level === "error") problems.push(d.params.entry.text);
    if (d.method === "Network.requestWillBeSent") requests.push(d.params.request.url);
  };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text);
    return r.result.result.value;
  };
  const textOf = (el) => ev("document.getElementById(" + JSON.stringify(el) + ").textContent");
  const click = async (sel) => { await ev("document.querySelector(" + JSON.stringify(sel) + ").click()"); await sleep(400); };
  for (const d of ["Runtime", "Log", "Page", "Network"]) await send(d + ".enable");
  await send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: profile });

  await send("Page.navigate", { url: origin + PREFIX });
  for (let i = 0; i < 30 && (await ev("document.querySelectorAll('.card').length")) !== 3; i++) await sleep(200);
  await sleep(300);
  check("three shelf cards load under /shelf-dost/", (await ev("document.querySelectorAll('.card').length")) === 3);
  check("stylesheet is applied", await ev("document.styleSheets.length === 1 && document.styleSheets[0].cssRules.length > 10"));
  check("shelf images load", await ev("[...document.querySelectorAll('.card img')].every((i) => i.complete && i.naturalWidth > 0)"));

  // Compare every demo result with the real server.
  const ids = ["beverage-gap", "diwali-endcap", "homewares-bay"];
  const same = async (route, body) => {
    const opts = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
    const a = await fetch(appOrigin + route, opts);
    const b = await ev(`fetch(${JSON.stringify(route)}, ${JSON.stringify(opts)}).then(async (r) => [r.status, await r.text()])`);
    const aText = (await a.text()).replaceAll('"/shelves/', '"shelves/');
    return a.status === b[0] && aText === b[1];
  };
  for (const [i, sid] of ids.entries()) {
    check(sid + ": demo result matches the server", await same("/api/analyse/demo", { scenarioId: sid }));
    check(sid + ": CSV matches the server", await same("/api/export/csv", { scenarioId: sid }));
    await ev("document.querySelectorAll('.card')[" + i + "].click()");
    await click("#runBtn");
    const want = ["66.7%", "55.6%", "44.4%"][i];
    check(sid + ": page shows " + want, (await textOf("kpiCompliance")) === want);
  }
  check("custom recalculation matches the server", await same("/api/analyse/custom", { scenarioId: "diwali-endcap" }));
  check("invalid custom input is rejected like the server", await same("/api/analyse/custom", { scenarioId: "diwali-endcap", planogram: {} }));

  await ev("document.querySelectorAll('.card')[1].click()");
  await click("#runBtn");
  await click(".tab[data-lang=hi]");
  check("Hindi brief", (await textOf("brief")).includes("शेल्फ ब्रीफ"));
  await click(".tab[data-lang=hinglish]");
  check("Hinglish brief", (await textOf("brief")).includes("mein se"));

  await ev("(() => { const t = document.getElementById('stockEditor'); const s = JSON.parse(t.value); s.stock.find((x) => x.sku === 'DIW-MITHAI-500').backroomUnits = 12; t.value = JSON.stringify(s); document.getElementById('editorPanel').open = true; })()");
  await click("#applyCustomBtn");
  check("custom stock edit recalculates", (await textOf("customStatus")).includes("Recalculated") && (await ev("document.querySelector('#fixTable tbody').textContent")).includes("restock from backroom (12 on hand)"));
  await click("#csvBtn");
  await sleep(600);
  const csv = readdirSync(profile).find((f) => f.endsWith(".csv"));
  check("CSV button downloads the edited fix list", Boolean(csv) && readFileSync(path.join(profile, csv), "utf8").includes("12 on hand"), csv || "no file");
  await click("#resetCustomBtn");
  check("reset restores the scenario", (await ev("document.querySelector('#fixTable tbody').textContent")).includes("trigger supplier reorder (0 in backroom)"));

  await click("input[name=mode][value=live]");
  check("Live mode explains it runs from the local server", await ev("(() => { const n = document.getElementById('staticLiveNote'); return n.offsetParent !== null && n.textContent.includes('local server'); })()"));
  check("no key or upload box is shown", await ev("document.getElementById('sessionKey').offsetParent === null && document.getElementById('photo').offsetParent === null"));
  await click("#runBtn");
  check("Analyse in Live mode shows the same explanation", (await textOf("error")).includes("local server"));
  check("previous demo result stays on screen", (await textOf("kpiCompliance")) === "55.6%");

  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await sleep(400);
  check("mobile width 390 has no horizontal overflow", (await ev("document.documentElement.scrollWidth")) <= 392);

  const outside = requests.filter((u) => !u.startsWith(origin + PREFIX) && !/^(data|blob|about):/.test(u));
  check("every request stays inside /shelf-dost/", outside.length === 0, outside.join(", "));
  check("no missing files", misses.length === 0, misses.join(", "));
  check("no browser errors", problems.length === 0, problems.join(" | "));
  ws.close();
} catch (e) {
  check("browser check finished", false, e.message);
} finally {
  chrome.kill();
  host.close(); appServer.close();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true });
}
const passed = results.filter(Boolean).length;
console.log("\n" + passed + "/" + results.length + " static checks passed");
process.exit(passed === results.length ? 0 : 1);
