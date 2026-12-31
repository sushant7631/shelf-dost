// Shelf Dost front end. Talks only to this app's own server.
// A session API key, if typed, lives in a JavaScript variable in this tab only.
// It is never put in localStorage, cookies, or the URL.

let scenarios = [];
let selected = null;
let lastResult = null;
let lang = "en";
let sessionKey = ""; // memory only
let uploadedDataUrl = null;
let liveKeyConfigured = false;
let liveProduct = "Nebius Token Factory";
let liveModel = "Nemotron 3.5 Super VL";
let aiCloud = false;

// Show the Nebius product the server is set up for (Token Factory or AI Cloud).
function applyPlatform(p) {
  if (!p || p.id !== "ai-cloud") return;
  aiCloud = true;
  liveProduct = p.product;
  liveModel = p.modelLabel;
  document.querySelector('input[name="mode"][value="live"]').nextSibling.textContent = " Live " + liveProduct;
  const footer = document.querySelector("footer");
  for (const node of footer.childNodes) {
    if (node.nodeType === 3) node.textContent = node.textContent.replace("core AI on Nebius Token Factory (NVIDIA Nemotron 3.5 Super VL)", "core AI on " + liveProduct + " (" + liveModel + ")");
  }
}
let lastObservations = null; // observations behind the current result (demo or live)
let lastObservationMode = "demo";
let customActive = false;
let baseResult = null; // last non-custom result, for reset
let resultPhoto = null; // the uploaded photo behind the result on screen, if any

const $ = (id) => document.getElementById(id);

async function init() {
  const health = await fetch("/api/health").then((r) => r.json());
  liveKeyConfigured = health.liveKeyConfigured;
  applyPlatform(health.platform);
  scenarios = await fetch("/api/scenarios").then((r) => r.json());
  selected = scenarios[0].id;
  renderCards();
  updateLiveHint();
}

function renderCards() {
  const box = $("scenarioCards");
  box.innerHTML = "";
  for (const sc of scenarios) {
    const b = document.createElement("button");
    b.className = "card" + (sc.id === selected ? " selected" : "");
    b.innerHTML = `<img src="${sc.image}" alt="${sc.name}" /><div class="body"><strong>${sc.name}</strong><span>${sc.bay}</span><p class="hint">${sc.summary}</p></div>`;
    b.setAttribute("aria-pressed", sc.id === selected ? "true" : "false");
    b.onclick = () => { selected = sc.id; uploadedDataUrl = null; photoLoading = Promise.resolve(); $("photo").value = ""; renderCards(); };
    box.appendChild(b);
  }
}

function mode() {
  return document.querySelector('input[name="mode"]:checked').value;
}

function updateLiveHint() {
  $("liveBox").hidden = mode() !== "live";
  $("liveHint").textContent = liveKeyConfigured
    ? "The server has NEBIUS_API_KEY, so Live mode is ready. With no upload, the selected synthetic image is sent to " + liveModel + "."
    : "No NEBIUS_API_KEY on the server. Paste a session key to use Live mode, or stay in Demo mode.";
  const badge = $("modeBadge");
  badge.textContent = mode() === "live" ? "Live mode · " + liveProduct : "Demo mode · no key needed";
  badge.className = "badge " + mode();
}

document.querySelectorAll('input[name="mode"]').forEach((r) => r.addEventListener("change", updateLiveHint));
$("sessionKey").addEventListener("input", (e) => { sessionKey = e.target.value.trim(); });
// Phone photos can be larger than the 8 MB upload limit, so big ones are scaled down first.
async function photoToDataUrl(f) {
  const raw = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Could not read that photo"));
    reader.readAsDataURL(f);
  });
  if (f.size <= 2 * 1024 * 1024) return raw;
  const img = new Image();
  img.src = raw;
  await img.decode();
  const scale = Math.min(1, 2048 / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.9);
}

let photoLoading = Promise.resolve();
$("photo").addEventListener("change", (e) => {
  const f = e.target.files[0];
  uploadedDataUrl = null;
  if (!f) { photoLoading = Promise.resolve(); return; }
  photoLoading = photoToDataUrl(f).then((url) => { if ($("photo").files[0] === f) uploadedDataUrl = url; });
  photoLoading.catch(() => {});
});

$("runBtn").addEventListener("click", run);

