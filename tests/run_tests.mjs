// Shelf Dost automated tests.  Run: node tests/run_tests.mjs
// No network access to Nebius is needed: live-mode calls use a mock fetch.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { analyseShelf, validateObservations, LOSS_FACTORS } from "../lib/diff.mjs";
import { buildBrief, buildAllBriefs } from "../lib/briefs.mjs";
import { buildObservationRequest, parseModelJson, observeShelf, NEBIUS_MODEL } from "../lib/nebius.mjs";
import { server, loadScenario, runAnalysis } from "../server.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// Tests never use a real key, even if one is set in the environment or .env.
delete process.env.NEBIUS_API_KEY;
delete process.env.NEBIUS_PLATFORM;
delete process.env.SHELF_DOST_LOCAL_MOCK;
const results = [];
async function test(name, fn) {
  try { await fn(); results.push({ name, ok: true }); console.log("PASS  " + name); }
  catch (e) { results.push({ name, ok: false, error: e.message }); console.log("FAIL  " + name + "\n      " + e.message); }
}

const demo = (id) => { const s = loadScenario(id); return { s, out: runAnalysis(s, s.demoObservations.observations, { mode: "demo" }) }; };

// ---------- 1. Deterministic compliance math ----------
await test("compliance: perfect shelf scores 100% with no alerts", () => {
  const s = loadScenario("beverage-gap");
  const perfect = s.planogram.shelves.flatMap((r) => r.slots.map((p) => ({ shelf: r.shelf, slot: p.slot, sku: p.sku, facings: p.facings, priceTag: true })));
  const r = analyseShelf(s.planogram, s.stock, perfect);
  assert.equal(r.complianceScore, 100);
  assert.equal(r.fixList.length, 0);
  assert.equal(r.estimatedDailyLostSalesAud, 0);
});

await test("compliance: demo scenarios match hand-counted slot results", () => {
  // Each demo bay has 9 planned slots.
  assert.equal(demo("beverage-gap").out.result.compliantSlots, 6); // 3 slots wrong -> 6/9 = 66.7%
  assert.equal(demo("beverage-gap").out.result.complianceScore, 66.7);
  assert.equal(demo("diwali-endcap").out.result.compliantSlots, 5); // 5/9 = 55.6%
  assert.equal(demo("diwali-endcap").out.result.complianceScore, 55.6);
  assert.equal(demo("homewares-bay").out.result.compliantSlots, 4); // 4/9 = 44.4%
  assert.equal(demo("homewares-bay").out.result.complianceScore, 44.4);
});

await test("compliance: same inputs always give the same result (deterministic)", () => {
  const a = JSON.stringify(demo("diwali-endcap").out.result);
  const b = JSON.stringify(demo("diwali-endcap").out.result);
  assert.equal(a, b);
});

await test("compliance: alert types are detected correctly", () => {
  const c = demo("homewares-bay").out.result.alertCounts;
  assert.deepEqual(c, { out_of_stock: 1, low_facing: 1, misplaced: 1, price_tag_missing: 2, not_observed: 0 });
  const d = demo("diwali-endcap").out.result.alertCounts;
  assert.deepEqual(d, { out_of_stock: 2, low_facing: 1, misplaced: 1, price_tag_missing: 0, not_observed: 0 });
});

await test("validation: rejects bad shapes and cleans values", () => {
  const s = loadScenario("beverage-gap");
  assert.equal(validateObservations({ nope: 1 }, s.planogram).ok, false);
  const v = validateObservations([{ shelf: "1", slot: "1", sku: "", facings: 3, priceTag: "false" }], s.planogram);
  assert.equal(v.observations[0].sku, null);
  assert.equal(v.observations[0].facings, 0);
  assert.equal(v.observations[0].priceTag, false);
  // A null confidence must stay null, not become 0 and look low-confidence.
  const n = validateObservations([{ shelf: 1, slot: 1, sku: null, facings: 0, confidence: null }], s.planogram);
  assert.equal(n.observations[0].confidence, null);
  const missing = analyseShelf(s.planogram, s.stock, []).slots[0];
  assert.equal(missing.status, "not_observed");
  assert.ok(missing.plannedFacings >= 1);
  assert.deepEqual(missing.issues, ["not_observed"]);
});

