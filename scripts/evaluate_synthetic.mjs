#!/usr/bin/env node
// Evaluate Shelf Dost live mode on the SYNTHETIC evaluation set in data/eval-synthetic/.
//
//   node scripts/evaluate_synthetic.mjs --check          # offline: validate the set and request bodies, no server call to Nebius
//   node scripts/evaluate_synthetic.mjs --mock           # full pipeline against a local mock Nebius (plumbing check only, NOT a model result)
//   node scripts/evaluate_synthetic.mjs                  # real: needs NEBIUS_API_KEY in the environment or ./.env
//
// Options: --report <path>  (default docs/eval-synthetic-report.json)
//
// For each synthetic image the script posts the prepared request body to POST /api/analyse/live,
// then compares the returned observations with the ground-truth labels slot by slot:
// SKU match, facings match, empty-slot (gap) detection, price-tag match, and the compliance
// score computed from the ground truth by the same deterministic diff engine.
// The images are synthetic drawings, not real photos. The API key is never printed or written.
import "./../lib/load-env.mjs";
import http from "node:http";
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { analyseShelf } from "../lib/diff.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SET = path.join(ROOT, "data", "eval-synthetic");
const args = process.argv.slice(2);
const MOCK = args.includes("--mock");
const CHECK = args.includes("--check");
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const REPORT = path.resolve(ROOT, opt("--report", "docs/eval-synthetic-report.json"));
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);

const manifest = readJson(path.join(SET, "manifest.json"));

// ---------- offline validation ----------
let problems = 0;
for (const item of manifest.items) {
  const gt = readJson(path.join(SET, item.groundTruth));
  const req = readJson(path.join(SET, item.requestBody));
  const png = readFileSync(path.join(SET, item.image));
  const ok = [];
  ok.push(["labelled synthetic", gt.synthetic === true && manifest.synthetic === true]);
  ok.push(["PNG signature", png.subarray(1, 4).toString() === "PNG"]);
  ok.push(["request scenarioId matches", req.scenarioId === item.scenarioId]);
  ok.push(["request image is the PNG as a data URL", req.imageDataUrl === "data:image/png;base64," + png.toString("base64")]);
  ok.push(["ground truth has " + item.slots + " slots", gt.slots.length === item.slots]);
  const obs = readJson(path.join(ROOT, "data", item.scenarioId + ".observations.json")).observations;
  const same = gt.slots.every((g) => { const o = obs.find((x) => x.shelf === g.shelf && x.slot === g.slot); return o && o.sku === g.sku && o.facings === g.facings && o.priceTag === g.priceTag; });
  ok.push(["ground truth equals data/" + item.scenarioId + ".observations.json", same]);
  for (const [name, pass] of ok) { if (!pass) problems++; console.log((pass ? "PASS  " : "FAIL  ") + item.scenarioId + ": " + name); }
}
if (CHECK) { console.log(problems ? problems + " problem(s)" : "Evaluation set OK (offline check, no Nebius call)."); process.exit(problems ? 1 : 0); }
if (problems) { console.error("Evaluation set has problems; fix before evaluating."); process.exit(1); }

const key = (process.env.NEBIUS_API_KEY || "").trim();
if (!MOCK && !key) {
  console.error("No NEBIUS_API_KEY found. Nothing was called. Use --mock for a plumbing check, or add the key to .env (never commit it).");
  process.exit(2);
}

function freePort() { return new Promise((res) => { const s = http.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); }); }
async function waitFor(url, ms = 15000) { const end = Date.now() + ms; while (Date.now() < end) { try { if ((await fetch(url)).ok) return true; } catch {} await sleep(150); } return false; }

// Mock Nebius: replies with the ground-truth labels, so this only proves the plumbing works.
function startMock() {
  const srv = http.createServer((req, res) => {
    let body = ""; req.on("data", (c) => { body += c; });
    req.on("end", () => {
      let parsed = {}; try { parsed = JSON.parse(body); } catch {}
      const text = JSON.stringify(parsed.messages || []);
      const item = manifest.items.find((it) => text.includes(readJson(path.join(SET, it.requestBody)).imageDataUrl.slice(40, 140)));
      const gt = item ? readJson(path.join(SET, item.groundTruth)).slots : [];
      const observations = gt.map((g) => ({ shelf: g.shelf, slot: g.slot, sku: g.sku, facings: g.facings, priceTag: g.priceTag, confidence: 0.9 }));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ model: parsed.model, choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify({ observations }) }, finish_reason: "stop" }], usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 } }));
    });
  });
  return srv;
}

