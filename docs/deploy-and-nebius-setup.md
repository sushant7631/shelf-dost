# Shelf Dost: deploy and Nebius setup guide

> **No-card route:** The hackathon entry uses Nebius AI Cloud. Follow [ai-cloud-setup.md](ai-cloud-setup.md) for that route. The Token Factory steps below are an alternative and require a bank card.

Plain-English steps for Sushant. Nothing here submits the Devpost entry, pays for anything, or creates an account for you.

Current status (Friday 1 January 2027):

- The app is ready to run locally.
- It is on GitHub at https://github.com/sushant7631/shelf-dost.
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
| `scripts/test_live_nebius.mjs` | Live-mode smoke test. `--mock` needs no key. Writes a redacted report to a temporary folder. Real runs write to `docs/live-nebius-smoke-report.json`. |

## Step 1. Join the free Nebius Builder Program and get a Token Factory key

1. Open https://dev.nebius.com/builders and click **Join**. Joining the Builder Program is free. The program page says its AI Cloud credit needs no credit card. Sign up and say briefly what you are building (Shelf Dost: a shelf-compliance copilot using NVIDIA Nemotron).
2. Verify your email, then claim the credits. Members get **US$25 Token Factory credit** (plus US$25 AI Cloud and US$25 Tavily credit, which Shelf Dost does not need).
3. Open https://tokenfactory.nebius.com and log in with the same Google or GitHub account.
   **Check before continuing:** the Token Factory billing docs (https://docs.tokenfactory.nebius.com/other-capabilities/billing-new) say onboarding requires a billing account with a bank card, and that the card is charged automatically once usage goes past your balance. Every live call uses credit. Stop and decide before entering any card.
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

Done: the repo is public at https://github.com/sushant7631/shelf-dost. Later pushes still need your approval.

## Step 5. Hosting (optional, not done)

Do not put Shelf Dost on the Railway workspace that runs Retail Dost, because the two would share one free allowance.

- **No hosting (works today):** give the repo URL and the one-command run steps in the README. The rules allow this for projects that run locally.
- **GitHub Pages (recommended, built locally, not published):** free for a public repo. `node scripts/build_static.mjs` creates `pages-site/`, and `node scripts/check_static.mjs` verifies it under `/shelf-dost/`. Demo mode runs in the browser. Live mode is explained as a local-server feature, because Nebius does not document browser (CORS) access. After approval, the site would be published from a `gh-pages` branch to https://sushant7631.github.io/shelf-dost/ with these commands:

```bash
cd /workspace/nebius-2027/shelf-dost
node scripts/build_static.mjs && node scripts/check_static.mjs
git add -A && git commit -m "Add static GitHub Pages build and local fixes"
bash scripts/publish_github.sh --execute --confirm-push
git subtree split --prefix pages-site -b gh-pages
git push origin gh-pages
gh api -X POST repos/sushant7631/shelf-dost/pages -f 'source[branch]=gh-pages' -f 'source[path]=/'
```

- **Render free web service:** runs `node server.mjs` as is. It needs a new Render account, sleeps after 15 idle minutes, and has 750 free hours a month. Do not add a payment method.
- **Fly.io:** not recommended, because it may ask for a card.

On any public server host, leave `NEBIUS_API_KEY` unset. Otherwise anyone who opens the page can spend your Token Factory credit. Visitors can still use Demo mode, or paste their own key into the session key box.

Hosting needs your approval. Nothing has been hosted.

## Still needs you

1. Receive a Nebius AI Cloud promo code worth US$25 or more, and approve redeeming it and using the credit for one GPU session.
2. Record the narration in Sushant's own voice after the live run.
3. Approve publishing the static GitHub Pages demo, or choose to stay with the local run only.
4. Approve the YouTube upload and the final Devpost submission (deadline Friday 12 March 2027, 7:00 AM AEDT).
