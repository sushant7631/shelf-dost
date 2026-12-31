#!/usr/bin/env node
// Shelf Dost — live-mode smoke test for Nebius Token Factory.
//
//   node scripts/test_live_nebius.mjs --mock   # no API key needed: full live pipeline against a local mock Nebius server
//   node scripts/test_live_nebius.mjs          # real call: needs NEBIUS_API_KEY in the environment or in ./.env
//
// Options: --scenario <id> (default diwali-endcap), --report <path> (default: docs/live-nebius-smoke-report.json for live runs; a temporary folder for mock runs)
//
// The script starts the real Shelf Dost server on a free port, calls POST /api/analyse/live
// with the scenario's synthetic shelf PNG, and checks: HTTP 200, observations parsed as JSON,
// deterministic diff output (compliance, alerts, ranked fix list, EN/HI/Hinglish briefs),
// and telemetry (model, endpoint, latency, tokens, estimated US$ cost).
// The API key is never printed or written; the report is redacted before saving.
import "./../lib/load-env.mjs";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isAiCloud, isAiCloudEndpoint, aiCloudBaseUrl, AI_CLOUD_PROFILES } from "../lib/ai-cloud.mjs";
import { postLocalJson } from "../lib/local-http.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// Also detect another path to the saved report.
function sameExistingFile(a, b) {
  try { return fs.realpathSync(a) === fs.realpathSync(b); } catch { return false; }
}
const args = process.argv.slice(2);
const MOCK = args.includes("--mock");
// --rehearsal is only for scripts/run_ai_cloud.mjs --rehearsal: a local stand-in endpoint,
// always saved as a mock result in a separate file.
const REHEARSAL = args.includes("--rehearsal");
if (REHEARSAL && (MOCK || !args.includes("--report") || !/^http:\/\/127\.0\.0\.1:\d+/.test(process.env.NEBIUS_BASE_URL || ""))) {
  console.error("--rehearsal needs a local 127.0.0.1 endpoint and its own --report file.");
  process.exit(2);
}
const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1] : dflt; };
const SCENARIO = opt("--scenario", "diwali-endcap");
// Mock and rehearsal reports go outside the repository by default,
// so a practice run never changes tracked files or replaces a saved live result.
const SAVED_REPORT = path.join(ROOT, "docs/live-nebius-smoke-report.json");
const IS_MOCK_RUN = MOCK || REHEARSAL;
const REPORT = path.resolve(ROOT, opt("--report", null) || (IS_MOCK_RUN ? path.join(fs.mkdtempSync(path.join(os.tmpdir(), "shelf-dost-mock-")), path.basename(SAVED_REPORT)) : SAVED_REPORT));
if (IS_MOCK_RUN && (REPORT === SAVED_REPORT || sameExistingFile(REPORT, SAVED_REPORT))) {
  console.error("A mock or rehearsal run cannot write to docs/live-nebius-smoke-report.json. Choose another --report path outside the repository.");
  process.exit(2);
}
// --ai-cloud with --mock tests the Nebius AI Cloud settings against the local mock.
const AI_CLOUD = MOCK ? args.includes("--ai-cloud") : isAiCloud();
const PRODUCT = AI_CLOUD ? "Nebius AI Cloud" : "Nebius Token Factory";
const EXPECTED_MODEL = AI_CLOUD ? ((MOCK ? "" : process.env.NEBIUS_MODEL) || AI_CLOUD_PROFILES.nemotron.servedName) : "nvidia/Nemotron-3.5-Super-VL";

const checks = [];
function check(name, ok, detail = "") {
  checks.push({ name, ok: Boolean(ok), ...(detail ? { detail } : {}) });
  console.log((ok ? "PASS  " : "FAIL  ") + name + (detail ? "  (" + detail + ")" : ""));
}

