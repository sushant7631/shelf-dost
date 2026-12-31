// Shelf Dost static build: answers the page's "/api/..." requests inside the browser.
//
// GitHub Pages only serves files, so there is no server here. The existing page
// (app.js) still calls fetch("/api/..."). This file catches those calls and runs
// the same diff, brief and CSV code that server.mjs uses.
//
// Live mode is not available in this build. Nebius does not document browser
// (CORS) access to its API, so Live mode stays on the local server.
// No API key is stored or sent anywhere.

import { analyseShelf, validateObservations } from "./lib/diff.mjs";
import { buildAllBriefs } from "./lib/briefs.mjs";
import { fixListToCsv, csvFilename } from "./lib/csv.mjs";
import { validateCustomInput } from "./lib/custom.mjs";
import { scenarios } from "./data/scenarios.mjs";

const LIVE_NOTE = "Live mode runs from the local server. Clone the repository, run node server.mjs and open http://localhost:4174. Demo mode works here with no key.";

// Same shape as loadScenario() in server.mjs.
function loadScenario(id) {
  return scenarios.find((s) => s.meta.id === id) || null;
}

// Same steps as runAnalysis() in server.mjs.
function runAnalysis(s, observations, source) {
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

// Build a normal Response object, so app.js can use it unchanged.
function reply(status, body, headers = { "Content-Type": "application/json; charset=utf-8" }) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return new Response(text, { status, headers });
}

// Shared checks for the custom editor and the CSV export.
function customInputs(s, body) {
  const planogram = body.planogram ?? s.planogram;
  const stock = body.stock ?? s.stock;
  const observations = body.observations ?? s.demoObservations.observations;
  const v = validateCustomInput({ planogram, stock, observations });
  if (!v.ok) return { error: reply(400, { error: "Custom input is not valid", details: v.errors }) };
  const list = Array.isArray(observations) ? observations : observations.observations;
  return { planogram, stock, list };
}

function handle(path, options) {
  const method = (options.method || "GET").toUpperCase();

  if (method === "GET" && path === "/api/health") {
    return reply(200, { ok: true, app: "Shelf Dost", liveKeyConfigured: false, static: true, platform: { id: "ai-cloud", product: "Nebius AI Cloud", modelLabel: "NVIDIA Nemotron 3.5 Super VL" } });
  }
  if (method === "GET" && path === "/api/scenarios") {
    return reply(200, scenarios.map((s) => ({ ...s.meta, planogram: s.planogram, stock: s.stock })));
  }
  if (method !== "POST") return reply(404, { error: "Not found" });

  const body = options.body ? JSON.parse(options.body) : {};
  if (!body || typeof body !== "object" || Array.isArray(body)) return reply(400, { error: "Body must be a JSON object" });
  const s = loadScenario(body.scenarioId);
  if (!s) return reply(404, { error: "Unknown scenario" });

  if (path === "/api/analyse/demo") {
    return reply(200, runAnalysis(s, s.demoObservations.observations, {
      mode: "demo",
      label: "Demo mode: pre-recorded observations for the synthetic image (no model call)",
    }));
  }

  if (path === "/api/analyse/live") {
    return reply(400, { error: LIVE_NOTE });
  }

  if (path === "/api/analyse/custom") {
    const c = customInputs(s, body);
    if (c.error) return c.error;
    return reply(200, runAnalysis({ meta: { ...s.meta }, planogram: c.planogram, stock: c.stock }, c.list, {
      mode: body.observations ? (body.observationMode === "live" ? "live" : "demo") : "demo",
      custom: true,
      label: "Custom planogram/stock: deterministic recalculation" + (body.observations ? " on the last shelf observations" : " on the scenario's pre-recorded demo observations"),
    }));
  }

  if (path === "/api/export/csv") {
    const c = customInputs(s, body);
    if (c.error) return c.error;
    const payload = runAnalysis({ meta: s.meta, planogram: c.planogram, stock: c.stock }, c.list, { mode: "export" });
    return reply(200, fixListToCsv(payload.result, { scenario: s.meta }), {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${csvFilename(s.meta.id)}"`,
    });
  }

  return reply(404, { error: "Not found" });
}

// Catch "/api/..." calls. Everything else uses the browser's normal fetch.
const realFetch = window.fetch.bind(window);
window.fetch = async (input, options = {}) => {
  if (typeof input === "string" && input.startsWith("/api/")) {
    try { return handle(input, options); }
    catch (e) { return reply(500, { error: e.message || "Something went wrong" }); }
  }
  return realFetch(input, options);
};

// Start the existing page script only after the catcher above is in place.
const script = document.createElement("script");
script.src = "app.js";
document.body.appendChild(script);
