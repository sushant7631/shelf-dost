// Shelf Dost — one-command server.  Run: node server.mjs   then open http://localhost:4174
// Uses only Node.js built-in modules, so there is nothing to install.
import "./lib/load-env.mjs"; // load local .env (gitignored) before reading NEBIUS_* settings
import http from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { analyseShelf, validateObservations } from "./lib/diff.mjs";
import { buildAllBriefs } from "./lib/briefs.mjs";
import { observeShelf, getNebiusModel, getNebiusBaseUrl, chatCompletionsUrl, getNebiusPlatform } from "./lib/nebius.mjs";
import { fixListToCsv, csvFilename } from "./lib/csv.mjs";
import { validateCustomInput } from "./lib/custom.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 4174;
// Bind all interfaces so Railway / Render / Fly can route traffic to the container.
const HOST = process.env.HOST || "0.0.0.0";
const MAX_BODY = 8 * 1024 * 1024; // 8 MB upload limit

const readJson = (p) => JSON.parse(readFileSync(path.join(ROOT, p), "utf8"));
const scenarios = readJson("data/scenarios.json").scenarios;

export function loadScenario(id) {
  const sc = scenarios.find((s) => s.id === id);
  if (!sc) return null;
  return {
    meta: sc,
    planogram: readJson("data/" + sc.planogram),
    stock: readJson("data/" + sc.stock),
    demoObservations: readJson("data/" + sc.demoObservations),
  };
}

/** Run the deterministic part and attach briefs. */
export function runAnalysis(s, observations, source) {
  const v = validateObservations(observations, s.planogram);
  const result = analyseShelf(s.planogram, s.stock, v.observations);
  return {
    scenario: s.meta,
    source,
    observationWarnings: v.errors,
    observations: v.observations,
    planogram: s.planogram,
    stock: s.stock,
    result,
    briefs: buildAllBriefs(result, s.meta),
  };
}

function send(res, status, body, type = "application/json; charset=utf-8") {
  const data = typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(data);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error("Upload too large (max 8 MB)"), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => {
      let body;
      try { body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {}; }
      catch { reject(Object.assign(new Error("Body must be JSON"), { status: 400 })); return; }
      if (!body || typeof body !== "object" || Array.isArray(body)) { reject(Object.assign(new Error("Body must be a JSON object"), { status: 400 })); return; }
      resolve(body);
    });
    req.on("error", reject);
  });
}