const children = [];
try {
  const env = { ...process.env };
  if (MOCK) {
    const mock = startMock();
    await new Promise((r) => mock.listen(0, "127.0.0.1", r));
    children.push(mock);
    env.NEBIUS_BASE_URL = "http://127.0.0.1:" + mock.address().port + "/v1";
    env.NEBIUS_API_KEY = "mock-key-not-a-secret";
  }
  const port = await freePort();
  const server = spawn(process.execPath, ["server.mjs"], { cwd: ROOT, env: { ...env, PORT: String(port), HOST: "127.0.0.1" }, stdio: "ignore" });
  children.push(server);
  const base = "http://127.0.0.1:" + port;
  if (!(await waitFor(base + "/api/health"))) throw new Error("Shelf Dost server did not start");

  const totals = { slots: 0, skuMatch: 0, facingsMatch: 0, priceTagMatch: 0, gapsTruth: 0, gapsFound: 0, gapsPredicted: 0, jsonValid: 0, calls: 0 };
  const perImage = [];
  for (const item of manifest.items) {
    const gt = readJson(path.join(SET, item.groundTruth));
    const body = readFileSync(path.join(SET, item.requestBody), "utf8");
    const res = await fetch(base + "/api/analyse/live", { method: "POST", headers: { "Content-Type": "application/json" }, body });
    const payload = await res.json().catch(() => ({}));
    totals.calls++;
    const row = { scenarioId: item.scenarioId, synthetic: true, httpStatus: res.status };
    if (res.status !== 200 || !Array.isArray(payload.observations)) {
      row.error = String(payload.error || "no observations").slice(0, 300);
      perImage.push(row); console.log("FAIL  " + item.scenarioId + ": HTTP " + res.status + " " + row.error);
      continue;
    }
    totals.jsonValid++;
    let skuMatch = 0, facingsMatch = 0, priceTagMatch = 0, gapsTruth = 0, gapsFound = 0, gapsPredicted = 0;
    const misses = [];
    for (const g of gt.slots) {
      const o = payload.observations.find((x) => x.shelf === g.shelf && x.slot === g.slot);
      const predEmpty = !o || o.sku === null || o.facings === 0;
      if (o && (o.sku ?? null) === g.sku) skuMatch++; else misses.push("S" + g.shelf + "-" + g.slot + " sku");
      if (o && Number(o.facings) === g.facings) facingsMatch++;
      if (o && Boolean(o.priceTag) === g.priceTag) priceTagMatch++;
      if (g.empty) { gapsTruth++; if (predEmpty) gapsFound++; }
      if (predEmpty) gapsPredicted++;
    }
    const plano = readJson(path.join(ROOT, gt.planogram));
    const stock = readJson(path.join(ROOT, gt.stock));
    const truthCompliance = analyseShelf(plano, stock, gt.slots.map((g) => ({ ...g, confidence: null }))).complianceScore;
    const gotCompliance = payload.result?.complianceScore ?? null;
    Object.assign(row, {
      slots: gt.slots.length, skuMatch, facingsMatch, priceTagMatch,
      gapSlotsTruth: gapsTruth, gapSlotsFound: gapsFound, gapSlotsPredicted: gapsPredicted,
      complianceFromGroundTruth: truthCompliance, complianceFromModel: gotCompliance,
      complianceAbsError: gotCompliance === null ? null : Math.round(Math.abs(gotCompliance - truthCompliance) * 10) / 10,
      telemetry: payload.source?.telemetry ? { model: payload.source.telemetry.model ?? payload.source.model ?? null, latencyMs: payload.source.telemetry.latencyMs ?? null, promptTokens: payload.source.telemetry.promptTokens ?? null, completionTokens: payload.source.telemetry.completionTokens ?? null, estimatedCostUsd: payload.source.telemetry.estimatedCostUsd ?? payload.source.telemetry.costUsd ?? null } : null,
      misses,
    });
    totals.slots += gt.slots.length; totals.skuMatch += skuMatch; totals.facingsMatch += facingsMatch; totals.priceTagMatch += priceTagMatch;
    totals.gapsTruth += gapsTruth; totals.gapsFound += gapsFound; totals.gapsPredicted += gapsPredicted;
    perImage.push(row);
    console.log("DONE  " + item.scenarioId + ": SKU " + skuMatch + "/" + gt.slots.length + ", facings " + facingsMatch + "/" + gt.slots.length + ", price tags " + priceTagMatch + "/" + gt.slots.length + ", gaps found " + gapsFound + "/" + gapsTruth);
  }
  const summary = {
    images: manifest.items.length,
    jsonValidRate: pct(totals.jsonValid, totals.calls),
    slotSkuAccuracy: pct(totals.skuMatch, totals.slots),
    slotFacingsAccuracy: pct(totals.facingsMatch, totals.slots),
    priceTagAccuracy: pct(totals.priceTagMatch, totals.slots),
    gapRecall: pct(totals.gapsFound, totals.gapsTruth),
    gapPrecision: pct(totals.gapsFound, totals.gapsPredicted),
  };
  const report = {
    app: "Shelf Dost",
    mode: MOCK ? "mock" : "live",
    synthetic: true,
    note: MOCK
      ? "MOCK run against a local mock Nebius that echoes the ground truth. It checks the evaluation plumbing only. These numbers are NOT a Nebius model result."
      : "LIVE run on SYNTHETIC shelf images (not real photos). Report these as synthetic-image results.",
    generatedAt: new Date().toISOString(),
    summary, perImage,
  };
  let text = JSON.stringify(report, null, 2);
  if (key) text = text.split(key).join("[REDACTED]");
  writeFileSync(REPORT, text + "\n");
  console.log(JSON.stringify(summary));
  console.log("Report written to " + path.relative(ROOT, REPORT) + (MOCK ? " (mock, not a model result)" : ""));
} finally {
  for (const c of children) c.close ? c.close() : c.kill();
}
