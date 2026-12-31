// Nebius Token Factory client (OpenAI-compatible chat completions).
import { loadedFromEnvFile } from "./load-env.mjs"; // must run before NEBIUS_* settings are read
import { isAiCloud, aiCloudBaseUrl, checkAiCloudBase, profileForModel, AI_CLOUD_PROFILES } from "./ai-cloud.mjs";
// Calls Nebius DIRECTLY — no third-party router or provider.
//
// Endpoint: the current Token Factory docs (https://docs.tokenfactory.nebius.com/quickstart)
// give the base URL https://api.tokenfactory.nebius.com/v1/. The older
// https://api.studio.nebius.com/v1/ host still answers, so it is kept as a fallback.
// Model: nvidia/Nemotron-3.5-Super-VL (modelId on https://nebius.com/models/nvidia/Nemotron-3.5-Super-VL).
//
// The API key comes from the NEBIUS_API_KEY environment variable, or is passed in
// for one request from the browser's session-only key box. It is never written to disk.

export const DEFAULT_NEBIUS_BASE_URL = "https://api.tokenfactory.nebius.com/v1";
export const getNebiusBaseUrl = () => isAiCloud()
  ? (process.env.NEBIUS_BASE_URL ? aiCloudBaseUrl(process.env.NEBIUS_BASE_URL) : "https://endpoint-not-set.invalid/v1")
  : (process.env.NEBIUS_BASE_URL || DEFAULT_NEBIUS_BASE_URL);
export const NEBIUS_BASE_URL = getNebiusBaseUrl();
export const NEBIUS_FALLBACK_BASE_URL = "https://api.studio.nebius.com/v1";
export const DEFAULT_NEBIUS_MODEL = "nvidia/Nemotron-3.5-Super-VL";
export const getNebiusModel = () => (process.env.NEBIUS_MODEL || "").trim() || (isAiCloud() ? AI_CLOUD_PROFILES.nemotron.servedName : DEFAULT_NEBIUS_MODEL);

/** Names shown on screen for the chosen Nebius product. */
export function getNebiusPlatform() {
  if (!isAiCloud()) return { id: "token-factory", product: "Nebius Token Factory", modelLabel: "NVIDIA Nemotron 3.5 Super VL" };
  const model = getNebiusModel();
  return { id: "ai-cloud", product: "Nebius AI Cloud", modelLabel: profileForModel(model)?.label || model };
}
const product = () => getNebiusPlatform().product;
export const NEBIUS_MODEL = getNebiusModel();

/** Public list prices for Nemotron 3.5 Super VL on Token Factory (USD per 1M tokens). */
export const PRICE_USD_PER_M = { input: 0.30, output: 0.90 };

export function chatCompletionsUrl(base = getNebiusBaseUrl()) {
  return base.replace(/\/+$/, "") + "/chat/completions";
}

/** Prompt that asks the vision-language model for strict JSON shelf observations. */
export function buildObservationPrompt(planogram) {
  const layout = planogram.shelves.map((row) => ({
    shelf: row.shelf,
    slots: row.slots.map((s) => ({ slot: s.slot, plannedSku: s.sku, plannedFacings: s.facings })),
  }));
  const products = planogram.products.map((p) => ({ sku: p.sku, name: p.name, label: p.label }));
  return [
    "You are a retail shelf auditor. Look at the shelf photo.",
    "The bay is split into shelves (1 = top) and slots (1 = left). Small labels like S1-2 in the photo mark shelf-slot positions; if there are no labels, count shelves top to bottom and slots left to right.",
    "Known products (SKU, name, label text on pack):",
    JSON.stringify(products),
    "Planned layout:",
    JSON.stringify(layout),
    "For EVERY planned slot, report what is actually on the shelf:",
    '- "sku": the SKU of the product in that slot, or null if the slot is empty.',
    '- "facings": how many units of that product face the front (0 if empty).',
    '- "priceTag": true if a price tag/label is visible on the shelf edge under that slot, else false.',
    '- "confidence": your confidence from 0 to 1.',
    "Reply with JSON only, no markdown, in this shape:",
    '{"observations":[{"shelf":1,"slot":1,"sku":"...","facings":3,"priceTag":true,"confidence":0.9}]}',
  ].join("\n");
}