async function run() {
  $("error").hidden = true;
  $("runBtn").disabled = true;
  $("runBtn").textContent = mode() === "live" ? (aiCloud ? "Asking the model on Nebius AI Cloud…" : "Asking Nemotron on Nebius…") : "Analysing…";
  try {
    let res;
    let sentPhoto = null;
    if (mode() === "demo") {
      res = await fetch("/api/analyse/demo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scenarioId: selected }) });
    } else {
      const headers = { "Content-Type": "application/json" };
      if (sessionKey) headers["X-Nebius-Key"] = sessionKey;
      await photoLoading;
      sentPhoto = uploadedDataUrl;
      res = await fetch("/api/analyse/live", { method: "POST", headers, body: JSON.stringify({ scenarioId: selected, imageDataUrl: sentPhoto || undefined }) });
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Request failed");
    lastResult = data;
    baseResult = data;
    resultPhoto = data.source.mode === "live" ? sentPhoto : null;
    lastObservations = data.observations;
    lastObservationMode = data.source.mode;
    customActive = false;
    fillEditors(data.planogram, data.stock);
    $("customStatus").textContent = "";
    $("customErrors").hidden = true;
    render(data);
  } catch (e) {
    $("error").textContent = e.message;
    $("error").hidden = false;
  } finally {
    $("runBtn").disabled = false;
    $("runBtn").textContent = "Analyse shelf";
  }
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const money = (n) => "A$" + Number(n).toFixed(2);

function render(d) {
  $("results").hidden = false;
  const sc = scenarios.find((s) => s.id === d.scenario.id);
  $("shelfImg").src = resultPhoto && d.source.mode === "live" ? resultPhoto : sc.image;
  let src = d.source.label;
  if (d.source.mode === "live" && d.source.model) {
    src += ` · model ${d.source.model} · ${d.source.endpoint} · ${d.source.latencyMs} ms`;
    if (d.source.usage) src += ` · tokens in ${d.source.usage.prompt_tokens} / out ${d.source.usage.completion_tokens}`;
  }
  if (d.observationWarnings && d.observationWarnings.length) src += " · warnings: " + d.observationWarnings.join("; ");
  if (d.source.custom) src += " · custom planogram/stock applied";
  $("sourceLine").textContent = src;
  renderTelemetry(d);

  const names = Object.fromEntries(d.planogram.products.map((p) => [p.sku, p.name]));
  $("slotGrid").innerHTML = d.result.slots.map((s) => {
    const cls = s.compliant ? "ok" : (s.issues && s.issues[0]) || s.status || "not_observed";
    const seen = s.status === "not_observed" ? "not reported" : s.observedSku ? `${names[s.observedSku] || s.observedSku} ×${s.observedFacings}` : "empty";
    const issues = s.compliant ? "OK" : (s.issues || []).map((i) => i.replace(/_/g, " ")).join(", ");
    return `<div class="slot ${cls}"><b>S${s.shelf}-${s.slot} · plan: ${esc(names[s.plannedSku])} ×${s.plannedFacings}</b>Seen: ${esc(seen)}${s.priceTag === false ? " · no tag" : ""}<br />${esc(issues)}${s.lowConfidence ? " · low confidence, please check" : ""}</div>`;
  }).join("");

  const r = d.result;
  $("kpiCompliance").textContent = r.complianceScore + "%";
  $("kpiFill").textContent = r.facingFillRate + "%";
  $("kpiLost").textContent = money(r.estimatedDailyLostSalesAud);
  const c = r.alertCounts;
  $("kpiAlerts").textContent = r.fixList.length;
  $("kpiAlerts").title = `Out of stock ${c.out_of_stock}, low facing ${c.low_facing}, misplaced ${c.misplaced}, price tag missing ${c.price_tag_missing}`;

  $("fixTable").querySelector("tbody").innerHTML = r.fixList.map((a) =>
    `<tr><td>${a.rank}</td><td>S${a.shelf}-${a.slot}</td><td>${esc(a.label)}</td><td>${esc(a.product)}</td><td>${a.backroomUnits}</td><td>${money(a.lostSalesAud)}</td><td>${esc(a.action)}</td></tr>`
  ).join("") || `<tr><td colspan="7">Nothing to fix.</td></tr>`;

  $("planoJson").textContent = JSON.stringify(d.planogram, null, 2);
  $("stockJson").textContent = JSON.stringify(d.stock, null, 2);
  showBrief();
  $("results").scrollIntoView({ behavior: "smooth" });
}

function showBrief() {
  if (lastResult) $("brief").textContent = lastResult.briefs[lang];
}

document.querySelectorAll(".tab[data-lang]").forEach((t) => t.addEventListener("click", () => {
  lang = t.dataset.lang;
  document.querySelectorAll(".tab[data-lang]").forEach((x) => { x.classList.toggle("active", x === t); x.setAttribute("aria-selected", x === t ? "true" : "false"); });
  showBrief();
}));

$("copyBtn").addEventListener("click", async () => {
  if (!lastResult) return;
  try { await navigator.clipboard.writeText(lastResult.briefs[lang]); $("copyBtn").textContent = "Copied"; setTimeout(() => ($("copyBtn").textContent = "Copy brief"), 1200); } catch {}
});

// ---------- Live telemetry ----------
function renderTelemetry(d) {
  const box = $("telemetry");
  const t = d.source && d.source.telemetry;
  if (!t) { box.hidden = true; box.innerHTML = ""; return; }
  const cost = t.estimatedCostUsd === null || t.estimatedCostUsd === undefined ? "n/a" : "US$" + Number(t.estimatedCostUsd).toFixed(6);
  const items = [
    ["Model", t.model],
    ["Endpoint", t.endpoint],
    ["Latency", t.latencyMs + " ms"],
    ["Prompt tokens", t.promptTokens ?? "n/a"],
    ["Completion tokens", t.completionTokens ?? "n/a"],
    t.platform === "ai-cloud" ? ["Runs on", "Nebius AI Cloud GPU endpoint"] : ["Estimated cost", cost],
    ["Attempts", t.attempts + (t.retried ? " (retried after " + t.retryReason + ")" : "")],
  ];
  box.innerHTML = items.map(([k, v]) => `<div><b>${esc(k)}</b>${esc(v)}</div>`).join("");
  box.hidden = false;
}

// ---------- CSV export ----------
function currentRequestBody() {
  // Always use the scenario of the result on screen, even if another card was clicked since.
  const body = { scenarioId: lastResult ? lastResult.scenario.id : selected };
  if (customActive && lastResult) {
    body.planogram = lastResult.planogram;
    body.stock = lastResult.stock;
  }
  if (lastObservations) {
    body.observations = lastObservations;
    body.observationMode = lastObservationMode;
  }
  return body;
}

$("csvBtn").addEventListener("click", async () => {
  if (!lastResult) return;
  $("error").hidden = true;
  try {
    const res = await fetch("/api/export/csv", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(currentRequestBody()) });
    if (!res.ok) throw new Error("CSV export failed");
    const blob = await res.blob();
    const cd = res.headers.get("Content-Disposition") || "";
    const name = (cd.match(/filename="([^"]+)"/) || [])[1] || "shelf-dost-fix-list.csv";
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (e) {
    $("error").textContent = e.message;
    $("error").hidden = false;
    $("error").scrollIntoView({ behavior: "smooth", block: "center" });
  }
});

// ---------- Custom planogram & stock editor ----------
function fillEditors(planogram, stock) {
  $("planoEditor").value = JSON.stringify(planogram, null, 2);
  $("stockEditor").value = JSON.stringify(stock, null, 2);
}

function showCustomErrors(list) {
  const ul = $("customErrors");
  ul.innerHTML = list.map((e) => `<li>${esc(e)}</li>`).join("");
  ul.hidden = list.length === 0;
}

function readJsonFile(input, target) {
  const f = input.files[0];
  if (!f) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      $(target).value = JSON.stringify(JSON.parse(reader.result), null, 2);
      showCustomErrors([]);
      $("customStatus").textContent = `Loaded ${f.name}. Click "Apply & recalculate".`;
    } catch (e) {
      showCustomErrors([`${f.name} is not valid JSON: ${e.message}`]);
    }
  };
  reader.readAsText(f);
}
$("planoFile").addEventListener("change", (e) => readJsonFile(e.target, "planoEditor"));
$("stockFile").addEventListener("change", (e) => readJsonFile(e.target, "stockEditor"));

$("applyCustomBtn").addEventListener("click", async () => {
  if (!lastResult) return;
  const errors = [];
  let planogram, stock;
  try { planogram = JSON.parse($("planoEditor").value); } catch (e) { errors.push("Planogram JSON cannot be parsed: " + e.message); }
  try { stock = JSON.parse($("stockEditor").value); } catch (e) { errors.push("Stock JSON cannot be parsed: " + e.message); }
  if (errors.length) { showCustomErrors(errors); return; }
  try {
    const res = await fetch("/api/analyse/custom", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scenarioId: lastResult.scenario.id, planogram, stock, observations: lastObservations, observationMode: lastObservationMode }),
    });
    const data = await res.json();
    if (!res.ok) { showCustomErrors(data.details || [data.error || "Custom input is not valid"]); return; }
    showCustomErrors([]);
    // Keep the live model's telemetry visible after a custom recalculation.
    if (data.source.mode === "live" && baseResult && baseResult.source.mode === "live") {
      const { model, endpoint, usage, latencyMs, telemetry } = baseResult.source;
      Object.assign(data.source, { model, endpoint, usage, latencyMs, telemetry });
    }
    lastResult = data;
    customActive = true;
    render(data);
    $("customStatus").textContent = `Recalculated: compliance ${data.result.complianceScore}%, estimated daily lost sales A$${Number(data.result.estimatedDailyLostSalesAud).toFixed(2)}.`;
  } catch (e) {
    showCustomErrors([e.message]);
  }
});

$("resetCustomBtn").addEventListener("click", () => {
  if (!baseResult) return;
  lastResult = baseResult;
  customActive = false;
  fillEditors(baseResult.planogram, baseResult.stock);
  showCustomErrors([]);
  $("planoFile").value = "";
  $("stockFile").value = "";
  render(baseResult);
  $("customStatus").textContent = "Reset to the scenario's original planogram and stock.";
});

init();
