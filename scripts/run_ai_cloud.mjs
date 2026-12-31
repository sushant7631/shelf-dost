#!/usr/bin/env node
// One command for a Nebius AI Cloud session.
//
//   node scripts/run_ai_cloud.mjs
//       Reads the endpoint address and token from .env (and asks for them if missing),
//       waits for the model, runs the live smoke test and the synthetic evaluation,
//       and saves the results in docs/.
//
//   node scripts/run_ai_cloud.mjs --check
//       Checks the settings and files on this computer. Contacts nothing.
//
//   node scripts/run_ai_cloud.mjs --rehearsal /tmp/some-folder
//       Practises the whole flow against a local stand-in. Writes only into that folder.
//
// Options:
//   --dry-run         same as --rehearsal; uses a local stand-in, with no Nebius calls
//
//   --url ADDRESS     the endpoint address, instead of NEBIUS_BASE_URL in .env
//   --minutes N       how long to wait for the model to start (default 60)
//   --qwen            use the backup Qwen model
//   --skip-eval       run only the smoke test
//
// This script never creates or deletes anything on Nebius. You delete the endpoint yourself.
import "../lib/load-env.mjs";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, mkdtempSync, rmSync, chmodSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { AI_CLOUD_PROFILES, AI_CLOUD_REGIONS, aiCloudBaseUrl, aiCloudRegion, checkAiCloudBase, profileForModel } from "../lib/ai-cloud.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// --dry-run is another name for the local rehearsal.
const args = process.argv.slice(2).map((a) => a === "--dry-run" ? "--rehearsal" : a);
const has = (n) => args.includes(n);
const opt = (n, d = "") => { const i = args.indexOf(n); return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : d; };

const KNOWN = ["--check", "--rehearsal", "--url", "--minutes", "--qwen", "--skip-eval", "--help", "--rehearsal-fail"];
const unknown = args.filter((a) => a.startsWith("--") && !KNOWN.includes(a));
if (unknown.length) {
  console.error("Unknown option " + unknown.join(", ") + ". Put the token in .env or type it when asked. Never put it on the command line.");
  process.exit(2);
}
if (has("--help")) { console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1, 23).map((l) => l.replace(/^\/\/ ?/, "")).join("\n")); process.exit(0); }

const REHEARSAL = has("--rehearsal");
const CHECK = has("--check");
const OUT = REHEARSAL ? path.resolve(opt("--rehearsal") || path.join(os.tmpdir(), "shelf-dost-rehearsal")) : path.join(ROOT, "docs");
if (REHEARSAL && (OUT === ROOT || OUT.startsWith(ROOT + path.sep))) { console.error("Choose a rehearsal folder outside the shelf-dost folder."); process.exit(2); }