// ---------- 2. Lost-sales ranking ----------
await test("lost sales: formula price x avg daily units x loss factor", () => {
  const { s, out } = demo("diwali-endcap");
  const p = Object.fromEntries(s.planogram.products.map((x) => [x.sku, x]));
  const mithai = p["DIW-MITHAI-500"];
  const oos = out.result.fixList.find((a) => a.type === "out_of_stock" && a.sku === "DIW-MITHAI-500");
  assert.equal(oos.lostSalesAud, Math.round(mithai.priceAud * mithai.avgDailyUnits * LOSS_FACTORS.out_of_stock * 100) / 100);
  const diya = p["DIW-DIYA-12"];
  const low = out.result.fixList.find((a) => a.type === "low_facing");
  assert.equal(low.lostSalesAud, Math.round(diya.priceAud * diya.avgDailyUnits * ((4 - 1) / 4) * LOSS_FACTORS.low_facing * 100) / 100);
});

await test("lost sales: fix list is sorted by revenue impact, ranks 1..n, total equals sum", () => {
  for (const id of ["beverage-gap", "diwali-endcap", "homewares-bay"]) {
    const r = demo(id).out.result;
    for (let i = 1; i < r.fixList.length; i++) assert.ok(r.fixList[i - 1].lostSalesAud >= r.fixList[i].lostSalesAud, id + " not sorted");
    r.fixList.forEach((a, i) => assert.equal(a.rank, i + 1));
    const sum = Math.round(r.fixList.reduce((t, a) => t + a.lostSalesAud, 0) * 100) / 100;
    assert.equal(r.estimatedDailyLostSalesAud, sum);
  }
  assert.equal(demo("beverage-gap").out.result.estimatedDailyLostSalesAud, 29.05);
  assert.equal(demo("diwali-endcap").out.result.estimatedDailyLostSalesAud, 306);
  assert.equal(demo("homewares-bay").out.result.estimatedDailyLostSalesAud, 177.9);
});

// ---------- 3. Backroom vs reorder ----------
await test("backroom vs reorder: restock when backroom > 0, reorder when 0", () => {
  const d = demo("diwali-endcap").out.result.fixList;
  assert.equal(d.find((a) => a.sku === "DIW-DIYA-12").actionCode, "restock_from_backroom");
  assert.equal(d.find((a) => a.sku === "DIW-MITHAI-500" && a.type === "out_of_stock").actionCode, "trigger_supplier_reorder");
  const b = demo("beverage-gap").out.result.fixList;
  assert.equal(b.find((a) => a.type === "low_facing").actionCode, "restock_from_backroom"); // cola: 24 in backroom
  assert.equal(b.find((a) => a.type === "misplaced").actionCode, "trigger_supplier_reorder"); // mango: 0 in backroom
  for (const a of [...d, ...b]) {
    if (a.actionCode === "restock_from_backroom") assert.ok(a.backroomUnits > 0);
    if (a.actionCode === "trigger_supplier_reorder") assert.equal(a.backroomUnits, 0);
    if (a.type === "price_tag_missing") assert.equal(a.actionCode, "replace_price_tag");
  }
});

// ---------- 4. Briefs ----------
await test("briefs: English, Hindi and Hinglish contain the same computed numbers", () => {
  for (const id of ["beverage-gap", "diwali-endcap", "homewares-bay"]) {
    const { out } = demo(id);
    const briefs = buildAllBriefs(out.result, out.scenario);
    for (const lang of ["en", "hi", "hinglish"]) {
      const t = briefs[lang];
      assert.ok(t.includes(out.result.complianceScore + "%"), `${id} ${lang} missing compliance`);
      assert.ok(t.includes("A$" + out.result.estimatedDailyLostSalesAud.toFixed(2)), `${id} ${lang} missing lost sales`);
      for (const a of out.result.fixList.slice(0, 5)) assert.ok(t.includes("A$" + a.lostSalesAud.toFixed(2)), `${id} ${lang} missing item amount`);
    }
    assert.ok(/[\u0900-\u097F]/.test(briefs.hi), "Hindi brief should use Devanagari");
    assert.ok(/backroom|supplier|Price tag/.test(briefs.hinglish), "Hinglish brief should use Roman Hindi/English mix");
  }
});

await test("briefs: no-issue shelf says nothing to fix", () => {
  const s = loadScenario("beverage-gap");
  const perfect = s.planogram.shelves.flatMap((r) => r.slots.map((p) => ({ shelf: r.shelf, slot: p.slot, sku: p.sku, facings: p.facings, priceTag: true })));
  const r = analyseShelf(s.planogram, s.stock, perfect);
  assert.ok(buildBrief(r, s.meta, "en").includes("nothing to fix"));
  assert.ok(buildBrief(r, s.meta, "hi").includes("कोई काम बाकी नहीं"));
});

// ---------- 5. Nebius direct API request (mocked) ----------
const PNG_1PX = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKMMAAAAFw==";

