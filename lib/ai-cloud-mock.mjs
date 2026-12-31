// A local stand-in for a Nebius AI Cloud vLLM endpoint, used only for rehearsals and tests.
// It listens on 127.0.0.1 and never contacts Nebius. Its answers copy the known labels,
// so they say nothing about how the real model performs.
import http from "node:http";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const readJson = (p) => JSON.parse(readFileSync(path.join(ROOT, p), "utf8"));

function knownImages() {
  const map = new Map();
  const manifest = readJson("data/eval-synthetic/manifest.json");
  for (const item of manifest.items) {
    const obs = readJson("data/" + item.scenarioId + ".observations.json").observations.map((o) => ({ ...o, confidence: 0.9 }));
    map.set(readJson("data/eval-synthetic/" + item.requestBody).imageDataUrl, obs);
    const png = readFileSync(path.join(ROOT, "public/shelves", item.scenarioId + ".png"));
    map.set("data:image/png;base64," + png.toString("base64"), obs);
  }
  return map;
}

/**
 * options.fail: "auth" | "never-ready" | "wrong-model" | "smoke" | "eval" | undefined
 * options.warmup: how many /v1/models checks answer 503 before the model is ready
 */
export async function startAiCloudMock({ token, model = "nemotron-3.5-super-vl", warmup = 1, fail } = {}) {
  const images = knownImages();
  const seen = { modelChecks: 0, chats: [], badAuth: 0 };
  const srv = http.createServer((req, res) => {
    const reply = (status, body) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
    let raw = "";
    req.on("data", (c) => { raw += c; });
    req.on("end", () => {
      if (fail === "auth" || req.headers.authorization !== "Bearer " + token) { seen.badAuth++; return reply(401, { error: "unauthorized" }); }
      if (req.method === "GET" && req.url === "/v1/models") {
        seen.modelChecks++;
        if (fail === "never-ready" || seen.modelChecks <= warmup) return reply(503, { error: "starting" });
        return reply(200, { object: "list", data: [{ id: fail === "wrong-model" ? "some-other-model" : model }] });
      }
      if (req.method !== "POST" || req.url !== "/v1/chat/completions") return reply(404, { error: "not found" });
      let body = {};
      try { body = JSON.parse(raw); } catch { return reply(400, { error: "bad json" }); }
      const parts = (body.messages || []).flatMap((m) => (Array.isArray(m.content) ? m.content : []));
      const image = parts.find((p) => p.type === "image_url")?.image_url?.url;
      seen.chats.push({ model: body.model, max_tokens: body.max_tokens, temperature: body.temperature, top_p: body.top_p, response_format: body.response_format?.type, chat_template_kwargs: body.chat_template_kwargs, image: Boolean(image) });
      if (body.model !== model) return reply(404, { error: "model not found" });
      if (!image || !images.has(image)) return reply(400, { error: "image missing" });
      // Echo the token back in an error, to prove it is scrubbed before anyone sees it.
      if (fail === "smoke") return reply(400, { error: "rejected request for " + token });
      if (fail === "eval" && seen.chats.length > 1) return reply(500, { error: "engine died " + token });
      reply(200, {
        id: "rehearsal-" + seen.chats.length,
        model,
        choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", reasoning: "Looking at each slot.", content: JSON.stringify({ observations: images.get(image) }) } }],
        usage: { prompt_tokens: 1500, completion_tokens: 700, total_tokens: 2200 },
      });
    });
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  return { url: "http://127.0.0.1:" + srv.address().port, seen, close: () => { srv.closeAllConnections?.(); srv.close(); } };
}