const secrets = [];
function redact(value) {
  let s = typeof value === "string" ? value : JSON.stringify(value);
  for (const k of secrets) if (k && k.length >= 6) s = s.split(k).join("[REDACTED]");
  s = s.replace(/Bearer\s+[A-Za-z0-9._\-]+/g, "Bearer [REDACTED]");
  return typeof value === "string" ? s : JSON.parse(s);
}

function freePort() {
  return new Promise((resolve) => { const s = http.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); }); });
}

async function waitFor(url, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { const r = await fetch(url); if (r.ok) return true; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

// ---------- local mock Nebius Token Factory ----------
function startMockNebius(observations) {
  const seen = { calls: 0, authHeaderPresent: false, model: null, hadImage: false, paths: [] };
  const srv = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      seen.calls++;
      seen.paths.push(req.url);
      seen.authHeaderPresent = /^Bearer\s+\S+/.test(req.headers.authorization || "");
      let parsed = {};
      try { parsed = JSON.parse(body); } catch { /* ignore */ }
      seen.model = parsed.model || null;
      seen.hadImage = JSON.stringify(parsed.messages || []).includes("data:image/");
      if (!req.url.endsWith("/chat/completions")) { res.writeHead(404); return res.end("{}"); }
      // Reply wrapped in a markdown fence with a trailing comma, to exercise the JSON repair path.
      const content = "Here is the shelf audit:\n```json\n" + JSON.stringify({ observations }, null, 1).replace(/\n\]$/, ",\n]") + "\n```";
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        id: "mock-" + seen.calls,
        model: parsed.model || EXPECTED_MODEL,
        choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
        usage: { prompt_tokens: 1842, completion_tokens: 396, total_tokens: 2238 },
      }));
    });
  });
  return new Promise((resolve) => srv.listen(0, "127.0.0.1", () => resolve({ srv, seen, url: "http://127.0.0.1:" + srv.address().port + "/v1" })));
}

// ---------- main ----------
const report = {
  app: "Shelf Dost",
  mode: MOCK || REHEARSAL ? "mock" : "live",
  generatedAt: new Date().toISOString(),
  scenario: SCENARIO,
  note: MOCK || REHEARSAL
    ? "MOCK run: the Nebius reply came from a local mock server, not from Nebius. It proves the live-mode pipeline (request, JSON repair, diff, telemetry) works end to end. It is NOT a live Nebius result."
    : "LIVE run against " + PRODUCT + ".",
  platform: AI_CLOUD ? "ai-cloud" : "token-factory",
  keySource: null,
  checks,
  passed: false,
};