await test("nebius: request goes directly to Nebius Token Factory with Nemotron 3.5 Super VL and the image", () => {
  const s = loadScenario("beverage-gap");
  const req = buildObservationRequest({ apiKey: "test-key-not-real", imageDataUrl: PNG_1PX, planogram: s.planogram });
  assert.equal(req.url, "https://api.tokenfactory.nebius.com/v1/chat/completions");
  assert.ok(!/openrouter|together|huggingface|router/i.test(req.url));
  assert.equal(req.headers.Authorization, "Bearer test-key-not-real");
  assert.equal(req.body.model, "nvidia/Nemotron-3.5-Super-VL");
  assert.equal(NEBIUS_MODEL, "nvidia/Nemotron-3.5-Super-VL");
  const parts = req.body.messages[1].content;
  assert.equal(parts[1].type, "image_url");
  assert.equal(parts[1].image_url.url, PNG_1PX);
  assert.ok(parts[0].text.includes("BEV-COLA-125"));
  assert.equal(req.body.response_format.type, "json_object");
  assert.ok(req.body.max_tokens >= 8192, "leave room for reasoning tokens");
});

await test("nebius: missing key or non-image input is rejected before any call", () => {
  const s = loadScenario("beverage-gap");
  assert.throws(() => buildObservationRequest({ apiKey: "", imageDataUrl: PNG_1PX, planogram: s.planogram }));
  assert.throws(() => buildObservationRequest({ apiKey: "k", imageDataUrl: "data:image/svg+xml;base64,AAAA", planogram: s.planogram }));
});

await test("nebius: mocked response is parsed, including ```json fences", async () => {
  const s = loadScenario("diwali-endcap");
  const obs = s.demoObservations.observations;
  let captured;
  const mockFetch = async (url, init) => {
    captured = { url, init };
    return { ok: true, status: 200, json: async () => ({ model: "nvidia/Nemotron-3.5-Super-VL", usage: { prompt_tokens: 1200, completion_tokens: 300 }, choices: [{ message: { content: "```json\n" + JSON.stringify({ observations: obs }) + "\n```" } }] }) };
  };
  const out = await observeShelf({ apiKey: "mock", imageDataUrl: PNG_1PX, planogram: s.planogram, fetchImpl: mockFetch });
  assert.equal(captured.url, "https://api.tokenfactory.nebius.com/v1/chat/completions");
  assert.equal(JSON.parse(captured.init.body).model, "nvidia/Nemotron-3.5-Super-VL");
  const r = runAnalysis(s, out.parsed, { mode: "live" });
  assert.equal(r.result.complianceScore, 55.6);
  assert.deepEqual(parseModelJson('{"a":1}'), { a: 1 });
  assert.deepEqual(parseModelJson('thinking about {x}</think>{"a":2}'), { a: 2 });
});

await test("nebius: HTTP error from Nebius is reported clearly", async () => {
  const s = loadScenario("beverage-gap");
  const mockFetch = async () => ({ ok: false, status: 401, text: async () => "unauthorized" });
  await assert.rejects(() => observeShelf({ apiKey: "bad", imageDataUrl: PNG_1PX, planogram: s.planogram, fetchImpl: mockFetch }), /HTTP 401/);
  // A timeout is not sent again to the fallback host.
  let calls = 0;
  const timeoutFetch = async () => { calls++; throw Object.assign(new Error("aborted"), { name: "AbortError" }); };
  await assert.rejects(() => observeShelf({ apiKey: "k", imageDataUrl: PNG_1PX, planogram: s.planogram, fetchImpl: timeoutFetch }), /timed out/);
  assert.equal(calls, 1);
});

// ---------- 6. Live HTTP endpoints ----------
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;

await test("http: GET / returns 200 HTML", async () => {
  const r = await fetch(base + "/");
  assert.equal(r.status, 200);
  assert.ok((await r.text()).includes("Shelf Dost"));
});

await test("http: GET /api/health returns 200 and never exposes a key", async () => {
  const r = await fetch(base + "/api/health");
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.ok, true);
  assert.equal(typeof j.liveKeyConfigured, "boolean");
  assert.ok(!JSON.stringify(j).includes("Bearer"));
});

await test("http: GET /api/scenarios returns the 3 demo scenarios", async () => {
  const r = await fetch(base + "/api/scenarios");
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.deepEqual(j.map((s) => s.id), ["beverage-gap", "diwali-endcap", "homewares-bay"]);
});

