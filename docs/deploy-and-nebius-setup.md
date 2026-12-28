# Shelf Dost: deploy and Nebius setup guide

Plain-English steps for Sushant. Nothing here submits the Devpost entry, pays for anything, or creates an account for you.

Current status (Monday 28 December 2026):

- The app is deployment-ready locally in `/workspace/nebius-2027/shelf-dost/` (git branch `main`).
- It is **not yet on GitHub**, because the GitHub CLI on the work computer is not logged in.
- It is **not yet hosted**.
- Live Nebius mode has **not yet been called for real**, because there is no Nebius API key yet. The live pipeline passes against a local mock (`node scripts/test_live_nebius.mjs --mock`, 22/22 checks).

## What was prepared

| File | What it does |
| --- | --- |
| `server.mjs` | Listens on `0.0.0.0` and `PORT` (default 4174), so Railway/Render/Fly can reach it. Reads `NEBIUS_API_KEY`, `NEBIUS_BASE_URL`, `NEBIUS_MODEL` from the environment or a local `.env`. `GET /api/health` returns 200 and only says *whether* a key is set, never the key. |
| `lib/load-env.mjs` | Loads `.env` if it exists (no dependency). Real environment variables win over `.env`. |
| `.env.example` | Template. Copy to `.env` and paste the key. |
| `.gitignore` | Excludes `.env`, `.env.*` (keeps `.env.example`), `*.key`, `*.pem`, `node_modules/`, backups, OS files. |
| `railway.json` | Railway config: start `node server.mjs`, health check `/api/health`. |
| `package.json` | `"start": "node server.mjs"`, `"engines": { "node": ">=18.0.0" }`. |
| `LICENSE` | MIT. |
| `scripts/publish_github.sh` | Creates public repo `sushant7631/shelf-dost` and pushes `main`. Dry run by default; `--execute --confirm-push` publishes. Refuses if a `.env` or key file is tracked. |
| `scripts/test_live_nebius.mjs` | Live-mode smoke test. `--mock` needs no key. Writes a redacted report to `docs/live-nebius-smoke-report.json`. |

## Step 1. Join the free Nebius Builder Program and get a Token Factory key

1. Open https://dev.nebius.com/builders and click **Join**. It is free and needs no credit card. Sign up and say briefly what you are building (Shelf Dost: a shelf-compliance copilot using NVIDIA Nemotron).
2. Verify your email, then claim the credits. Members get **US$25 Token Factory credit** (plus US$25 AI Cloud and US$25 Tavily credit, which Shelf Dost does not need).
3. Open https://tokenfactory.nebius.com and log in with the same Google or GitHub account.
4. Create an **API key** (in Token Factory this is under the API keys section). Copy it once and keep it private. Treat it like a password.

This is a new sign-up, so it is your step. Nobody else should create the account or key for you.

## Step 2. Give the key to Shelf Dost without putting it on GitHub

**On this computer (local testing):**

1. In the `shelf-dost` folder, copy the template: `cp .env.example .env`
2. Open `.env` in a text editor and paste the key after the equals sign: `NEBIUS_API_KEY=paste_key_here`
3. Save. `.env` is gitignored, so git will not upload it.

**On Railway (hosted demo, later):** do not upload `.env`. In the Shelf Dost service, open **Variables**, add `NEBIUS_API_KEY`, paste the key, and save. Railway redeploys automatically.

Never paste the key into chat, the README, a screenshot, or the video.

## Step 3. Check live Nebius mode

Without a key (safe any time):

```bash
node scripts/test_live_nebius.mjs --mock
```

This starts Shelf Dost, sends the Diwali endcap image through the real live-mode code path to a **local mock** Nebius server, and checks the reply is parsed, the diff and ranked fix list are produced, and telemetry (model, latency, tokens, estimated US$ cost) is recorded. A mock pass is **not** a live Nebius result.

With your key in `.env`:

```bash
node scripts/test_live_nebius.mjs
```

This makes one real call to `nvidia/Nemotron-3.5-Super-VL` on Nebius Token Factory with the synthetic Diwali endcap image (a retry can make it two calls). It checks HTTP 200, JSON observations, the compliance score, alerts, ranked fix list, English/Hindi/Hinglish briefs, latency, tokens and estimated cost. The estimated cost per call is well under US$0.01. The redacted report is saved to `docs/live-nebius-smoke-report.json`. The key is never printed or written.

If no key is found, the live test says so, exits with code 2, and leaves the existing report unchanged.

Then try it in the browser: `node server.mjs`, open http://localhost:4174, choose **Live Nebius Token Factory**, pick **Diwali Festive Endcap**, and click **Analyse shelf**. The telemetry strip should show the model, endpoint, latency, tokens and cost.

