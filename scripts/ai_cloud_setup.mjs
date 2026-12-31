#!/usr/bin/env node
// Helper for the Nebius AI Cloud option. It never creates or deletes cloud resources.
//
//   node scripts/ai_cloud_setup.mjs            # print the endpoint settings (offline)
//   node scripts/ai_cloud_setup.mjs --qwen     # print the smaller backup settings (offline)
//   node scripts/ai_cloud_setup.mjs --region eu-south1   # settings for another region (offline)
//   node scripts/ai_cloud_setup.mjs --wait     # wait until your running endpoint answers
//
// For the full session in one go, use: node scripts/run_ai_cloud.mjs
import "../lib/load-env.mjs";
import { AI_CLOUD_PROFILES, AI_CLOUD_REGIONS, profileForRegion, consoleLink, isAiCloud, aiCloudBaseUrl, checkAiCloudBase } from "../lib/ai-cloud.mjs";

const args = process.argv.slice(2);
if (!args.includes("--wait")) {
  const regionArg = args.includes("--region") ? args[args.indexOf("--region") + 1] : "";
  if (args.includes("--region") && !profileForRegion(regionArg)) { console.error("Choose one of: " + Object.keys(AI_CLOUD_REGIONS).join(", ")); process.exit(2); }
  const p = regionArg ? profileForRegion(regionArg) : AI_CLOUD_PROFILES[args.includes("--qwen") ? "qwen" : "nemotron"];
  console.log("Nebius AI Cloud endpoint for " + p.label + "\n");
  console.log("Project region:     " + p.region);
  console.log("Configuration:      Custom");
  console.log("Image path:         " + p.image);
  console.log("Ports:              8000");
  console.log("Entrypoint command: vllm " + p.args);
  console.log("Authentication:     token (copy the token into NEBIUS_API_KEY in .env)");
  console.log("GPU:                " + p.platformName + " (" + p.platform + "), preset " + p.preset);
  console.log("VM type:            Preemptible, with a pricing policy max price of US$" + p.onDemandUsdPerHour.toFixed(2) + " per GPU hour");
  console.log("Container disk:     " + p.disk + " (do not attach any volumes)");
  console.log("Network:            Public");
  console.log("\nPre-filled console form:\n" + consoleLink(p));
  console.log("\nThen copy docs/ai-cloud.env.template to .env and set NEBIUS_BASE_URL=<Public endpoints address>, NEBIUS_MODEL=" + p.servedName);
  console.log("Run the session with: node scripts/run_ai_cloud.mjs");
  process.exit(0);
}

if (!isAiCloud() || !process.env.NEBIUS_API_KEY) {
  console.error("Set NEBIUS_PLATFORM=ai-cloud, NEBIUS_BASE_URL and NEBIUS_API_KEY in .env first.");
  process.exit(2);
}
const base = aiCloudBaseUrl(process.env.NEBIUS_BASE_URL);
try { checkAiCloudBase(base); } catch (e) { console.error(e.message); process.exit(2); }
const model = process.env.NEBIUS_MODEL || AI_CLOUD_PROFILES.nemotron.servedName;
const limitMin = (args.includes("--minutes") && Number(args[args.indexOf("--minutes") + 1])) || 60;
const end = Date.now() + limitMin * 60000;
while (Date.now() < end) {
  try {
    const res = await fetch(base + "/models", { headers: { Authorization: "Bearer " + process.env.NEBIUS_API_KEY }, signal: AbortSignal.timeout(15000), redirect: "error" });
    if (res.status === 401 || res.status === 403) { console.error("The endpoint rejected the token. Check NEBIUS_API_KEY."); process.exit(1); }
    if (res.ok) {
      const ids = ((await res.json()).data || []).map((m) => m.id);
      if (ids.includes(model)) { console.log("Ready: " + model + " is answering. Next: node scripts/test_live_nebius.mjs"); process.exit(0); }
      console.error("The endpoint serves " + ids.join(", ") + ", not " + model + ". Fix NEBIUS_MODEL.");
      process.exit(1);
    }
  } catch { /* still starting */ }
  console.log("Still starting. Checking again in 20 seconds...");
  await new Promise((r) => setTimeout(r, 20000));
}
console.error("Not ready after " + limitMin + " minutes. Check the endpoint logs, or delete the endpoint to stop using credit.");
process.exit(1);