await test("http: static shelf images (SVG + PNG) return 200", async () => {
  for (const id of ["beverage-gap", "diwali-endcap", "homewares-bay"]) {
    assert.equal((await fetch(`${base}/shelves/${id}.svg`)).status, 200);
    assert.equal((await fetch(`${base}/shelves/${id}.png`)).status, 200);
  }
  assert.equal((await fetch(base + "/app.js")).status, 200);
  assert.equal((await fetch(base + "/styles.css")).status, 200);
});

await test("http: POST /api/analyse/demo works for all 3 scenarios without a key", async () => {
  for (const id of ["beverage-gap", "diwali-endcap", "homewares-bay"]) {
    const r = await fetch(base + "/api/analyse/demo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scenarioId: id }) });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.source.mode, "demo");
    assert.ok(j.result.complianceScore >= 0 && j.result.complianceScore <= 100);
    assert.ok(j.briefs.en && j.briefs.hi && j.briefs.hinglish);
  }
});

await test("http: unknown scenario 404, path traversal blocked, live without key 400", async () => {
  assert.equal((await fetch(base + "/api/analyse/demo", { method: "POST", body: JSON.stringify({ scenarioId: "nope" }) })).status, 404);
  assert.equal((await fetch(base + "/../server.mjs")).status, 404);
  assert.equal((await fetch(base + "/shelves")).status, 404);
  assert.equal((await fetch(base + "/api/analyse/demo", { method: "POST", body: "null" })).status, 400);
  if (!process.env.NEBIUS_API_KEY) {
    const r = await fetch(base + "/api/analyse/live", { method: "POST", body: JSON.stringify({ scenarioId: "beverage-gap" }) });
    assert.equal(r.status, 400);
  }
});

await test("secrets: no API key is hardcoded in the source", () => {
  for (const f of ["server.mjs", "lib/nebius.mjs", "lib/diff.mjs", "lib/briefs.mjs", "public/app.js"]) {
    const t = readFileSync(path.join(ROOT, f), "utf8");
    assert.ok(!/Bearer\s+[A-Za-z0-9_\-\.]{20,}/.test(t), f + " looks like it contains a key");
    assert.ok(!/NEBIUS_API_KEY\s*=\s*["'][^"']+["']/.test(t), f + " assigns a key");
  }
  const app = readFileSync(path.join(ROOT, "public/app.js"), "utf8").replace(/\/\/.*$/gm, ""); // ignore comments
  assert.ok(!/localStorage|sessionStorage|document\.cookie/.test(app), "browser must not persist the session key");
});

// ======================= Polish & hardening tests (28 Dec 2026) =======================
import { estimateCostUsd, repairJson } from "../lib/nebius.mjs";
import { csvCell, fixListToCsv } from "../lib/csv.mjs";
import { validateCustomInput } from "../lib/custom.mjs";
import { spawn, spawnSync } from "node:child_process";

const noSleep = async () => {};
const okReply = (content, usage = { prompt_tokens: 1000, completion_tokens: 500 }) => ({
  ok: true, status: 200,
  json: async () => ({ model: "nvidia/Nemotron-3.5-Super-VL", usage, choices: [{ message: { content } }] }),
});
const errReply = (status) => ({ ok: false, status, text: async () => "mock error" });

// ---------- JSON extraction / repair ----------
await test("parse: markdown-fenced JSON with prose around it", () => {
  const out = parseModelJson('Here is the shelf audit:\n```json\n{"observations":[{"shelf":1,"slot":1,"sku":"X"}]}\n```\nLet me know if you need more.');
  assert.equal(out.observations[0].sku, "X");
});

await test("parse: prose before and after bare JSON, braces inside strings kept", () => {
  const out = parseModelJson('Result: {"observations":[{"shelf":2,"slot":3,"sku":"A{1}"}]} Thanks!');
  assert.equal(out.observations[0].sku, "A{1}");
  assert.equal(out.observations[0].slot, 3);
});

await test("parse: repairs trailing commas, smart quotes, Python literals, think blocks", () => {
  const out = parseModelJson('<think>counting facings</think>\n{“observations”: [{"shelf": 1, "slot": 1, "sku": None, "priceTag": False,},]}');
  assert.equal(out.observations[0].sku, null);
  assert.equal(out.observations[0].priceTag, false);
  assert.ok(repairJson('{"a":[1,2,],}').includes("[1,2]"));
});

await test("parse: closes mildly truncated JSON; rejects replies with no JSON", () => {
  const out = parseModelJson('{"observations":[{"shelf":1,"slot":1,"sku":"A"},{"shelf":1,"slot":2');
  assert.equal(out.observations.length, 2);
  assert.throws(() => parseModelJson("I cannot see the shelf."), /did not contain JSON/);
  assert.throws(() => parseModelJson(""), /empty/);
});

// ---------- Retry behaviour ----------
await test("retry: transient 503 then success = 2 attempts, retried flag set", async () => {
  const s = loadScenario("diwali-endcap");
  let calls = 0;
  const mock = async () => (++calls === 1 ? errReply(503) : okReply(JSON.stringify({ observations: s.demoObservations.observations })));
  const out = await observeShelf({ apiKey: "mock", imageDataUrl: PNG_1PX, planogram: s.planogram, fetchImpl: mock, sleepImpl: noSleep });
  assert.equal(calls, 2);
  assert.equal(out.telemetry.retried, true);
  assert.equal(out.telemetry.retryReason, "HTTP 503");
  assert.equal(runAnalysis(s, out.parsed, {}).result.complianceScore, 55.6);
});

await test("retry: 429 twice gives a clear rate-limit message after exactly one retry", async () => {
  const s = loadScenario("beverage-gap");
  let calls = 0;
  const mock = async () => { calls++; return errReply(429); };
  await assert.rejects(
    () => observeShelf({ apiKey: "mock", imageDataUrl: PNG_1PX, planogram: s.planogram, fetchImpl: mock, sleepImpl: noSleep }),
    (e) => e.status === 429 && /rate limit/i.test(e.message) && e.attempts === 2,
  );
  assert.equal(calls, 2);
});

await test("retry: malformed model output is retried once and can recover", async () => {
  const s = loadScenario("homewares-bay");
  let calls = 0;
  const mock = async () => (++calls === 1
    ? okReply("Sorry, I cannot produce that.", { prompt_tokens: 100, completion_tokens: 10 })
    : okReply("```json\n" + JSON.stringify({ observations: s.demoObservations.observations }) + "\n```", { prompt_tokens: 1000, completion_tokens: 400 }));
  const out = await observeShelf({ apiKey: "mock", imageDataUrl: PNG_1PX, planogram: s.planogram, fetchImpl: mock, sleepImpl: noSleep });
  assert.equal(calls, 2);
  assert.equal(out.telemetry.retryReason, "malformed model output");
  // tokens from both attempts are counted
  assert.equal(out.telemetry.promptTokens, 1100);
  assert.equal(out.telemetry.completionTokens, 410);
});

await test("retry: malformed twice fails with a clear message; 401 is not retried", async () => {
  const s = loadScenario("beverage-gap");
  let calls = 0;
  await assert.rejects(
    () => observeShelf({ apiKey: "mock", imageDataUrl: PNG_1PX, planogram: s.planogram, fetchImpl: async () => { calls++; return okReply("no json"); }, sleepImpl: noSleep }),
    /could not be read as shelf data, even after one retry/,
  );
  assert.equal(calls, 2);
  calls = 0;
  await assert.rejects(
    () => observeShelf({ apiKey: "bad", imageDataUrl: PNG_1PX, planogram: s.planogram, fetchImpl: async () => { calls++; return errReply(401); }, sleepImpl: noSleep }),
    /rejected the API key/,
  );
  assert.equal(calls, 1);
});

// ---------- Telemetry / cost ----------
await test("telemetry: cost = tokens x US$0.30/1M input + US$0.90/1M output", () => {
  assert.equal(estimateCostUsd({ prompt_tokens: 1_000_000, completion_tokens: 0 }), 0.3);
  assert.equal(estimateCostUsd({ prompt_tokens: 0, completion_tokens: 1_000_000 }), 0.9);
  assert.equal(estimateCostUsd({ prompt_tokens: 2000, completion_tokens: 500 }), 0.00105);
  assert.equal(estimateCostUsd(null), null);
});

await test("telemetry: live result reports model, endpoint, latency, tokens, cost", async () => {
  const s = loadScenario("beverage-gap");
  const mock = async () => okReply(JSON.stringify({ observations: s.demoObservations.observations }), { prompt_tokens: 1800, completion_tokens: 420 });
  const out = await observeShelf({ apiKey: "mock", imageDataUrl: PNG_1PX, planogram: s.planogram, fetchImpl: mock, sleepImpl: noSleep });
  const t = out.telemetry;
  assert.equal(t.model, "nvidia/Nemotron-3.5-Super-VL");
  assert.equal(t.endpoint, "https://api.tokenfactory.nebius.com/v1/chat/completions");
  assert.ok(Number.isFinite(t.latencyMs) && t.latencyMs >= 0);
  assert.equal(t.promptTokens, 1800);
  assert.equal(t.completionTokens, 420);
  assert.equal(t.estimatedCostUsd, Math.round((1800 * 0.3 + 420 * 0.9) / 1e6 * 1e6) / 1e6);
  assert.equal(t.attempts, 1);
  assert.equal(t.retried, false);
});

// ---------- CSV ----------
await test("csv: escaping of commas, quotes, newlines and formula injection", () => {
  assert.equal(csvCell("plain"), "plain");
  assert.equal(csvCell("a,b"), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell("line1\nline2"), '"line1\nline2"');
  assert.equal(csvCell("=SUM(A1)"), "'=SUM(A1)");
  assert.equal(csvCell(null), "");
  assert.equal(csvCell(12), "12");
});

await test("csv: fix list export has BOM, header, one row per fix in rank order, CRLF", () => {
  const { out } = demo("homewares-bay");
  const csv = fixListToCsv(out.result, { scenario: out.scenario });
  assert.ok(csv.startsWith("\uFEFF"));
  const lines = csv.slice(1).trim().split("\r\n");
  assert.ok(lines[0].startsWith("Rank,Shelf,Slot,Alert code,Alert"));
  assert.equal(lines.length, 1 + out.result.fixList.length + 4);
  out.result.fixList.forEach((a, i) => assert.ok(lines[i + 1].startsWith(`${a.rank},`), "row " + i));
  assert.ok(csv.includes("Everyday Homewares Bay"));
});

// ---------- Custom planogram validation ----------
await test("custom validation: scenario files are valid; invalid cases are rejected with messages", () => {
  const s = loadScenario("diwali-endcap");
  assert.equal(validateCustomInput({ planogram: s.planogram, stock: s.stock }).ok, true);
  const clone = (x) => JSON.parse(JSON.stringify(x));
  let p = clone(s.planogram); p.shelves[0].slots[0].sku = "NOPE";
  let v = validateCustomInput({ planogram: p, stock: s.stock });
  assert.equal(v.ok, false); assert.ok(v.errors.some((e) => /not in 'products'/.test(e)));
  p = clone(s.planogram); p.shelves[0].slots[0].facings = 0;
  assert.equal(validateCustomInput({ planogram: p, stock: s.stock }).ok, false);
  p = clone(s.planogram); p.products[0].priceAud = -1;
  assert.equal(validateCustomInput({ planogram: p, stock: s.stock }).ok, false);
  const st = clone(s.stock); st.stock[0].backroomUnits = -3;
  assert.equal(validateCustomInput({ planogram: s.planogram, stock: st }).ok, false);
  assert.equal(validateCustomInput({ planogram: "text", stock: s.stock }).ok, false);
  assert.equal(validateCustomInput({ planogram: s.planogram, stock: {} }).ok, false);
});

// ---------- HTTP: custom + CSV ----------
await test("http: POST /api/analyse/custom recalculates with edited stock (reorder -> restock)", async () => {
  const s = loadScenario("diwali-endcap");
  const stock = JSON.parse(JSON.stringify(s.stock));
  stock.stock.find((x) => x.sku === "DIW-MITHAI-500").backroomUnits = 12;
  const r = await fetch(base + "/api/analyse/custom", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scenarioId: "diwali-endcap", stock, observations: s.demoObservations.observations }) });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.source.custom, true);
  const mithai = j.result.fixList.find((a) => a.sku === "DIW-MITHAI-500" && a.type === "out_of_stock");
  assert.equal(mithai.actionCode, "restock_from_backroom");
  assert.ok(j.briefs.en && j.briefs.hi && j.briefs.hinglish);
});