/** Build the exact request (URL, headers, body) for one shelf photo. */
export function buildObservationRequest({ apiKey, imageDataUrl, planogram, base = getNebiusBaseUrl(), model = getNebiusModel() }) {
  if (!apiKey) throw new Error("No Nebius API key provided");
  if (isAiCloud()) checkAiCloudBase(base);
  if (!/^data:image\/(png|jpeg|jpg|webp);base64,/.test(imageDataUrl || "")) {
    throw new Error("Image must be a PNG, JPEG or WebP data URL");
  }
  const body = {
    model,
    temperature: 0,
    // Nemotron 3.5 Super VL reasons by default, and reasoning shares this budget with the answer.
    max_tokens: Number(process.env.NEBIUS_MAX_TOKENS) || 8192,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: "You extract structured retail shelf data from photos. Output valid JSON only." },
      {
        role: "user",
        content: [
          { type: "text", text: buildObservationPrompt(planogram) },
          { type: "image_url", image_url: { url: imageDataUrl.replace(/^data:image\/jpg;/, "data:image/jpeg;") } },
        ],
      },
    ],
  };
  if (isAiCloud()) {
    // The endpoint has a 16,384-token window, so leave room for the photo and prompt.
    const wanted = Number(process.env.NEBIUS_MAX_TOKENS);
    body.max_tokens = Number.isInteger(wanted) && wanted > 0 ? Math.min(wanted, 8192) : 6144;
    if (model === AI_CLOUD_PROFILES.nemotron.servedName) {
      // NVIDIA's recommended sampling for vision, with medium reasoning effort to save tokens.
      body.temperature = 0.6;
      body.top_p = 0.95;
      body.chat_template_kwargs = (process.env.NEBIUS_THINKING || "").trim().toLowerCase() === "off"
        ? { enable_thinking: false }
        : { enable_thinking: true, medium_effort: true };
    } else if (model === AI_CLOUD_PROFILES.qwen.servedName && !wanted) {
      // Qwen3-VL-8B-Instruct does not reason first, so a smaller budget is enough.
      body.max_tokens = 3072;
    }
  }
  return {
    url: chatCompletionsUrl(base),
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body,
  };
}

// ---------------------------------------------------------------------------
// JSON extraction and repair
// ---------------------------------------------------------------------------

/** Find the first balanced {...} or [...] block in text, ignoring braces inside strings. */
function firstBalancedBlock(text) {
  const start = text.search(/[\[{]/);
  if (start < 0) return null;
  const open = text[start];
  const close = open === "{" ? "}" : "]";
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === open) depth++;
    else if (ch === close) {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return text.slice(start); // unbalanced: let the repair step try to close it
}

/** Light repairs for common model-output slips. Never changes text inside strings. */
export function repairJson(src) {
  let out = "";
  let inStr = false, esc = false, smartOpened = false;
  for (let i = 0; i < src.length; i++) {
    let ch = src[i];
    if (inStr) {
      // A smart closing quote ends a string that a smart quote opened.
      if (!esc && smartOpened && (ch === "“" || ch === "”")) { inStr = false; smartOpened = false; out += '"'; continue; }
      out += ch;
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    // Smart quotes used as string delimiters -> normal quotes
    if (ch === "\u201C" || ch === "\u201D") { ch = '"'; smartOpened = true; }
    if (ch === '"') { inStr = true; out += ch; continue; }
    // Python-style literals outside strings
    const rest = src.slice(i);
    const lit = rest.match(/^(True|False|None)\b/);
    if (lit) {
      out += { True: "true", False: "false", None: "null" }[lit[1]];
      i += lit[1].length - 1;
      continue;
    }
    // Line comments
    if (ch === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== "\n") i++;
      out += "\n";
      continue;
    }
    out += ch;
  }
  // Trailing commas before } or ]
  out = out.replace(/,(\s*[}\]])/g, "$1");
  // Close brackets left open (truncated reply)
  const stack = [];
  inStr = false; esc = false;
  for (const ch of out) {
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{" || ch === "[") stack.push(ch);
    else if (ch === "}" || ch === "]") stack.pop();
  }
  if (inStr) out += '"';
  out = out.replace(/,\s*$/, "");
  while (stack.length) out += stack.pop() === "{" ? "}" : "]";
  return out;
}

/**
 * Pull JSON out of a model reply. Handles plain JSON, ```json fences, prose
 * before/after the JSON, trailing commas, smart quotes, Python literals and
 * mildly truncated output. Throws if nothing usable can be recovered.
 */
export function parseModelJson(text) {
  if (typeof text !== "string" || !text.trim()) throw new Error("Model reply was empty");
  let t = text.replace(/^\uFEFF/, "").trim();
  // Remove <think>...</think> reasoning blocks if a model includes them.
  t = t.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  // Some chat templates open the reasoning block themselves, so only </think> appears.
  const thinkEnd = t.toLowerCase().lastIndexOf("</think>");
  if (thinkEnd >= 0) t = t.slice(thinkEnd + "</think>".length).trim();
  const fence = t.match(/```(?:json|javascript|js)?\s*([\s\S]*?)\s*```/i);
  if (fence) t = fence[1].trim();
  try { return JSON.parse(t); } catch { /* keep trying */ }
  const block = firstBalancedBlock(t);
  if (!block) throw new Error("Model reply did not contain JSON");
  try { return JSON.parse(block); } catch { /* keep trying */ }
  return JSON.parse(repairJson(block));
}

/** Estimated cost in USD from token usage. Returns null if usage is missing. */
export function estimateCostUsd(usage) {
  if (!usage || !Number.isFinite(Number(usage.prompt_tokens)) || !Number.isFinite(Number(usage.completion_tokens))) return null;
  const cost = (Number(usage.prompt_tokens) * PRICE_USD_PER_M.input + Number(usage.completion_tokens) * PRICE_USD_PER_M.output) / 1e6;
  return Math.round(cost * 1e6) / 1e6;
}

// ---------------------------------------------------------------------------
// HTTP call with one retry
// ---------------------------------------------------------------------------

async function postOnce(req, fetchImpl, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(req.url, {
      method: req.method,
      headers: req.headers,
      body: JSON.stringify(req.body),
      signal: controller.signal,
      // Never follow a redirect with the key attached.
      ...(isAiCloud() ? { redirect: "error" } : {}),
    });
    if (!isAiCloud()) return res;
    // Keep the time limit running while the reply is read.
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      if (controller.signal.aborted) throw Object.assign(new Error("aborted"), { name: "AbortError" });
      return { ok: false, status: res.status, text: async () => detail };
    }
    let json = null;
    try { json = await res.json(); } catch { if (controller.signal.aborted) throw Object.assign(new Error("aborted"), { name: "AbortError" }); }
    return { ok: true, status: res.status, json: async () => json };
  } finally {
    clearTimeout(timer);
  }
}

