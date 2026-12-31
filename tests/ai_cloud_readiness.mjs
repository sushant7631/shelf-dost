// Extra checks for the Nebius AI Cloud session.  Run: node tests/ai_cloud_readiness.mjs
// Everything stays on this computer. No Nebius call is made and no real output is written.
import "../lib/load-env.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, mkdtempSync, rmSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { parseEnvFile } from "../lib/load-env.mjs";
import { AI_CLOUD_PROFILES, AI_CLOUD_REGIONS, isAiCloudEndpoint, aiCloudBaseUrl, aiCloudRegion, checkAiCloudBase, profileForRegion, consoleLink } from "../lib/ai-cloud.mjs";
import { buildObservationRequest, observeShelf } from "../lib/nebius.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const plano = JSON.parse(readFileSync(path.join(ROOT, "data/diwali-endcap.planogram.json"), "utf8"));
const obs = JSON.parse(readFileSync(path.join(ROOT, "data/diwali-endcap.observations.json"), "utf8")).observations;
const IMG = "data:image/png;base64,iVBORw0KGgo=";
const host = (r) => "https://port8000-abc123.tunnel.applications." + r + ".nebius.cloud";
const results = [];
async function test(name, fn) {
  try { await fn(); results.push(true); console.log("PASS  " + name); }
  catch (e) { results.push(false); console.log("FAIL  " + name + "\n      " + e.message); }
  finally { for (const k of Object.keys(process.env)) if (k.startsWith("NEBIUS_")) delete process.env[k]; }
}
const cloud = (url = host("us-central1"), model) => {
  process.env.NEBIUS_PLATFORM = "ai-cloud"; process.env.NEBIUS_BASE_URL = url;
  if (model) process.env.NEBIUS_MODEL = model;
};
const reply = (content, finish_reason = "stop") => ({ ok: true, status: 200, json: async () => ({ model: "nemotron-3.5-super-vl", choices: [{ message: { content, reasoning: "thinking" }, finish_reason }], usage: { prompt_tokens: 10, completion_tokens: 5 } }) });
const good = () => reply(JSON.stringify({ observations: obs }));
const err = (status, text = "") => ({ ok: false, status, text: async () => text });
const call = (fetchImpl, extra = {}) => observeShelf({ apiKey: "secret-token-123", imageDataUrl: IMG, planogram: plano, fetchImpl, sleepImpl: async () => {}, ...extra });

for (const region of ["us-central1", "eu-south1", "uk-south2", "eu-north1"]) {
  await test("endpoint address accepted for " + region, () => {
    const u = host(region);
    for (const pasted of [u, u + "/", u + "/v1", u + "/v1/models", u + "/v1/chat/completions", "  " + u + " ", u.replace("https://", "")]) {
      const b = aiCloudBaseUrl(pasted);
      assert.equal(b, u + "/v1");
      cloud(pasted);
      checkAiCloudBase(b);
    }
    assert.equal(aiCloudRegion(u), region);
    const p = profileForRegion(region);
    assert.equal(p.platform, AI_CLOUD_REGIONS[region].platform);
    assert.ok(consoleLink(p).includes("platform=" + p.platform + "&"));
  });
}

await test("bad endpoint addresses are refused with a clear message", () => {
  const bad = (u, re) => { cloud(u); assert.throws(() => checkAiCloudBase(aiCloudBaseUrl(u)), re); };
  bad("https://port8000-XXXX.tunnel.applications.us-central1.nebius.cloud", /example address/);
  bad("203.0.113.5:8000", /IP address/);
  bad(host("us-central1") + ":8443", /nebius\.cloud/);
  bad(host("us-central1") + "?x=1", /nebius\.cloud/);
  bad(host("us-central1") + "/other", /extra text/);
  bad("http://127.0.0.1:8000", /nebius\.cloud/);
  assert.equal(isAiCloudEndpoint("https://user:pw@port8000-a.tunnel.applications.us-central1.nebius.cloud"), false);
});