await test("http: custom planogram change alters compliance; invalid custom returns 400 with details", async () => {
  const s = loadScenario("beverage-gap");
  const p = JSON.parse(JSON.stringify(s.planogram));
  p.shelves[0].slots[0].facings = 2; // cola observed 2 -> now matches plan
  const r = await fetch(base + "/api/analyse/custom", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scenarioId: "beverage-gap", planogram: p }) });
  const j = await r.json();
  assert.equal(r.status, 200);
  assert.equal(j.result.compliantSlots, 7);
  p.products[0].avgDailyUnits = "lots";
  const bad = await fetch(base + "/api/analyse/custom", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scenarioId: "beverage-gap", planogram: p }) });
  assert.equal(bad.status, 400);
  assert.ok((await bad.json()).details.length > 0);
});

await test("http: POST /api/export/csv returns downloadable CSV", async () => {
  const r = await fetch(base + "/api/export/csv", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scenarioId: "diwali-endcap" }) });
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type"), /text\/csv/);
  assert.match(r.headers.get("content-disposition"), /shelf-dost-fix-list-diwali-endcap\.csv/);
  const text = await r.text();
  assert.ok(text.includes("Mithai Gift Box 500g"));
  assert.equal((await fetch(base + "/api/export/csv", { method: "POST", body: JSON.stringify({ scenarioId: "nope" }) })).status, 404);
});