const MIME = { ".mjs": "text/javascript; charset=utf-8", ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json; charset=utf-8" };

function serveStatic(res, urlPath) {
  const rel = urlPath === "/" ? "/index.html" : urlPath;
  const file = path.normalize(path.join(ROOT, "public", rel));
  if (!file.startsWith(path.join(ROOT, "public") + path.sep) || !existsSync(file) || !statSync(file).isFile()) return send(res, 404, { error: "Not found" });
  send(res, 200, readFileSync(file), MIME[path.extname(file)] || "application/octet-stream");
}

export const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  try {
    if (req.method === "GET" && url.pathname === "/favicon.ico") {
      // Small inline SVG icon so browsers don't log a 404 for the favicon.
      return send(res, 200, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#3b2f23"/><rect x="6" y="8" width="8" height="16" rx="2" fill="#d6c3a3"/><rect x="17" y="8" width="8" height="16" rx="2" fill="#8e2f3c"/></svg>', "image/svg+xml");
    }
    if (req.method === "GET" && url.pathname === "/api/health") {
      return send(res, 200, { ok: true, app: "Shelf Dost", liveKeyConfigured: Boolean(process.env.NEBIUS_API_KEY), model: getNebiusModel(), endpoint: chatCompletionsUrl(getNebiusBaseUrl()), platform: getNebiusPlatform() });
    }
    if (req.method === "GET" && url.pathname === "/api/scenarios") {
      return send(res, 200, scenarios.map((sc) => {
        const s = loadScenario(sc.id);
        return { ...sc, planogram: s.planogram, stock: s.stock };
      }));
    }

    // Demo mode: pre-recorded observations for a synthetic shelf. No key needed.
    if (req.method === "POST" && url.pathname === "/api/analyse/demo") {
      const body = await readBody(req);
      const s = loadScenario(body.scenarioId);
      if (!s) return send(res, 404, { error: "Unknown scenario" });
      return send(res, 200, runAnalysis(s, s.demoObservations.observations, { mode: "demo", label: "Demo mode: pre-recorded observations for the synthetic image (no model call)" }));
    }

    // Live mode: send the photo to Nemotron 3.5 Super VL on Nebius Token Factory.
    if (req.method === "POST" && url.pathname === "/api/analyse/live") {
      const body = await readBody(req);
      const s = loadScenario(body.scenarioId);
      if (!s) return send(res, 404, { error: "Unknown scenario" });
      // Session key from the browser wins for this request only; otherwise use the environment.
      const headerKey = typeof req.headers["x-nebius-key"] === "string" ? req.headers["x-nebius-key"].trim() : "";
      const apiKey = headerKey || process.env.NEBIUS_API_KEY || "";
      if (!apiKey) return send(res, 400, { error: "Live mode needs a Nebius API key. Set NEBIUS_API_KEY or paste a key in the session key box. Demo mode works without a key." });

      let imageDataUrl = body.imageDataUrl;
      if (!imageDataUrl) {
        // Use the built-in synthetic PNG for this scenario.
        const png = readFileSync(path.join(ROOT, "public/shelves", s.meta.id + ".png"));
        imageDataUrl = "data:image/png;base64," + png.toString("base64");
      }
      if (typeof imageDataUrl !== "string" || !/^data:image\/(png|jpeg|jpg|webp);base64,/.test(imageDataUrl)) {
        return send(res, 400, { error: "Image must be a PNG, JPEG or WebP photo" });
      }
      let out;
      try {
        out = await observeShelf({ apiKey, imageDataUrl, planogram: s.planogram });
      } catch (e) {
        const message = e.name === "AbortError" ? getNebiusPlatform().product + " took too long to answer (timed out). Try again." : String(e.message || "Live analysis failed");
        return send(res, 502, { error: message.split(apiKey).join("[REDACTED]") });
      }
      const payload = runAnalysis(s, out.parsed, {
        mode: "live",
        label: "Live mode: observations from " + getNebiusPlatform().modelLabel + " on " + getNebiusPlatform().product,
        model: out.model,
        endpoint: out.endpoint,
        usage: out.usage,
        latencyMs: out.telemetry.latencyMs,
        telemetry: out.telemetry,
      });
      return send(res, 200, payload);
    }


    // Custom planogram / stock: recompute the deterministic diff with edited numbers.
    // Uses the supplied observations (for example the last live result) or the scenario's demo observations.
    if (req.method === "POST" && url.pathname === "/api/analyse/custom") {
      const body = await readBody(req);
      const s = loadScenario(body.scenarioId);
      if (!s) return send(res, 404, { error: "Unknown scenario" });
      const planogram = body.planogram ?? s.planogram;
      const stock = body.stock ?? s.stock;
      const observations = body.observations ?? s.demoObservations.observations;
      const v = validateCustomInput({ planogram, stock, observations });
      if (!v.ok) return send(res, 400, { error: "Custom input is not valid", details: v.errors });
      const list = Array.isArray(observations) ? observations : observations.observations;
      const custom = { meta: { ...s.meta }, planogram, stock };
      const payload = runAnalysis(custom, list, {
        mode: body.observations ? (body.observationMode === "live" ? "live" : "demo") : "demo",
        custom: true,
        label: "Custom planogram/stock: deterministic recalculation" + (body.observations ? " on the last shelf observations" : " on the scenario's pre-recorded demo observations"),
      });
      return send(res, 200, payload);
    }

    // CSV export of the ranked fix list. Body is the same as /api/analyse/custom (or just {scenarioId} for demo).
    if (req.method === "POST" && url.pathname === "/api/export/csv") {
      const body = await readBody(req);
      const s = loadScenario(body.scenarioId);
      if (!s) return send(res, 404, { error: "Unknown scenario" });
      const planogram = body.planogram ?? s.planogram;
      const stock = body.stock ?? s.stock;
      const observations = body.observations ?? s.demoObservations.observations;
      const v = validateCustomInput({ planogram, stock, observations });
      if (!v.ok) return send(res, 400, { error: "Custom input is not valid", details: v.errors });
      const list = Array.isArray(observations) ? observations : observations.observations;
      const payload = runAnalysis({ meta: s.meta, planogram, stock }, list, { mode: "export" });
      const csv = fixListToCsv(payload.result, { scenario: s.meta });
      res.writeHead(200, {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${csvFilename(s.meta.id)}"`,
        "Cache-Control": "no-store",
      });
      return res.end(csv);
    }

    if (req.method === "GET") return serveStatic(res, url.pathname);
    send(res, 405, { error: "Method not allowed" });
  } catch (e) {
    send(res, e.status || 500, { error: e.message || "Server error" });
  }
});

// Start only when run directly (tests import the server without listening twice).
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  server.listen(PORT, HOST, () => {
    console.log(`Shelf Dost listening on ${HOST}:${PORT} (open http://localhost:${PORT})`);
    console.log(process.env.NEBIUS_API_KEY ? "Live Nebius mode: NEBIUS_API_KEY found in environment." : "Demo mode ready. Live mode needs NEBIUS_API_KEY (or a session key in the browser).");
  });
}
