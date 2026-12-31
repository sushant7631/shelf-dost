// Loads a local .env file (if present) into process.env, without any dependency.
// Import this module FIRST, before any module that reads NEBIUS_* settings.
// Values already set in the real environment always win over the .env file.
// The file is gitignored; its contents are never logged.
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/** Parse KEY=VALUE lines. Supports comments, "export ", and single/double quotes. */
export function parseEnvFile(text) {
  const out = {};
  for (let line of String(text).replace(/^\uFEFF/, "").split(/\r?\n/)) {
    line = line.trim();
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith("export ")) line = line.slice(7).trim();
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"') && value.length >= 2) || (value.startsWith("'") && value.endsWith("'") && value.length >= 2)) {
      value = value.slice(1, -1);
    } else {
      const hash = value.indexOf(" #");
      if (hash >= 0) value = value.slice(0, hash).trim();
    }
    out[key] = value;
  }
  return out;
}

/** Load envFile into process.env for keys that are not already set. Returns the names loaded (never values). */
export function loadEnvFile(envFile = path.join(ROOT, ".env"), env = process.env) {
  if (!existsSync(envFile)) return [];
  const parsed = parseEnvFile(readFileSync(envFile, "utf8"));
  const loaded = [];
  for (const [k, v] of Object.entries(parsed)) {
    if (env[k] === undefined || env[k] === "") { env[k] = v; loaded.push(k); }
  }
  return loaded;
}

// SHELF_DOST_IGNORE_ENV_FILE=1 skips .env (used by the demo recorder so it stays keyless).
// The automated tests always start from the defaults, even when a filled-in .env exists.
const runningTests = /[\\/]tests[\\/][^\\/]+\.mjs$/.test(process.argv[1] || "");
if (runningTests) {
  for (const k of Object.keys(process.env)) if (k.startsWith("NEBIUS_") || k === "SHELF_DOST_LOCAL_MOCK") delete process.env[k];
}
export const loadedFromEnvFile = runningTests || process.env.SHELF_DOST_IGNORE_ENV_FILE === "1" ? [] : loadEnvFile();

// Tidy a pasted key: drop stray spaces and an accidental "Bearer " in front.
if (process.env.NEBIUS_API_KEY) process.env.NEBIUS_API_KEY = process.env.NEBIUS_API_KEY.trim().replace(/^Bearer\s+/i, "");