/** A simpler second try on AI Cloud: no reasoning, and optionally no forced JSON mode. */
function simplerAiCloudRequest(req, { dropJsonMode = false } = {}) {
  const body = { ...req.body };
  if (body.chat_template_kwargs) body.chat_template_kwargs = { enable_thinking: false };
  if (dropJsonMode) {
    delete body.response_format;
    body.max_tokens = Math.min(body.max_tokens, 2048);
  }
  return { ...req, body };
}

const scrub = (text, key) => {
  let s = String(text || "");
  if (key) s = s.split(key).join("[REDACTED]");
  return s.replace(/Bearer\s+[^\s"']+/gi, "Bearer [REDACTED]");
};

const isTransient = (status) => status === 429 || (status >= 500 && status <= 599);

function userMessageForStatus(status, detail) {
  if (isAiCloud()) {
    if (status === 401 || status === 403) return "Nebius AI Cloud rejected the endpoint token (HTTP " + status + "). Check NEBIUS_API_KEY in .env.";
    if (status === 404) return "Nebius AI Cloud could not find the model or endpoint (HTTP 404). Check NEBIUS_MODEL and NEBIUS_BASE_URL.";
    if (status >= 500) return "Nebius AI Cloud had a server error (HTTP " + status + "), even after one retry. The model may still be starting, or the endpoint may have stopped. Check the endpoint in the Nebius console.";
  }
  if (status === 401 || status === 403) return "Nebius rejected the API key (HTTP " + status + "). Check NEBIUS_API_KEY or the session key.";
  if (status === 402) return "Nebius reports no remaining credit (HTTP 402). Add credit or use Demo mode.";
  if (status === 404) return "Nebius could not find the model or endpoint (HTTP 404). Check NEBIUS_MODEL.";
  if (status === 429) return "Nebius rate limit reached (HTTP 429), even after one retry. Wait a moment and try again.";
  if (status >= 500) return `${product()} had a server error (HTTP ${status}), even after one retry. Try again shortly.`;
  return `${product()} returned HTTP ${status}${detail ? ": " + detail.slice(0, 200) : ""}`;
}

function fail(message, extra = {}) {
  return Object.assign(new Error(message), extra);
}

/**
 * Call Nebius Token Factory directly and return parsed observations + telemetry.
 * - If the primary host cannot be reached at all (network error), try the fallback host.
 * - One automatic retry on transient HTTP 429/5xx or on malformed/unparseable model output.
 * - Clear, user-facing error messages.
 * fetchImpl and sleepImpl can be replaced in tests.
 */
export async function observeShelf({
  apiKey, imageDataUrl, planogram, fetchImpl = fetch, base = getNebiusBaseUrl(),
  timeoutMs = isAiCloud() ? (Number(process.env.NEBIUS_TIMEOUT_SECONDS) > 0 ? Math.min(Number(process.env.NEBIUS_TIMEOUT_SECONDS), 280) * 1000 : 240000) : 90000, retryDelayMs = 800, sleepImpl = (ms) => new Promise((r) => setTimeout(r, ms)),
}) {
  const started = Date.now();
  let req = buildObservationRequest({ apiKey, imageDataUrl, planogram, base });
  let attempts = 0;
  let retried = false;
  let lastProblem = null;
  const usageTotal = { prompt_tokens: 0, completion_tokens: 0, seen: false };

  for (let attempt = 1; attempt <= 2; attempt++) {
    attempts = attempt;
    let res;
    try {
      res = await postOnce(req, fetchImpl, timeoutMs);
    } catch (e) {
      // Network failure on the documented host: try the fallback host once.
      // A timeout is not retried on the fallback host: the first request may already have been billed.
      if (e.name !== "AbortError" && req.url.startsWith(DEFAULT_NEBIUS_BASE_URL) && !process.env.NEBIUS_BASE_URL) {
        req = buildObservationRequest({ apiKey, imageDataUrl, planogram, base: NEBIUS_FALLBACK_BASE_URL });
        try { res = await postOnce(req, fetchImpl, timeoutMs); }
        catch (e2) { throw fail("Could not reach Nebius Token Factory. Check the internet connection and try again.", { cause: e2, attempts }); }
      } else if (e.name === "AbortError") {
        throw fail(product() + " took too long to answer (timed out). Try again." + (isAiCloud() ? " If it happens again, set NEBIUS_THINKING=off in .env." : ""), { attempts });
      } else {
        throw fail("Could not reach " + product() + ". Check the internet connection and try again.", { cause: e, attempts });
      }
    }

    if (!res.ok) {
      const detail = scrub(await res.text().catch(() => ""), apiKey);
      if (isAiCloud() && (res.status === 400 || res.status === 422) && attempt === 1) {
        // vLLM refused a setting. Try once more with the plainest request.
        retried = true;
        lastProblem = "HTTP " + res.status + ", retried with a simpler request";
        req = simplerAiCloudRequest(req, { dropJsonMode: true });
        continue;
      }
      if (isTransient(res.status) && attempt === 1) {
        retried = true;
        lastProblem = `HTTP ${res.status}`;
        await sleepImpl(retryDelayMs);
        continue;
      }
      throw fail(userMessageForStatus(res.status, detail), { status: res.status, attempts, retried });
    }

    let json;
    try { json = await res.json(); }
    catch { json = null; }
    if (json?.usage) {
      usageTotal.prompt_tokens += Number(json.usage.prompt_tokens) || 0;
      usageTotal.completion_tokens += Number(json.usage.completion_tokens) || 0;
      usageTotal.seen = true;
    }
    const content = json?.choices?.[0]?.message?.content;
    const cutOff = isAiCloud() && json?.choices?.[0]?.finish_reason === "length";
    let parsed;
    try {
      if (cutOff) throw new Error("Reply was cut off at the token limit");
      parsed = parseModelJson(typeof content === "string" ? content : content == null ? "" : JSON.stringify(content));
      const list = Array.isArray(parsed) ? parsed : parsed?.observations;
      if (!Array.isArray(list)) throw new Error("JSON has no observations array");
      if (isAiCloud() && !list.length) throw new Error("No observations in the reply");
    } catch (e) {
      if (attempt === 1) {
        retried = true;
        lastProblem = cutOff ? "reply cut off at the token limit" : "malformed model output";
        if (isAiCloud()) req = simplerAiCloudRequest(req);
        await sleepImpl(retryDelayMs);
        continue;
      }
      throw fail((isAiCloud() ? "The model" : "Nemotron") + " returned output that could not be read as shelf data, even after one retry. Try again, or use a clearer photo." + (cutOff ? " The reply hit the token limit." : ""), { attempts, retried, cause: e });
    }

    const usage = usageTotal.seen ? { prompt_tokens: usageTotal.prompt_tokens, completion_tokens: usageTotal.completion_tokens } : null;
    return {
      parsed,
      usage,
      model: json.model || getNebiusModel(),
      endpoint: req.url,
      telemetry: {
        model: json.model || getNebiusModel(),
        requestedModel: getNebiusModel(),
        endpoint: req.url,
        latencyMs: Date.now() - started,
        promptTokens: usage ? usage.prompt_tokens : null,
        completionTokens: usage ? usage.completion_tokens : null,
        // AI Cloud bills GPU time, not tokens, so no per-token cost is shown there.
        estimatedCostUsd: isAiCloud() ? null : estimateCostUsd(usage),
        priceUsdPerM: isAiCloud() ? null : PRICE_USD_PER_M,
        ...(isAiCloud() ? { platform: "ai-cloud", product: product(), modelLabel: getNebiusPlatform().modelLabel, thinking: req.body.chat_template_kwargs?.enable_thinking ? "medium" : "off" } : {}),
        attempts,
        retried,
        retryReason: retried ? lastProblem : null,
      },
    };
  }
  throw fail(product() + " did not return a usable answer.", { attempts, retried });
}