// ---------- Headless Chrome smoke ----------
await test("browser: headless Chrome smoke — demo, Hindi tab, custom edit, reset, CSV, no console errors", async () => {
  const chromePath = ["google-chrome", "chromium", "chromium-browser"].find((c) => spawnSync("which", [c]).status === 0);
  if (!chromePath) { console.log("      (Chrome not found: browser smoke skipped)"); return; }
  const port = 9300 + Math.floor(Math.random() * 500);
  const chrome = spawn(chromePath, ["--headless=new", "--no-sandbox", "--disable-gpu", `--remote-debugging-port=${port}`, "--window-size=1280,1600", "about:blank"], { stdio: "ignore" });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    let targets;
    for (let i = 0; i < 30 && !targets; i++) { await sleep(300); try { targets = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()); } catch {} }
    assert.ok(targets, "Chrome did not start");
    const page = targets.find((t) => t.type === "page");
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r) => (ws.onopen = r));
    let id = 0; const pending = new Map(); const problems = [];
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
      if (d.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(d.params.type)) problems.push("console." + d.params.type + ": " + d.params.args.map((a) => a.value ?? a.description).join(" "));
      if (d.method === "Runtime.exceptionThrown") problems.push("exception: " + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
      if (d.method === "Log.entryAdded" && d.params.entry.level === "error") problems.push("log: " + d.params.entry.text + " " + (d.params.entry.url || ""));
    };
    const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.text); return r.result?.result?.value; };
    await send("Runtime.enable"); await send("Log.enable"); await send("Page.enable");
    await send("Page.navigate", { url: base + "/" });
    await sleep(1500);
    assert.equal(await ev("document.querySelectorAll('.card').length"), 3);
    await ev("document.querySelectorAll('.card')[1].click(); document.getElementById('runBtn').click()");
    await sleep(1000);
    assert.equal(await ev("document.getElementById('kpiCompliance').textContent"), "55.6%");
    await ev("document.querySelector('.tab[data-lang=hi]').click()");
    assert.ok((await ev("document.getElementById('brief').textContent")).includes("शेल्फ ब्रीफ"));
    // keyboard focus visible on CSV button
    await ev("document.getElementById('csvBtn').focus()");
    assert.equal(await ev("document.activeElement.id"), "csvBtn");
    // custom edit: give mithai backroom stock
    await ev(`(() => { const t = document.getElementById('stockEditor'); const s = JSON.parse(t.value); s.stock.find(x => x.sku === 'DIW-MITHAI-500').backroomUnits = 12; t.value = JSON.stringify(s, null, 2); document.getElementById('editorPanel').open = true; document.getElementById('applyCustomBtn').click(); })()`);
    await sleep(800);
    assert.ok((await ev("document.getElementById('customStatus').textContent")).includes("Recalculated"));
    assert.ok((await ev("document.querySelector('#fixTable tbody').textContent")).includes("restock from backroom (12 on hand)"));
    // invalid JSON shows an error
    await ev(`document.getElementById('planoEditor').value = '{bad json'; document.getElementById('applyCustomBtn').click()`);
    await sleep(300);
    assert.equal(await ev("document.getElementById('customErrors').hidden"), false);
    // reset
    await ev("document.getElementById('resetCustomBtn').click()");
    await sleep(500);
    assert.ok((await ev("document.querySelector('#fixTable tbody').textContent")).includes("trigger supplier reorder (0 in backroom)"));
    // CSV via fetch inside the page
    const csvStatus = await ev(`fetch('/api/export/csv', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({scenarioId:'diwali-endcap'})}).then(r => r.status + ' ' + r.headers.get('content-type'))`);
    assert.match(csvStatus, /^200 text\/csv/);
    // Clicking another card must not mix that scenario into the result on screen.
    await ev("document.querySelectorAll('.card')[0].click()");
    assert.equal(await ev("currentRequestBody().scenarioId"), "diwali-endcap");
    // A custom recalculation after a live result keeps the live telemetry (simulated in the page only).
    await ev(`(() => { baseResult = { ...baseResult, source: { mode: 'live', label: 'simulated', model: 'sim-model', endpoint: 'sim', latencyMs: 1, telemetry: { model: 'sim-model', endpoint: 'sim', latencyMs: 1, attempts: 1 } } }; lastObservationMode = 'live'; document.getElementById('applyCustomBtn').click(); })()`);
    await sleep(800);
    assert.ok(!(await ev("document.getElementById('sourceLine').textContent")).includes("undefined"));
    assert.equal(await ev("document.getElementById('telemetry').hidden"), false);
    await ev("lastObservationMode = 'demo'");
    assert.deepEqual(problems, [], "browser console problems: " + problems.join(" | "));
    ws.close();
  } finally {
    chrome.kill();
  }
});

