#!/usr/bin/env node
// One-command finisher for the Shelf Dost demo video. Nothing is uploaded and no Nebius call is made.
//
//   node scripts/finish_demo_video.mjs --audio my-voice.m4a
//       Adds your narration and burned-in captions to the clean (no-key) walkthrough.
//
//   node scripts/finish_demo_video.mjs --live
//       Re-records only scene 8 (1:45 to 2:10) from a SAVED real live run
//       (docs/live-nebius-smoke-report.json) and splices it into the clean walkthrough.
//
//   node scripts/finish_demo_video.mjs --live --audio my-voice.m4a
//       Does both, using the live scene 8 captions.
//
// Options:
//   --media DIR        folder holding the videos (default /workspace/nebius-media)
//   --source FILE      clean walkthrough (default <media>/shelf-dost-demo-clean.mp4)
//   --report FILE      saved live run (default docs/live-nebius-smoke-report.json)
//   --captions FILE    your own corrected .srt file
//   --offset SECONDS   shift the voice: 1.5 starts it 1.5 s later, -1 trims the first second
//   --out FILE         final video path
//   --ai-cloud         use the Nebius AI Cloud walkthrough (automatic for an AI Cloud live run)
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, mkdirSync, copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const has = (n) => args.includes(n);
let tmpDir = "";
const die = (m, code = 1) => { console.error(m); if (tmpDir) rmSync(tmpDir, { recursive: true, force: true }); process.exit(code); };

if (has("--help") || (!has("--live") && !opt("--audio"))) {
  console.log("Usage: node scripts/finish_demo_video.mjs [--live] [--audio VOICE.m4a] [--offset SECONDS] [--captions FILE.srt] [--out FILE.mp4]");
  process.exit(has("--help") ? 0 : 2);
}
const MEDIA = path.resolve(opt("--media", "/workspace/nebius-media"));
// A saved Nebius AI Cloud run uses the AI Cloud walkthrough and captions.
let cloudReport = false;
let cloudModel = "";
try {
  const rep = JSON.parse(readFileSync(path.resolve(ROOT, opt("--report", "docs/live-nebius-smoke-report.json")), "utf8"));
  cloudReport = rep.platform === "ai-cloud";
  cloudModel = rep.telemetry?.requestedModel || "";
} catch {}
const AI_CLOUD = has("--ai-cloud") || (has("--live") && cloudReport);
const SOURCE = path.resolve(opt("--source", path.join(MEDIA, AI_CLOUD ? "shelf-dost-demo-clean-ai-cloud.mp4" : "shelf-dost-demo-clean.mp4")));
const LIVE = has("--live");
const AUDIO = opt("--audio") ? path.resolve(opt("--audio")) : "";
const OFFSET = Number(opt("--offset", "0"));
const MOCK_TEST = has("--mock-test"); // script self-test only; output is marked as mock
if (!Number.isFinite(OFFSET)) die("--offset must be a number of seconds");
if (!existsSync(SOURCE)) die("Clean walkthrough not found: " + SOURCE + "\nRecord it with: node scripts/record_silent_demo --clean " + (AI_CLOUD ? "--ai-cloud " : "") + "--out " + SOURCE);
if (AUDIO && !existsSync(AUDIO)) die("Narration file not found: " + AUDIO);
if (AI_CLOUD && AUDIO && !opt("--captions")) {
  if (!LIVE) die("The AI Cloud captions describe a live result. Add --live after a real run, or pass your own --captions file.");
  if (cloudModel && cloudModel !== "nemotron-3.5-super-vl") die("The AI Cloud captions name Nemotron, but this run used " + cloudModel + ". Pass matching --captions.");
}

function run(bin, a, quiet = true) {
  const r = spawnSync(bin, a, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: quiet ? "pipe" : "inherit" });
  if (r.status !== 0) die(bin + " failed\n" + (r.stderr || "").slice(-2000));
  return r;
}
const ff = (a) => run("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", ...a]);
const probe = (f) => JSON.parse(run("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,codec_name,width,height", "-of", "json", f]).stdout);
const dur = (f) => Number(probe(f).format.duration);

