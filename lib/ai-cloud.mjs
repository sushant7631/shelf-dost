// Nebius AI Cloud option for Live mode.
//
// Turn it on with NEBIUS_PLATFORM=ai-cloud. Shelf Dost then sends the shelf photo to
// your own Serverless AI endpoint on Nebius AI Cloud, which runs the model with vLLM.
// Setup steps: docs/ai-cloud-setup.md
//
// This file only describes the settings. It never creates cloud resources.

// The endpoint settings for each model choice. Copy these into the Nebius console.
export const AI_CLOUD_PROFILES = {
  // Main choice: NVIDIA Nemotron 3.5 Super VL on one NVIDIA RTX PRO 6000.
  // Command from NVIDIA's vLLM cookbook (1x RTX Pro 6000), with a clearer served name.
  nemotron: {
    label: "NVIDIA Nemotron 3.5 Super VL",
    checkpoint: "nvidia/NVIDIA-Nemotron-3.5-Super-VL-120B-A12B-NVFP4",
    servedName: "nemotron-3.5-super-vl",
    image: "vllm/vllm-openai:v0.31.0",
    platform: "gpu-rtx6000",
    platformName: "NVIDIA RTX PRO 6000",
    preset: "1gpu-24vcpu-218gb",
    region: "us-central1",
    disk: "250Gi",
    onDemandUsdPerHour: 1.80,
    args: "serve nvidia/NVIDIA-Nemotron-3.5-Super-VL-120B-A12B-NVFP4 --served-model-name nemotron-3.5-super-vl --trust-remote-code --tensor-parallel-size 1 --pipeline-parallel-size 1 --data-parallel-size 1 --max-model-len 16384 --max-num-seqs 128 --speculative_config.method mtp --speculative_config.num_speculative_tokens 5 --enable-auto-tool-choice --tool-call-parser qwen3_coder --reasoning-parser nemotron_v3 --host 0.0.0.0 --port 8000",
  },
  // Smaller backup choice if the RTX PRO 6000 is not available.
  qwen: {
    label: "Qwen3-VL-8B-Instruct",
    checkpoint: "Qwen/Qwen3-VL-8B-Instruct",
    servedName: "qwen3-vl-8b",
    image: "vllm/vllm-openai:v0.31.0",
    platform: "gpu-l40s-a",
    platformName: "NVIDIA L40S Intel",
    preset: "1gpu-8vcpu-32gb",
    region: "eu-north1",
    disk: "150Gi",
    onDemandUsdPerHour: 1.55, // 1.35 GPU + 8 x 0.012 CPU + 32 x 0.0032 RAM
    args: "serve Qwen/Qwen3-VL-8B-Instruct --served-model-name qwen3-vl-8b --max-model-len 16384 --host 0.0.0.0 --port 8000",
  },
};

export const isAiCloud = () => (process.env.NEBIUS_PLATFORM || "").trim().toLowerCase() === "ai-cloud";

/** The profile that matches a served model name, or null. */
export function profileForModel(model) {
  return Object.values(AI_CLOUD_PROFILES).find((p) => p.servedName === model) || null;
}

/** Regions that offer each model's GPU. */
export const AI_CLOUD_REGIONS = {
  "us-central1": { profile: "nemotron", platform: "gpu-rtx6000" },
  "eu-south1": { profile: "nemotron", platform: "gpu-rtx6000-a" },
  "uk-south2": { profile: "nemotron", platform: "gpu-rtx6000-a" },
  "eu-north1": { profile: "qwen", platform: "gpu-l40s-a" },
};

const ENDPOINT_HOST = /^[a-z0-9-]+\.tunnel\.applications\.([a-z0-9-]+)\.nebius\.cloud$/;

/** True only for a managed HTTPS address of a Nebius AI Cloud endpoint. */
export function isAiCloudEndpoint(url) {
  let u;
  try { u = new URL(url); } catch { return false; }
  return u.protocol === "https:" && !u.username && !u.password && !u.port && !u.search && !u.hash &&
    ENDPOINT_HOST.test(u.hostname) && !u.hostname.startsWith("port8000-xxxx.");
}

/** The region in an endpoint address, such as "us-central1", or null. */
export function aiCloudRegion(url) {
  try { return new URL(url).hostname.match(ENDPOINT_HOST)?.[1] || null; } catch { return null; }
}

/** Turn the address copied from the console into the /v1 base address. */
export function aiCloudBaseUrl(raw) {
  let clean = String(raw || "").trim().replace(/^["'<]+|["'>]+$/g, "").trim();
  // A bare host name copied without https:// is accepted for Nebius endpoints only.
  if (/^[a-z0-9-]+\.tunnel\.applications\.[a-z0-9-]+\.nebius\.cloud(\/.*)?$/i.test(clean)) clean = "https://" + clean;
  clean = clean.replace(/\/+$/, "").replace(/\/(v1\/)?(chat\/completions|models|docs|health)$/, "");
  return clean.endsWith("/v1") ? clean : clean + "/v1";
}

/** Stop before sending the token anywhere that is not a Nebius AI Cloud endpoint. */
export function checkAiCloudBase(base) {
  if (!process.env.NEBIUS_BASE_URL) throw new Error("Set NEBIUS_BASE_URL to your Nebius AI Cloud endpoint address. See docs/ai-cloud-setup.md.");
  const localTest = process.env.SHELF_DOST_LOCAL_MOCK === "1" && /^http:\/\/127\.0\.0\.1:\d+\/v1$/.test(base);
  if (localTest) return;
  const raw = String(process.env.NEBIUS_BASE_URL).trim();
  if (/^(https?:\/\/)?\d+\.\d+\.\d+\.\d+(:\d+)?/.test(raw)) {
    throw new Error("That is the endpoint's IP address. Copy the https://...tunnel.applications.<region>.nebius.cloud address from Public endpoints instead.");
  }
  if (/xxxx|<id>|<region>/i.test(raw)) throw new Error("NEBIUS_BASE_URL still has the example address. Replace it with your own address from Public endpoints.");
  if (!isAiCloudEndpoint(base)) {
    throw new Error("NEBIUS_BASE_URL must be the https://...tunnel.applications.<region>.nebius.cloud address shown under Public endpoints.");
  }
  if (new URL(base).pathname !== "/v1") {
    throw new Error("NEBIUS_BASE_URL has extra text after the address. Use only the https://...nebius.cloud part.");
  }
}

/** The settings for one region, with that region's GPU platform. */
export function profileForRegion(region) {
  const r = AI_CLOUD_REGIONS[region];
  if (!r) return null;
  return { ...AI_CLOUD_PROFILES[r.profile], region, platform: r.platform };
}

/** A link that opens the Nebius console's Create endpoint form with these settings filled in. */
export function consoleLink(p) {
  const q = [
    ["image", p.image], ["command", "vllm " + p.args], ["targetPort", "8000"],
    ["platform", p.platform], ["preset", p.preset], ["diskSize", p.disk + "B"],
    ["preemptible", "true"], ["auth", "true"],
  ];
  return "https://console.nebius.com/serverless/endpoint/create?" + q.map(([k, v]) => k + "=" + encodeURIComponent(v)).join("&");
}