let token = "";
const hide = (s) => { let t = String(s); if (token) t = t.split(token).join("[REDACTED]"); return t.replace(/Bearer\s+[^\s"']+/gi, "Bearer [REDACTED]"); };
const say = (s = "") => console.log(hide(s));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let mock = null;
let child = null;
let staging = "";
let finished = false;
const started = Date.now();
const summary = { app: "Shelf Dost", mode: REHEARSAL ? "rehearsal" : "live", platform: "ai-cloud", startedAt: new Date().toISOString(), steps: [] };

function reminder() {
  const line = "=".repeat(64);
  say("\n" + line);
  say(REHEARSAL ? "REHEARSAL ONLY. In a real session you would now do this:" : "NOW DELETE THE NEBIUS ENDPOINT. It keeps using credit until you do.");
  say("  1. Open https://console.nebius.com and go to Serverless AI -> Endpoints.");
  say("  2. Open the endpoint's menu, choose Delete and confirm.");
  say("  3. Check the endpoint is gone, then look at Billing -> Usage.");
  say("  4. Clear the NEBIUS_API_KEY value in .env.");
  say(line);
}

function cleanup() {
  if (child) { try { process.kill(-child.pid, "SIGTERM"); } catch { try { child.kill(); } catch {} } child = null; }
  if (mock) { mock.close(); mock = null; }
  if (staging) { rmSync(staging, { recursive: true, force: true }); staging = ""; }
}

function finish(code, message) {
  if (finished) return;
  finished = true;
  if (mock) summary.rehearsalRequests = mock.seen;
  if (message) say("\n" + message);
  summary.finishedAt = new Date().toISOString();
  summary.minutes = Math.round((Date.now() - started) / 6000) / 10;
  summary.passed = code === 0;
  if (message) summary.message = hide(message);
  if (!CHECK && summary.steps.length) {
    mkdirSync(OUT, { recursive: true });
    const file = path.join(OUT, code === 0 ? "ai-cloud-run-summary.json" : "ai-cloud-run-failed.json");
    writeFileSync(file, hide(JSON.stringify(summary, null, 2)) + "\n");
    say("Summary saved to " + file);
  }
  cleanup();
  if (!CHECK) reminder();
  process.exit(code);
}
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => finish(130, "Stopped by you."));

function ask(question, hidden = false) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) rl._writeToOutput = (s) => { if (s.includes(question)) process.stdout.write(question); };
    rl.on("SIGINT", () => { rl.close(); finish(130, "Stopped by you."); });
    rl.question(question, (a) => { rl.close(); if (hidden) process.stdout.write("\n"); resolve(a.trim()); });
  });
}