If it fails:

| Message | What to do |
| --- | --- |
| Nebius rejected the API key (HTTP 401/403) | Re-copy the key into `.env`. Make sure there are no spaces or quotes around it. |
| No remaining credit (HTTP 402) | Claim the Builder Program Token Factory credit, or ask in the Nebius Discord. |
| Model or endpoint not found (HTTP 404) | Check `NEBIUS_MODEL` is `nvidia/Nemotron-3.5-Super-VL`. |
| Rate limit (HTTP 429) | Wait a minute and run it again. |

## Step 4. Publish the GitHub repo (after `gh auth login`)

1. Log in once: `gh auth login` (GitHub.com, HTTPS, log in with a browser, as **sushant7631**).
2. Preview: `bash scripts/publish_github.sh --dry-run`
3. Publish (after approval): `bash scripts/publish_github.sh --execute --confirm-push`

The script checks the login, checks no secret file is tracked, creates the **public** repo `sushant7631/shelf-dost` if it does not exist, pushes `main`, and prints https://github.com/sushant7631/shelf-dost.

Making the repo public needs your approval. It has not been done.

## Step 5. Host the demo for free on Railway

### What the Railway check found (read-only, 28 December 2026)

- Workspace `sushant7631's Projects` (`f793eba9-7b72-453d-9742-764026d4ac4f`) is on the **Free** plan. Nothing is invoiced. Usage so far this billing period (26 Dec 2026 to 26 Jan 2027) is US$0.
- The workspace already has **2 projects**:
  - `helpful-success` (`f45afa33-12a7-4eb9-90ab-090250533fc5`): services `worker` (from `sushant7631/zerodha-claude-bot`) and `retail-dost` (from `sushant7631/retail-dost`, sleeping).
  - `appealing-surprise` (`bfe217bb-36ff-41ed-9854-674c5a5ab98e`): service `worker` (from `sushant7631/zerodha-claude-bot`).
- Railway's Free plan page says the Free plan includes **1 project with up to 3 services**, each up to 1 vCPU and 0.5 GB RAM, US$5 of usage per month, and services sleep when idle. Source: https://docs.railway.com/pricing/free-plan
- So the workspace already has more projects than the published Free limit, but it is running. Whether Railway will allow **another project**, or a **third service** inside `helpful-success`, cannot be confirmed without trying. Nothing was created, and `retail-dost` was not touched.
- Shelf Dost is a tiny Node server with no dependencies, so it fits the 0.5 GB RAM limit easily. Sleeping when idle is fine for a demo: the first visit after a sleep just takes a few seconds.

### Deploy flow (one sitting, after the GitHub repo exists and you approve hosting)

1. Open https://railway.com and log in (GitHub login as sushant7631).
2. Preferred: **New Project → Deploy from GitHub repo → `sushant7631/shelf-dost`**. If Railway says the Free plan project limit is reached, instead open the existing `helpful-success` project → **Create → GitHub Repo → `sushant7631/shelf-dost`**. That adds a separate service and does not change `retail-dost`. Do not upgrade the plan.
3. Railway reads `railway.json` (start `node server.mjs`, health check `/api/health`). It sets `PORT` itself.
4. Optional, for live mode on the hosted demo: service → **Variables** → add `NEBIUS_API_KEY`. Demo mode works without it. If you add the key, anyone using the hosted demo can trigger live calls that spend your Token Factory credit, so leaving it unset and using the browser session-key box is safer for a public demo.
5. Service → **Settings → Networking → Generate Domain**. Open `https://<name>.up.railway.app/api/health` and check it shows `"ok": true`.

No empty service was created in advance, because a GitHub-sourced service needs the repo to exist first.

### Free fallbacks if Railway will not allow another service

- **Render** (free web service): https://render.com → New → Web Service → connect `sushant7631/shelf-dost`. Runtime Node, build command leave empty (no dependencies), start command `node server.mjs`, health check path `/api/health`. Free instances sleep after inactivity. Add `NEBIUS_API_KEY` under Environment only if wanted.
- **Fly.io**: needs the `flyctl` CLI and may ask for a card even on small free allowances, so check the price before creating anything. Start command `node server.mjs`, internal port 4174.

Hosting needs your approval. Nothing has been hosted.

## Still needs you

1. `gh auth login` as sushant7631, and approval to create and push the public repo `sushant7631/shelf-dost`.
2. Join the Nebius Builder Program and create a Token Factory API key, then put it in local `.env`.
3. Approval to host the demo (Railway Free, or a fallback).
4. Real staged shelf photos and labels, the demo video, and the final Devpost submission approval (deadline Friday 12 March 2027, 7:00 AM AEDT).