// ======================= Nebius AI Cloud option =======================
import { isAiCloudEndpoint, aiCloudBaseUrl, AI_CLOUD_PROFILES, consoleLink } from "../lib/ai-cloud.mjs";
import { getNebiusPlatform } from "../lib/nebius.mjs";
const CLOUD_URL = "https://port8000-example.tunnel.applications.us-central1.nebius.cloud";
async function withAiCloud(fn, baseUrl = CLOUD_URL) {
  process.env.NEBIUS_PLATFORM = "ai-cloud";
  if (baseUrl) process.env.NEBIUS_BASE_URL = baseUrl; else delete process.env.NEBIUS_BASE_URL;
  try { await fn(); } finally { delete process.env.NEBIUS_PLATFORM; delete process.env.NEBIUS_BASE_URL; }
}

await test("ai cloud: only Nebius AI Cloud endpoint addresses are accepted", () => {
  assert.equal(isAiCloudEndpoint(CLOUD_URL), true);
  assert.equal(isAiCloudEndpoint(CLOUD_URL.replace("https:", "http:")), false);
  assert.equal(isAiCloudEndpoint("https://openrouter.ai/api/v1"), false);
  assert.equal(isAiCloudEndpoint(CLOUD_URL + ".example.com"), false);
  assert.equal(isAiCloudEndpoint("https://api.tokenfactory.nebius.com/v1"), false);
  assert.equal(aiCloudBaseUrl(CLOUD_URL + "/"), CLOUD_URL + "/v1");
  assert.equal(aiCloudBaseUrl(CLOUD_URL + "/v1"), CLOUD_URL + "/v1");
});