/** Run one of the other scripts and pass its output through, with the token hidden. */
function runScript(script, scriptArgs, env, quietChecks = false) {
  return new Promise((resolve) => {
    child = spawn(process.execPath, [path.join(ROOT, "scripts", script), ...scriptArgs], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"], detached: process.platform !== "win32" });
    const pipe = (stream, out) => {
      let buf = "";
      stream.on("data", (d) => { buf += d; const lines = buf.split("\n"); buf = lines.pop(); for (const l of lines) {
          if (/report written to /i.test(l)) continue;
          if (quietChecks && /^PASS {2}[a-z-]+: /.test(l)) continue;
          out.write(hide(l) + "\n");
        } });
      stream.on("end", () => { if (buf) out.write(hide(buf) + "\n"); });
    };
    pipe(child.stdout, process.stdout);
    pipe(child.stderr, process.stderr);
    child.on("error", () => { child = null; resolve(1); });
    child.on("close", (code) => { child = null; resolve(code ?? 1); });
  });
}

function saveEnv(values) {
  const file = path.join(ROOT, ".env");
  let text = readFileSync(existsSync(file) ? file : path.join(ROOT, "docs/ai-cloud.env.template"), "utf8");
  for (const [k, v] of Object.entries(values)) {
    const re = new RegExp("^" + k + "=.*$", "m");
    text = re.test(text) ? text.replace(re, () => k + "=" + v) : text.replace(/\n?$/, "\n") + k + "=" + v + "\n";
  }
  writeFileSync(file, text, { mode: 0o600 });
  chmodSync(file, 0o600);
}

async function main() {
  say(REHEARSAL ? "Shelf Dost REHEARSAL with a local stand-in. Nothing is sent to Nebius.\n" : "Shelf Dost on Nebius AI Cloud\n");

  // 1. Settings
  const env = { ...process.env };
  let url = opt("--url") || (process.env.NEBIUS_BASE_URL || "").trim();
  token = (process.env.NEBIUS_API_KEY || "").trim();
  let typed = false;
  let model = has("--qwen") ? AI_CLOUD_PROFILES.qwen.servedName : (process.env.NEBIUS_MODEL || "").trim() || AI_CLOUD_PROFILES.nemotron.servedName;

  if (REHEARSAL) {
    const { startAiCloudMock } = await import("../lib/ai-cloud-mock.mjs");
    for (const k of Object.keys(env)) if (k.startsWith("NEBIUS_")) delete env[k];
    model = has("--qwen") ? AI_CLOUD_PROFILES.qwen.servedName : AI_CLOUD_PROFILES.nemotron.servedName;
    token = "rehearsal-token-" + Math.random().toString(36).slice(2);
    mock = await startAiCloudMock({ token, model, fail: opt("--rehearsal-fail") || undefined });
    url = mock.url;
    env.SHELF_DOST_LOCAL_MOCK = "1";
    process.env.SHELF_DOST_LOCAL_MOCK = "1";
  } else {
    delete env.SHELF_DOST_LOCAL_MOCK;
    delete process.env.SHELF_DOST_LOCAL_MOCK;
    const platform = (process.env.NEBIUS_PLATFORM || "").trim().toLowerCase();
    if (platform && platform !== "ai-cloud") return finish(2, "NEBIUS_PLATFORM is set to " + platform + ". Change it to ai-cloud in .env.");
    if (!profileForModel(model)) return finish(2, "NEBIUS_MODEL is " + model + ". Use nemotron-3.5-super-vl, or qwen3-vl-8b for the backup.");
    if (!CHECK && process.stdin.isTTY && (!url || !token)) {
      if (!url) url = await ask("Paste the endpoint address from Public endpoints: ");
      if (!token) token = (await ask("Paste the endpoint token (it stays hidden): ", true)).replace(/^Bearer\s+/i, "");
      typed = true;
    }
  }

  if (!url || !token) {
    if (CHECK) say("Settings: the endpoint address and token are not filled in yet. That is expected before the endpoint exists.");
    else return finish(2, "The endpoint address or token is missing. Copy docs/ai-cloud.env.template to .env and fill in NEBIUS_BASE_URL and NEBIUS_API_KEY.");
  }

  let base = "";
  if (url) {
    base = aiCloudBaseUrl(url);
    process.env.NEBIUS_BASE_URL = url;
    try { checkAiCloudBase(base); } catch (e) { return finish(2, e.message); }
    if (!REHEARSAL) {
      const region = aiCloudRegion(base);
      const r = AI_CLOUD_REGIONS[region];
      if (!r) say("Note: " + region + " is not one of the planned regions (" + Object.keys(AI_CLOUD_REGIONS).join(", ") + ").");
      else if (AI_CLOUD_PROFILES[r.profile].servedName !== model) {
        if (r.profile === "qwen" && !process.env.NEBIUS_MODEL && !has("--qwen")) model = AI_CLOUD_PROFILES.qwen.servedName;
        else say("Note: the endpoint is in " + region + ", but the model is " + model + ". Check that this is intended.");
      }
      summary.region = region;
    }
  }
  if (token && /\s/.test(token)) return finish(2, "The token contains a space. Copy it again from the Nebius console.");
  if (token && /paste|your[-_ ]?(key|token)|<token>/i.test(token)) return finish(2, "NEBIUS_API_KEY still has example text. Replace it with the endpoint token.");

  Object.assign(env, { NEBIUS_PLATFORM: "ai-cloud", NEBIUS_BASE_URL: base, NEBIUS_API_KEY: token, NEBIUS_MODEL: model, SHELF_DOST_IGNORE_ENV_FILE: "1", HOST: "127.0.0.1" });
  summary.model = model;
  summary.endpoint = base;

  // 2. Offline checks before any GPU time is used
  say("Step 1 of 4: checking the files on this computer...");
  const missing = ["server.mjs", "scripts/test_live_nebius.mjs", "scripts/evaluate_synthetic.mjs", "public/shelves/diwali-endcap.png", "data/eval-synthetic/manifest.json"].filter((f) => !existsSync(path.join(ROOT, f)));
  if (missing.length) return finish(1, "Missing files: " + missing.join(", "));
  const offline = await runScript("evaluate_synthetic.mjs", ["--check"], env);
  if (offline !== 0) return finish(1, "The evaluation files have a problem. Fix that before using the endpoint.");
  if (CHECK) { say("Offline check passed. Nothing was contacted."); return finish(0); }
  summary.steps.push({ step: "offline check", ok: true });

  if (!REHEARSAL && (typed || opt("--url"))) {
    saveEnv({ NEBIUS_PLATFORM: "ai-cloud", NEBIUS_BASE_URL: url, NEBIUS_API_KEY: token, NEBIUS_MODEL: model });
    say("Saved these settings in .env, which git ignores.");
  }

  // 3. Wait for the model
  const minutes = Number(opt("--minutes")) > 0 ? Number(opt("--minutes")) : 60;
  const poll = REHEARSAL ? 200 : 20000;
  const waitEnd = Date.now() + (REHEARSAL ? 2000 : minutes * 60000);
  say("\nStep 2 of 4: waiting for " + model + " to be ready (up to " + minutes + " minutes)...");
  let ready = false;
  let last = "";
  while (Date.now() < waitEnd) {
    try {
      const res = await fetch(base + "/models", { headers: { Authorization: "Bearer " + token }, signal: AbortSignal.timeout(15000), redirect: "error" });
      if (res.status === 401 || res.status === 403) { summary.steps.push({ step: "wait", ok: false }); return finish(1, "The endpoint rejected the token (HTTP " + res.status + "). Check NEBIUS_API_KEY."); }
      if (res.ok) {
        const ids = ((await res.json()).data || []).map((m) => m.id);
        if (!ids.includes(model)) { summary.steps.push({ step: "wait", ok: false }); return finish(1, "The endpoint serves " + (ids.join(", ") || "no model") + ", not " + model + ". Fix NEBIUS_MODEL."); }
        ready = true;
        break;
      }
      last = "HTTP " + res.status;
    } catch { last = "no answer yet"; }
    const mins = Math.floor((Date.now() - started) / 60000);
    say("  Still starting (" + last + ", " + mins + " min). The model download can take a while.");
    await sleep(Math.max(0, Math.min(poll, waitEnd - Date.now())));
  }
  if (!ready) { summary.steps.push({ step: "wait", ok: false }); return finish(1, "The model was not ready in time. Check the endpoint logs in the Nebius console."); }
  say("  Ready.");
  summary.steps.push({ step: "wait", ok: true });

  mkdirSync(OUT, { recursive: true });
  staging = mkdtempSync(path.join(os.tmpdir(), "shelf-dost-run-"));
  const extra = REHEARSAL ? ["--rehearsal"] : [];
  const keep = (name, ok) => {
    const from = path.join(staging, name);
    if (!existsSync(from)) return null;
    const to = path.join(OUT, ok ? name : name.replace(/\.json$/, "-failed.json"));
    copyFileSync(from, to);
    say("Saved " + to);
    return to;
  };

  // 4. Smoke test
  say("\nStep 3 of 4: live smoke test on the Diwali shelf...");
  const smokeName = "live-nebius-smoke-report.json";
  const smoke = await runScript("test_live_nebius.mjs", ["--report", path.join(staging, smokeName), ...extra], env);
  const smokeFile = keep(smokeName, smoke === 0);
  summary.steps.push({ step: "smoke test", ok: smoke === 0, report: smokeFile });
  if (smoke !== 0) return finish(1, "The smoke test failed, so the evaluation was not run." + (smokeFile ? " Details: " + smokeFile : ""));

  // 5. Evaluation
  if (!has("--skip-eval")) {
    say("\nStep 4 of 4: synthetic evaluation on three shelves...");
    const evalName = "eval-synthetic-report.json";
    const ev = await runScript("evaluate_synthetic.mjs", ["--report", path.join(staging, evalName), ...extra], env, true);
    const evalFile = keep(evalName, ev === 0);
    summary.steps.push({ step: "synthetic evaluation", ok: ev === 0, report: evalFile });
    if (ev !== 0) return finish(1, "The evaluation failed. The smoke test result is still saved in " + smokeFile + ".");
  }
  return finish(0, REHEARSAL ? "Rehearsal finished. These are stand-in results, not a Nebius result." : "Done. The results are saved in the docs folder.");
}

main().catch((e) => finish(1, "Something went wrong: " + (e?.message || e)));