await test("Nemotron request: image, JSON mode, vision sampling, medium reasoning", () => {
  cloud();
  const { body, headers } = buildObservationRequest({ apiKey: "t", imageDataUrl: IMG, planogram: plano });
  assert.equal(headers.Authorization, "Bearer t");
  assert.equal(body.model, "nemotron-3.5-super-vl");
  assert.equal(body.temperature, 0.6);
  assert.equal(body.top_p, 0.95);
  assert.equal(body.max_tokens, 6144);
  assert.deepEqual(body.response_format, { type: "json_object" });
  assert.deepEqual(body.chat_template_kwargs, { enable_thinking: true, medium_effort: true });
  assert.equal(body.messages[1].content[1].image_url.url, IMG);
  process.env.NEBIUS_MAX_TOKENS = "50000";
  process.env.NEBIUS_THINKING = "off";
  const b2 = buildObservationRequest({ apiKey: "t", imageDataUrl: "data:image/jpg;base64,AAAA", planogram: plano }).body;
  assert.equal(b2.max_tokens, 8192);
  assert.deepEqual(b2.chat_template_kwargs, { enable_thinking: false });
  assert.equal(b2.messages[1].content[1].image_url.url, "data:image/jpeg;base64,AAAA");
});

await test("Qwen backup request has no Nemotron reasoning settings", () => {
  cloud(host("eu-north1"), "qwen3-vl-8b");
  const { body } = buildObservationRequest({ apiKey: "t", imageDataUrl: IMG, planogram: plano });
  assert.equal(body.model, "qwen3-vl-8b");
  assert.equal(body.chat_template_kwargs, undefined);
  assert.equal(body.max_tokens, 3072);
});

await test("a cut-off reply is retried once without reasoning", async () => {
  cloud();
  const sent = [];
  const out = await call(async (u, init) => { sent.push(JSON.parse(init.body)); assert.equal(init.redirect, "error"); return sent.length === 1 ? reply(null, "length") : good(); });
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[1].chat_template_kwargs, { enable_thinking: false });
  assert.equal(out.telemetry.thinking, "off");
  assert.match(out.telemetry.retryReason, /cut off/);
});

await test("a refused request is retried once in the simplest form", async () => {
  cloud();
  const sent = [];
  await call(async (u, init) => { sent.push(JSON.parse(init.body)); return sent.length === 1 ? err(400, "nope") : good(); });
  assert.equal(sent[1].response_format, undefined);
  assert.equal(sent[1].max_tokens, 2048);
});

await test("errors never show the token", async () => {
  cloud();
  await assert.rejects(call(async () => err(400, "bad Bearer secret-token-123 and secret-token-123")), (e) => !e.message.includes("secret-token-123") && /HTTP 400/.test(e.message));
  await assert.rejects(call(async () => err(401)), /endpoint token/);
  await assert.rejects(call(async () => err(503)), /Nebius console/);
  await assert.rejects(call(async () => reply('{"observations":[]}')), /could not be read/);
});

await test("the time limit also covers a reply that stalls", async () => {
  cloud();
  const stall = async (u, init) => ({ ok: true, status: 200, json: () => new Promise((_, rej) => init.signal.addEventListener("abort", () => rej(new Error("x")))) });
  await assert.rejects(call(stall, { timeoutMs: 50 }), /timed out/);
});

await test(".env template is blank and .env is ignored by git", () => {
  const t = parseEnvFile(readFileSync(path.join(ROOT, "docs/ai-cloud.env.template"), "utf8"));
  assert.equal(t.NEBIUS_PLATFORM, "ai-cloud");
  assert.equal(t.NEBIUS_API_KEY, "");
  assert.equal(t.NEBIUS_BASE_URL, "");
  assert.equal(t.NEBIUS_MODEL, AI_CLOUD_PROFILES.nemotron.servedName);
  assert.equal(parseEnvFile("\uFEFFA=1").A, "1");
  const ignore = readFileSync(path.join(ROOT, ".gitignore"), "utf8").split("\n");
  assert.ok(ignore.includes(".env") && ignore.includes(".env.*"));
  if (existsSync(path.join(ROOT, ".git"))) assert.equal(spawnSync("git", ["check-ignore", "-q", ".env"], { cwd: ROOT }).status, 0);
});