mkdirSync(MEDIA, { recursive: true });
const tmp = mkdtempSync(path.join(os.tmpdir(), "shelf-dost-video-"));
tmpDir = tmp;
try {
  let picture = SOURCE;
  if (LIVE) {
    const report = path.resolve(ROOT, opt("--report", "docs/live-nebius-smoke-report.json"));
    const scene = path.join(tmp, "scene8.mp4");
    console.log("Step 1: re-recording scene 8 from the saved live run (no new Nebius call)...");
    const rec = spawnSync(process.execPath, [path.join(ROOT, "scripts/record_silent_demo"), "--clean", "--scene8-live", report, ...(AI_CLOUD ? ["--ai-cloud"] : []), "--out", scene, ...(MOCK_TEST ? ["--allow-mock-for-test"] : [])], { stdio: "inherit" });
    if (rec.status !== 0) die("Scene 8 was not re-recorded. A passing real live run is needed first (node scripts/test_live_nebius.mjs, which uses Nebius credits).", 2);
    picture = path.join(MEDIA, MOCK_TEST ? "MOCK-TEST-shelf-dost-demo-clean-live.mp4" : "shelf-dost-demo-clean-live.mp4");
    console.log("Step 2: splicing scene 8 into 1:45 to 2:10...");
    ff(["-i", SOURCE, "-i", scene, "-filter_complex",
      "[0:v]trim=0:105,setpts=PTS-STARTPTS[a];[1:v]trim=0:25,setpts=PTS-STARTPTS[b];[0:v]trim=130:150,setpts=PTS-STARTPTS[c];[a][b][c]concat=n=3:v=1:a=0,fps=30,format=yuv420p[v]",
      "-map", "[v]", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-an", "-movflags", "+faststart", picture]);
    console.log("Walkthrough with live scene 8: " + picture + " (" + dur(picture).toFixed(2) + " s)");
  }

  if (AUDIO) {
    const srtIn = path.resolve(opt("--captions", path.join(ROOT, "docs", LIVE ? (AI_CLOUD ? "shelf-dost-demo-captions-ai-cloud.srt" : "shelf-dost-demo-captions-live.srt") : "shelf-dost-demo-captions.srt")));
    if (!existsSync(srtIn)) die("Captions not found: " + srtIn);
    const out = path.resolve(opt("--out", path.join(MEDIA, (MOCK_TEST ? "MOCK-TEST-" : "") + "shelf-dost-demo-final.mp4")));
    mkdirSync(path.dirname(out), { recursive: true });

    // Clean up the voice: trim rumble, light noise reduction, gentle compression.
    const shift = OFFSET > 0 ? "adelay=" + Math.round(OFFSET * 1000) + ":all=1," : OFFSET < 0 ? "atrim=start=" + (-OFFSET) + ",asetpts=PTS-STARTPTS," : "";
    const voice = path.join(tmp, "voice.wav");
    ff(["-i", AUDIO, "-af", shift + "highpass=f=80,afftdn=nf=-25,acompressor=threshold=-20dB:ratio=2.5:attack=10:release=200", "-ar", "48000", "-ac", "1", voice]);
    const vDur = dur(picture), aDur = dur(voice);
    if (aDur > vDur + 1) console.log("Warning: the narration (" + aDur.toFixed(1) + " s) is longer than the video (" + vDur.toFixed(1) + " s). The last frame will be held.");
    if (aDur < vDur - 15) console.log("Warning: the narration is only " + aDur.toFixed(1) + " s. Check that every scene was recorded.");

    // Captions: burn in, and keep a matching .srt beside the video.
    const srtTmp = path.join(tmp, "captions.srt");
    copyFileSync(srtIn, srtTmp);
    const style = "FontName=DejaVu Sans,FontSize=11,PrimaryColour=&H00FFFFFF,BackColour=&H30000000,OutlineColour=&H30000000,BorderStyle=3,Outline=1.5,Shadow=0,MarginV=12";
    const captioned = path.join(tmp, "captioned.mp4");
    console.log("Burning in captions from " + path.basename(srtIn) + "...");
    ff(["-i", picture, "-vf", "subtitles=" + srtTmp + ":force_style='" + style + "'", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-an", captioned]);

    console.log("Adding the narration and normalising loudness...");
    const mux = spawnSync("bash", [path.join(ROOT, "scripts/mux_demo_video.sh"), captioned, voice, out], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    if (mux.status !== 0) die("Muxing failed\n" + (mux.stderr || "").slice(-2000));
    const srtOut = out.replace(/\.mp4$/, "") + ".srt";
    copyFileSync(srtIn, srtOut);

    const info = probe(out);
    const seconds = Number(info.format.duration);
    const checks = {
      hasVideo: info.streams.some((s) => s.codec_type === "video"),
      hasAudio: info.streams.some((s) => s.codec_type === "audio"),
      under3Minutes: seconds < 180,
    };
    const qa = { output: out, captions: srtOut, scene8: LIVE ? (MOCK_TEST ? "MOCK TEST ONLY" : "live (replayed saved live run)") : "no-key", durationSeconds: seconds, narrationSeconds: aDur, offsetSeconds: OFFSET, checks, uploaded: false };
    writeFileSync(out.replace(/\.mp4$/, "") + "-qa.json", JSON.stringify(qa, null, 2) + "\n");
    console.log(JSON.stringify(qa, null, 2));
    console.log("Watch it through before approving any upload. If your words drift from the captions, fix the .srt and rerun with --captions.");
    if (!Object.values(checks).every(Boolean)) process.exitCode = 1;
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