let mock = null;
let child = null;
let exitCode = 0;
try {
  const scenarioFile = path.join(ROOT, "data", SCENARIO + ".observations.json");
  if (!existsSync(scenarioFile)) throw new Error("Unknown scenario: " + SCENARIO);
  const demoObs = JSON.parse(readFileSync(scenarioFile, "utf8")).observations;

  const env = { ...process.env };
  if (MOCK) {
    mock = await startMockNebius(demoObs);
    env.NEBIUS_BASE_URL = mock.url;
    env.NEBIUS_API_KEY = "mock-key-not-a-secret";
    env.SHELF_DOST_IGNORE_ENV_FILE = "1";
    env.SHELF_DOST_LOCAL_MOCK = "1";
    env.NEBIUS_PLATFORM = AI_CLOUD ? "ai-cloud" : "token-factory";
    env.NEBIUS_MODEL = EXPECTED_MODEL;
    for (const k of ["NEBIUS_MAX_TOKENS", "NEBIUS_THINKING", "NEBIUS_TIMEOUT_SECONDS"]) delete env[k];
    report.keySource = "mock";
  } else {
    const key = (process.env.NEBIUS_API_KEY || "").trim();
    if (key) secrets.push(key);
    if (!key) {
      console.log("No NEBIUS_API_KEY found in the environment or in ./.env.");
      console.log("Live test skipped. To run it: copy .env.example to .env, paste your Nebius Token Factory key, then run this script again.");
      console.log("To test the pipeline without a key: node scripts/test_live_nebius.mjs --mock");
      report.skipped = true;
      report.reason = "NEBIUS_API_KEY not set";
      console.log("Existing report left unchanged: " + path.relative(ROOT, REPORT));
      process.exit(2);
    }
    delete env.SHELF_DOST_LOCAL_MOCK;
    report.keySource = "environment or .env";
    if (REHEARSAL) { env.SHELF_DOST_LOCAL_MOCK = "1"; env.SHELF_DOST_IGNORE_ENV_FILE = "1"; report.keySource = "rehearsal"; }
  }
  if (env.NEBIUS_API_KEY) secrets.push(env.NEBIUS_API_KEY);

  const port = await freePort();
  env.PORT = String(port);
  env.HOST = "127.0.0.1";
  child = spawn(process.execPath, ["server.mjs"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  let serverLog = "";
  child.stdout.on("data", (d) => { serverLog += d; });
  child.stderr.on("data", (d) => { serverLog += d; });
  const base = "http://127.0.0.1:" + port;
  const up = await waitFor(base + "/api/health");
  check("server starts and GET /api/health returns 200", up);
  if (!up) throw new Error("Shelf Dost server did not start: " + redact(serverLog).slice(0, 300));

  const health = await (await fetch(base + "/api/health")).json();
  check("health reports the server key is configured (without revealing it)", health.liveKeyConfigured === true);
  check("health does not contain the API key", !secrets.some((k) => JSON.stringify(health).includes(k)));
  report.health = health;

  const t0 = Date.now();
  const res = await postLocalJson(base + "/api/analyse/live", { scenarioId: SCENARIO });
  const roundTripMs = Date.now() - t0;
  const text = res.text;
  let payload = null;
  try { payload = JSON.parse(text); } catch { /* handled below */ }
  check("POST /api/analyse/live returns HTTP 200", res.status === 200, "HTTP " + res.status + (res.status !== 200 && payload?.error ? ": " + redact(payload.error) : ""));
  if (res.status !== 200 || !payload) throw new Error("Live analysis failed");

  check("response does not contain the API key", !secrets.some((k) => text.includes(k)));
  check("result is labelled as live mode", payload.source?.mode === "live", payload.source?.label || "");

  const obs = payload.observations;
  check("model output parsed into JSON observations", Array.isArray(obs) && obs.length > 0, (obs?.length ?? 0) + " observations");
  const shapeOk = Array.isArray(obs) && obs.every((o) => Number.isInteger(o.shelf) && Number.isInteger(o.slot) && "sku" in o && Number.isFinite(o.facings));
  check("each observation has shelf, slot, sku and facings", shapeOk);

  const r = payload.result || {};
  check("diff output: compliance score 0-100", Number.isFinite(r.complianceScore) && r.complianceScore >= 0 && r.complianceScore <= 100, r.complianceScore + "%");
  check("diff output: alerts and ranked fix list present", Array.isArray(r.alerts) && Array.isArray(r.fixList), (r.alerts?.length ?? "?") + " alerts, " + (r.fixList?.length ?? "?") + " fixes");
  const ranked = Array.isArray(r.fixList) && r.fixList.every((f, i, a) => i === 0 || a[i - 1].lostSalesAud >= f.lostSalesAud);
  check("fix list is ranked by estimated daily lost sales (high to low)", ranked);
  check("diff output: estimated daily lost sales is a number", Number.isFinite(r.estimatedDailyLostSalesAud), "A$" + r.estimatedDailyLostSalesAud);
  const b = payload.briefs || {};
  check("briefs in English, Hindi and Hinglish", Boolean(b.en && b.hi && b.hinglish));

  const tel = payload.source?.telemetry || {};
  check("telemetry: model is " + EXPECTED_MODEL, (tel.requestedModel || tel.model) === EXPECTED_MODEL, "model=" + tel.model);
  check("telemetry: latency recorded", Number.isFinite(tel.latencyMs) && tel.latencyMs >= 0, tel.latencyMs + " ms");
  check("telemetry: token usage recorded", Number.isFinite(tel.promptTokens) && Number.isFinite(tel.completionTokens), tel.promptTokens + " in / " + tel.completionTokens + " out");
  if (AI_CLOUD) check("telemetry: marked as Nebius AI Cloud, with no per-token cost", tel.platform === "ai-cloud" && tel.estimatedCostUsd === null);
  else check("telemetry: estimated US$ cost recorded", Number.isFinite(tel.estimatedCostUsd), "US$" + tel.estimatedCostUsd);

  if (MOCK) {
    check("mock Nebius received the request with an Authorization header", mock.seen.authHeaderPresent);
    check("mock Nebius received the shelf image", mock.seen.hadImage);
    check("mock Nebius was asked for " + EXPECTED_MODEL, mock.seen.model === EXPECTED_MODEL, "model=" + mock.seen.model);
    check("fenced + trailing-comma mock reply was repaired and parsed", Array.isArray(obs) && obs.length === demoObs.length);
    check("mock endpoint used (no call left the machine)", String(tel.endpoint || "").startsWith(mock.url), tel.endpoint);
  } else if (REHEARSAL) {
    check("rehearsal endpoint used (no call left the machine)", String(tel.endpoint || "").startsWith(aiCloudBaseUrl(process.env.NEBIUS_BASE_URL)), tel.endpoint);
  } else {
    if (AI_CLOUD) check("endpoint is a Nebius AI Cloud Serverless AI endpoint", isAiCloudEndpoint(tel.endpoint) && String(tel.endpoint).startsWith(aiCloudBaseUrl(process.env.NEBIUS_BASE_URL)), tel.endpoint);
    else check("endpoint is Nebius Token Factory (direct, no router)", /nebius\.com/.test(String(tel.endpoint || "")), tel.endpoint);
  }

  // Agreement with the pre-recorded demo observations (informational for live runs).
  const key = (o) => o.shelf + "-" + o.slot;
  const demoMap = new Map(demoObs.map((o) => [key(o), o]));
  const agree = (obs || []).filter((o) => { const d = demoMap.get(key(o)); return d && (d.sku ?? null) === (o.sku ?? null); }).length;

  report.result = {
    complianceScore: r.complianceScore,
    facingFillRate: r.facingFillRate ?? null,
    alertCount: r.alerts?.length ?? null,
    estimatedDailyLostSalesAud: r.estimatedDailyLostSalesAud,
    fixList: (r.fixList || []).map((f, i) => ({ rank: i + 1, shelf: f.shelf, slot: f.slot, issue: f.label ?? f.type ?? null, action: f.action ?? null, estimatedDailyLostSalesAud: f.lostSalesAud })),
    observationCount: obs?.length ?? 0,
    slotsMatchingDemoFixtureSku: agree,
    demoFixtureSlots: demoObs.length,
  };
  report.telemetry = { ...tel, roundTripMs };
  report.observations = obs;
} catch (e) {
  check("run completed without errors", false, redact(String(e.message || e)));
} finally {
  if (child) child.kill();
  if (mock) mock.srv.close();
}

report.passed = checks.length > 0 && checks.every((c) => c.ok);
exitCode = report.passed ? 0 : 1;
const safe = redact(report);
const serial = JSON.stringify(safe, null, 2);
if (secrets.some((k) => k && serial.includes(k))) { console.error("Refusing to write report: redaction check failed."); process.exit(1); }
writeFileSync(REPORT, serial + "\n");
console.log("\n" + checks.filter((c) => c.ok).length + "/" + checks.length + " checks passed (" + report.mode + " mode)");
if (report.telemetry) console.log("Telemetry: " + report.telemetry.latencyMs + " ms, " + report.telemetry.promptTokens + " prompt + " + report.telemetry.completionTokens + " completion tokens, " + (AI_CLOUD ? "GPU time on Nebius AI Cloud" : "est. US$" + report.telemetry.estimatedCostUsd));
console.log("Redacted report written to " + path.relative(ROOT, REPORT));
process.exit(exitCode);