await test("the session command refuses missing or unsafe settings without calling out", () => {
  const env = { ...process.env, SHELF_DOST_IGNORE_ENV_FILE: "1" };
  const run = (a, extra = {}) => spawnSync(process.execPath, ["scripts/run_ai_cloud.mjs", ...a], { cwd: ROOT, env: { ...env, ...extra }, encoding: "utf8" });
  const r1 = run([]);
  assert.equal(r1.status, 2);
  assert.match(r1.stdout, /DELETE THE NEBIUS ENDPOINT/);
  const r2 = run(["--url", "https://example.com"], { NEBIUS_API_KEY: "secret-token-123" });
  assert.equal(r2.status, 2);
  assert.ok(!(r2.stdout + r2.stderr).includes("secret-token-123"));
  assert.equal(run(["--token", "x"]).status, 2);
  assert.equal(run(["--rehearsal", path.join(ROOT, "docs")]).status, 2);
});

await test("rehearsal succeeds and saves only mock results", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "sd-reh-"));
  try {
    const r = spawnSync(process.execPath, ["scripts/run_ai_cloud.mjs", "--rehearsal", dir], { cwd: ROOT, encoding: "utf8" });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    for (const f of ["live-nebius-smoke-report.json", "eval-synthetic-report.json"]) assert.equal(JSON.parse(readFileSync(path.join(dir, f), "utf8")).mode, "mock");
    const s = JSON.parse(readFileSync(path.join(dir, "ai-cloud-run-summary.json"), "utf8"));
    assert.equal(s.rehearsalRequests.chats.length, 4);
    assert.ok(s.rehearsalRequests.chats.every((c) => c.image));
    for (const f of readdirSync(dir)) assert.ok(!readFileSync(path.join(dir, f), "utf8").includes("rehearsal-token-"));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

for (const fail of ["auth", "wrong-model", "never-ready", "smoke", "eval"]) {
  await test("rehearsal stops cleanly on failure: " + fail, () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "sd-reh-"));
    try {
      const r = spawnSync(process.execPath, ["scripts/run_ai_cloud.mjs", "--rehearsal", dir, "--rehearsal-fail", fail], { cwd: ROOT, encoding: "utf8" });
      assert.equal(r.status, 1, r.stdout + r.stderr);
      assert.match(r.stdout, /choose Delete/);
      assert.ok(!(r.stdout + r.stderr).includes("rehearsal-token-"));
      for (const f of readdirSync(dir)) assert.ok(!readFileSync(path.join(dir, f), "utf8").includes("rehearsal-token-"));
      assert.ok(!existsSync(path.join(dir, "eval-synthetic-report.json")));
      if (fail !== "eval") assert.ok(!existsSync(path.join(dir, "live-nebius-smoke-report.json")));
      else assert.ok(existsSync(path.join(dir, "live-nebius-smoke-report.json")));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
}

await test("default mock commands leave saved reports unchanged", () => {
  const files = [path.join(ROOT, "docs/live-nebius-smoke-report.json"), path.join(ROOT, "docs/eval-synthetic-report.json")];
  const snapshot = () => files.map((f) => existsSync(f) ? readFileSync(f, "utf8") : null);
  const before = snapshot();
  for (const [script, extra] of [["scripts/test_live_nebius.mjs", ["--mock", "--ai-cloud"]], ["scripts/evaluate_synthetic.mjs", ["--mock"]]]) {
    const r = spawnSync(process.execPath, [script, ...extra], { cwd: ROOT, encoding: "utf8" });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  }
  for (const [i, script] of ["scripts/test_live_nebius.mjs", "scripts/evaluate_synthetic.mjs"].entries()) {
    const r = spawnSync(process.execPath, [script, "--mock", "--report", files[i]], { cwd: ROOT, encoding: "utf8" });
    assert.equal(r.status, 2, r.stdout + r.stderr);
  }
  assert.deepEqual(snapshot(), before);
});

const passed = results.filter(Boolean).length;
console.log("\n" + passed + "/" + results.length + " AI Cloud readiness checks passed");
process.exit(passed === results.length ? 0 : 1);