await test("ai cloud: request goes to the endpoint with the served model name", () => withAiCloud(async () => {
  const s = loadScenario("beverage-gap");
  let seen;
  const mock = async (url, init) => { seen = { url, body: JSON.parse(init.body) }; return okReply(JSON.stringify({ observations: s.demoObservations.observations })); };
  const out = await observeShelf({ apiKey: "mock", imageDataUrl: PNG_1PX, planogram: s.planogram, fetchImpl: mock, sleepImpl: noSleep });
  assert.equal(seen.url, CLOUD_URL + "/v1/chat/completions");
  assert.equal(seen.body.model, "nemotron-3.5-super-vl");
  assert.equal(seen.body.max_tokens, 6144);
  assert.equal(out.telemetry.platform, "ai-cloud");
  assert.equal(out.telemetry.estimatedCostUsd, null);
  const health = await (await fetch(base + "/api/health")).json();
  assert.equal(health.platform.product, "Nebius AI Cloud");
}));

await test("ai cloud: refuses a missing or non-Nebius address and never falls back", async () => {
  const s = loadScenario("beverage-gap");
  let calls = 0;
  const down = async () => { calls++; throw new Error("network down"); };
  const run = () => observeShelf({ apiKey: "mock", imageDataUrl: PNG_1PX, planogram: s.planogram, fetchImpl: down, sleepImpl: noSleep });
  await withAiCloud(() => assert.rejects(run, /NEBIUS_BASE_URL/), "");
  await withAiCloud(() => assert.rejects(run, /nebius\.cloud/), "https://openrouter.ai/api/v1");
  assert.equal(calls, 0);
  await withAiCloud(() => assert.rejects(run, /Could not reach Nebius AI Cloud/));
  assert.equal(calls, 1);
  assert.equal(getNebiusPlatform().id, "token-factory");
});

await test("ai cloud: endpoint settings match the served model names", () => {
  for (const p of Object.values(AI_CLOUD_PROFILES)) {
    assert.ok(p.args.includes(p.checkpoint) && p.args.includes("--served-model-name " + p.servedName) && p.args.includes("--port 8000"));
    assert.ok(consoleLink(p).startsWith("https://console.nebius.com/serverless/endpoint/create?"));
  }
});

server.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} tests passed`);
process.exit(failed.length ? 1 : 0);
