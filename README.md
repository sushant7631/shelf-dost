# Shelf Dost (शेल्फ दोस्त)

**Snap a shelf, see what's off-plan, and get a ranked fix list in English, Hindi or Hinglish.**

Shelf Dost is a shelf-compliance copilot for store managers and retail planners. In Live mode, a shelf photo is read by **NVIDIA Nemotron 3.5 Super VL**, either on your own **Nebius AI Cloud** endpoint or through the **Nebius Token Factory** API (called directly, with no router). Plain, deterministic code then compares what is on the shelf with the planogram and the backroom stock file. It reports:

- a **Planogram Compliance Score** (0–100%) and a facing fill rate
- **Out of stock / Low facing / Misplaced / Price tag missing** alerts
- **Estimated daily lost sales (A$)**, a planning estimate
- a **ranked fix list**, sorted by revenue impact, that says **restock from backroom** or **trigger supplier reorder**
- short **store-floor briefs** in English, हिन्दी and Hinglish, built only from the computed numbers
- a downloadable **ranked fix list (CSV)** for the store manager
- a **custom planogram & stock editor** (edit or upload JSON, validate, reset to scenario) that recalculates everything deterministically

Built for the Nebius AI Builder Hackathon. All stores, products and prices are fictional.

## Run it (one command)

You need **Node.js 18 or newer**. Check with `node -v`. There is nothing to install.

```bash
node server.mjs
```

Then open **http://localhost:4174**.

**Demo mode works straight away with no API key.** Pick one of the three synthetic shelves and click **Analyse shelf**:

1. **Beverage Aisle Gap**: cola down to 2 of 4 facings, lemonade sitting in a mango slot, and a missing price tag.
2. **Diwali Festive Endcap**: mithai gift boxes missing, rangoli colours in a mithai slot, diyas down to 1 facing, and an empty candle slot.
3. **Everyday Homewares Bay**: indigo cushions sold out, throws under-faced, a madder cushion in the runner slot, and two missing price labels.

In demo mode the shelf observations are **pre-recorded** for the synthetic image, and the page says so. Everything after that (compliance, alerts, lost sales, fix list, briefs) is computed live by the same code that live mode uses.

## Live and mock paths for judges

The demo, dry-run and mock paths need no account. Mock results check the software only; they are not measurements of the model.

| Path | Command | Needs a key? | What it does |
| --- | --- | --- | --- |
| Demo app | `node server.mjs` | No | Starts the app at http://localhost:4174. Leave **Demo** selected and click **Analyse shelf**. Uses pre-recorded observations for synthetic shelves. |
| Full dry run | `npm run dry-run` | No | Runs the same four steps as the live AI Cloud session against a local stand-in, including the smoke test and three synthetic evaluation images. |
| Mock smoke test | `npm run test:ai-cloud:mock` | No | Checks the AI Cloud request and response pipeline against a local mock. |
| Live AI Cloud | `node scripts/run_ai_cloud.mjs` | Yes | Sends real requests to your own Nebius AI Cloud endpoint and uses credit. |

All mock commands work without a Nebius account and save their reports in a temporary folder, which the command prints. They do not overwrite saved live results. To choose the folder, run `node scripts/run_ai_cloud.mjs --rehearsal /tmp/shelf-dost-rehearsal` on macOS or Linux. On Windows, `npm run dry-run` picks a suitable temporary folder automatically. The video finisher refuses to present mock reports as live results.

## Live mode on Nebius AI Cloud

This is the route used for the hackathon entry. Live mode uses your own Nebius AI Cloud Serverless AI endpoint, which serves NVIDIA Nemotron 3.5 Super VL with vLLM on one NVIDIA RTX PRO 6000 GPU. Follow [docs/ai-cloud-setup.md](docs/ai-cloud-setup.md) to create the endpoint, then:

```bash
cp docs/ai-cloud.env.template .env   # fill in the endpoint address and token
node scripts/run_ai_cloud.mjs        # waits for the model, runs the live test and evaluation, saves results
```

Delete the endpoint in the Nebius console as soon as the command finishes, because it uses credit while it runs.

To try this path without Nebius, run `node scripts/run_ai_cloud.mjs --rehearsal /tmp/shelf-dost-rehearsal` or `node scripts/test_live_nebius.mjs --mock --ai-cloud`. Extra checks for this path: `node tests/ai_cloud_readiness.mjs`.

The AI Cloud video materials are `docs/narration-script-ai-cloud.md`, `docs/shelf-dost-demo-captions-ai-cloud.srt` and `docs/youtube-metadata-ai-cloud.md`. They are for use after a real AI Cloud run.

## Alternative: Live Nebius Token Factory mode

1. Get an API key from Nebius Token Factory (https://tokenfactory.nebius.com).
2. Put the key in a local `.env` file (copy `.env.example` to `.env`, which git ignores), or start the server with the key in the environment:

   ```bash
   cp .env.example .env    # then edit .env and paste the key after NEBIUS_API_KEY=
   node server.mjs
   ```

   Or with the key in the environment:

   ```bash
   export NEBIUS_API_KEY=your_key_here
   node server.mjs
   ```

   Or, without setting anything on the server, choose **Live Nebius Token Factory** in the page and paste the key into the **session key** box. That key stays in the browser tab's memory only. It is never written to disk, localStorage or cookies.
3. Choose **Live**, optionally upload your own shelf photo (PNG, JPEG or WebP), and click **Analyse shelf**. With no upload, the selected synthetic shelf PNG is sent.

The server sends the photo plus the bay's product list and planned layout to:

- Endpoint: `https://api.tokenfactory.nebius.com/v1/chat/completions`. This is the base URL in the current Token Factory docs. The older `https://api.studio.nebius.com/v1` host is used only if the documented host cannot be reached.
- Model: `nvidia/Nemotron-3.5-Super-VL`
- The model must reply with JSON observations: `{shelf, slot, sku, facings, priceTag, confidence}` for each slot.

**Resilience and telemetry.** The client pulls JSON out of replies wrapped in markdown fences or prose, and repairs common slips (trailing commas, smart quotes, Python-style `True/False/None`, mildly cut-off output). It retries **once** on HTTP 429, on 5xx server errors, or on output that cannot be read, and shows a clear message if that also fails (bad key, no credit, rate limit, timeout). Each live result shows telemetry: model ID, endpoint, latency (ms), prompt and completion tokens, estimated cost (US$0.30 per 1M input tokens, US$0.90 per 1M output tokens, including any retry), and the number of attempts.

The model only **observes**. It never calculates scores or writes the briefs, so the numbers on screen always match the fix list.

## Planner features

- **Export ranked fix list (CSV):** after analysing, click **Export ranked fix list (CSV)**. The file opens in Excel (UTF-8 with BOM, CRLF line endings), lists fixes in rank order with backroom units, estimated daily lost sales and the action, and ends with the scenario, compliance and total lost sales. Cells are escaped to the CSV standard, and text that a spreadsheet could treat as a formula is neutralised.
- **Custom planogram & stock editor:** open **Custom planogram & stock editor** under the brief. Edit the planogram or stock JSON, or upload JSON files, then click **Apply & recalculate**. Invalid input shows plain-English errors and nothing changes. **Reset to scenario** restores the original files. The shelf observations stay the same as the last demo or live result, so you can see how planogram or backroom changes move the compliance score, lost sales, fix list and all three briefs. Nothing is saved to disk.
- **Accessibility:** skip link, visible keyboard focus, labelled controls, ARIA roles on the scenario group, language tabs and status messages, and no console errors in headless Chrome.

## How the numbers are calculated

For each planned slot:

| Situation | Alert | Estimated daily lost sales |
| --- | --- | --- |
| Slot empty | Out of stock | price × average daily units × 1.0 |
| Different product in the slot | Misplaced | price × average daily units × 0.5 |
| Right product, fewer facings than planned | Low facing | price × average daily units × (missing facings ÷ planned facings) × 0.5 |
| Product present but no price tag | Price tag missing | price × average daily units × 0.1 |

- **Compliance** = slots with no alert ÷ planned slots.
- **Facing fill rate** = correct-product facings present (capped at planned) ÷ planned facings.
- **Action**: if the planned product has backroom stock, the action is "restock from backroom". If backroom stock is 0, it is "trigger supplier reorder". A missing price tag gives "print and attach".
- **Ranking**: highest estimated daily lost sales first.

The loss factors are planning assumptions and can be changed in `lib/diff.mjs`.

## Tests

```bash
node tests/run_tests.mjs
```

The tests cover compliance math, lost-sales ranking, backroom-vs-reorder logic, the English/Hindi/Hinglish briefs, Nebius request construction and response parsing (with a mocked fetch), live HTTP endpoints, and a check that no key is hardcoded. They also cover markdown-fenced and repaired JSON, retry on 503/429 and malformed output, telemetry and cost, CSV escaping, custom planogram validation (valid and invalid), the custom and CSV endpoints, and a headless Chrome smoke check. Latest run on 1 January 2027: **42/42 passed** (see `docs/test-results-2027-01-01.txt`). The additional AI Cloud readiness checks passed **20/20**.

## Project layout

```
server.mjs                 HTTP server + API (Node built-ins only)
lib/nebius.mjs             Nebius model client + prompt (AI Cloud or Token Factory)
lib/ai-cloud.mjs           Nebius AI Cloud endpoint settings
scripts/ai_cloud_setup.mjs Prints the AI Cloud endpoint settings for a region
scripts/run_ai_cloud.mjs   One command for an AI Cloud session
docs/ai-cloud.env.template Blank .env settings for AI Cloud
tests/ai_cloud_readiness.mjs  Extra offline checks for the AI Cloud path
lib/diff.mjs               Deterministic planogram diff engine
lib/briefs.mjs             English / Hindi / Hinglish brief templates
lib/csv.mjs                CSV export of the ranked fix list
lib/custom.mjs             Validation for custom planogram / stock input
public/                    Web UI (index.html, app.js, styles.css) and shelf images
data/                      scenarios.json + planogram, stock and demo observations per scenario
scripts/generate_shelves.mjs  Regenerates the synthetic SVG shelf images from the data
scripts/test_live_nebius.mjs  Live-mode smoke test (--mock needs no key; live needs NEBIUS_API_KEY)
scripts/publish_github.sh  Creates public repo sushant7631/shelf-dost and pushes main (dry run by default; --execute --confirm-push to publish)
lib/load-env.mjs           Loads a local .env file if present (never logged)
.env.example               Template for NEBIUS_API_KEY and optional overrides
railway.json               Railway deploy config (start node server.mjs, health check /api/health)
docs/deploy-and-nebius-setup.md  Step-by-step Nebius key, GitHub publish and free hosting guide
docs/live-nebius-smoke-report.json  Redacted report from the live-mode smoke test
tests/run_tests.mjs        Automated tests
scripts/build_static.mjs   Builds the browser-only GitHub Pages version into pages-site/
scripts/check_static.mjs   Checks that build in headless Chrome under /shelf-dost/
static-src/browser-api.mjs Runs the API inside the browser for the static build
pages-site/                Generated AI Cloud static site (rebuild with npm run build:static)
```

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Status, model, endpoint, whether a server key is configured (never the key itself) |
| GET | `/api/scenarios` | The three demo scenarios with planogram and stock |
| POST | `/api/analyse/demo` | `{scenarioId}`: demo mode, no key |
| POST | `/api/analyse/live` | `{scenarioId, imageDataUrl?}`: live mode. Uses `NEBIUS_API_KEY`, or the `X-Nebius-Key` header from the session key box. Returns `source.telemetry` |
| POST | `/api/analyse/custom` | `{scenarioId, planogram?, stock?, observations?, observationMode?}`: deterministic recalculation with edited planogram/stock |
| POST | `/api/export/csv` | Same body as custom: downloads the ranked fix list as CSV |

## Demo recording cue sheet (target 2:30, must stay under 3:00)

For the Nebius AI Cloud version used in this entry, follow [docs/narration-script-ai-cloud.md](docs/narration-script-ai-cloud.md). The table below is the Token Factory version.

Record the browser at 1920×1080. Narrate in English. Say clearly which parts are demo mode and which are live Nebius calls.

| Time | Screen / action | Narration cue |
| --- | --- | --- |
| 0:00–0:12 | Home page with the three shelf cards | "A planogram only works if the shelf matches it. I'm a retail planner, and this is Shelf Dost." |
| 0:12–0:25 | Point at the Diwali Festive Endcap card | Problem: shelf checks are manual, small and multicultural stores lack tools, staff may prefer Hindi. |
| 0:25–0:40 | Click **Diwali Festive Endcap**, keep **Demo**, click **Analyse shelf** | "Demo mode uses pre-recorded observations for this synthetic shelf, so anyone can try it without a key." |
| 0:40–1:00 | Slot-by-slot check, KPIs: 55.6% compliance, A$306.00 estimated daily lost sales | Explain compliance, the alert types, and that lost sales are planning estimates. |
| 1:00–1:15 | Ranked fix list, then click **Export ranked fix list (CSV)** and open the file | "Fixes are ranked by revenue impact and say restock from backroom or reorder from the supplier." |
| 1:15–1:30 | Brief tabs: English → हिन्दी → Hinglish | "The briefs use only the computed numbers, so they match in every language." |
| 1:30–1:45 | Open the custom editor, set mithai `backroomUnits` to 12, **Apply & recalculate**, then **Reset to scenario** | "Change the backroom stock and the action flips from reorder to restock, instantly and deterministically." |
| 1:45–2:10 | Switch to **Live Nebius Token Factory**, analyse (built-in image or uploaded real shelf photo) | "Live mode sends the photo straight to NVIDIA Nemotron 3.5 Super VL on Nebius Token Factory." Show the telemetry strip: model, endpoint, latency, tokens, cost. |
| 2:10–2:22 | Show `lib/nebius.mjs` direct call and the test run `42/42` | Mention JSON repair, one retry on 429/5xx, and the tests. |
| 2:22–2:30 | Results screen, repo link | Close: impact for store teams, open source, MIT licence. |

If live mode is not available when recording, record the demo flow and say live mode needs a Nebius key. Do not present mocked output as live.

## Evaluation and demo video

- **Synthetic evaluation:** `data/eval-synthetic/` holds three synthetic shelf images with ground-truth labels. `node scripts/evaluate_synthetic.mjs --check` validates the set offline, `--mock` checks the plumbing, and the plain command runs it on Nebius (uses credit).
- **Clean walkthrough:** `node scripts/record_silent_demo --clean --out shelf-dost-demo-clean.mp4` records the 2:30 walkthrough without the badge or caption bar.
- **Finish the video:** `node scripts/finish_demo_video.mjs --audio my-voice.m4a` adds narration and captions. Add `--live` to re-record scene 8 from a saved real live run in `docs/live-nebius-smoke-report.json`. This replays that run and makes no new Nebius call.

## Deployment and live-mode test plan

Full plain-English steps: [docs/deploy-and-nebius-setup.md](docs/deploy-and-nebius-setup.md).

- **Server:** listens on `0.0.0.0` and `PORT` (default 4174). Reads `NEBIUS_API_KEY`, `NEBIUS_BASE_URL` and `NEBIUS_MODEL` from environment variables or a local `.env`. The key is never logged or returned; `/api/health` only reports whether a key is configured.
- **Live-mode smoke test (no key):** `node scripts/test_live_nebius.mjs --mock` runs the full live pipeline against a local mock Nebius server and writes a redacted report to a temporary folder.
- **Live-mode smoke test (real):** after putting `NEBIUS_API_KEY` in `.env`, run `node scripts/test_live_nebius.mjs`. It calls `nvidia/Nemotron-3.5-Super-VL` once with the Diwali endcap image and checks JSON parsing, the diff output, latency, tokens and estimated US$ cost. The report is redacted.
- **GitHub:** `bash scripts/publish_github.sh --dry-run`, then `bash scripts/publish_github.sh --execute --confirm-push` after `gh auth login`.
- **Hosting:** not hosted yet. Run it locally with `node server.mjs`. If you host the server publicly, leave `NEBIUS_API_KEY` unset so strangers cannot spend your credit.
- **Static GitHub Pages build:** `node scripts/build_static.mjs` writes a browser-only copy to `pages-site/`, and `node scripts/check_static.mjs` checks it in headless Chrome (Node.js 22 or newer). Demo mode runs fully in the browser with the same UI and diff code. Live mode stays on the local server, because Nebius does not document browser (CORS) access to its API. The static build contains no key and cannot call outside services.
- **Output budget:** each live request allows up to 8,192 output tokens on Token Factory and 6,144 on AI Cloud (`NEBIUS_MAX_TOKENS`), because the model's reasoning shares that budget with its JSON answer.

## Status and limits

- Live mode has **not yet been run against Nebius**, on either Nebius AI Cloud or Nebius Token Factory. The live-mode smoke test passes in `--mock` mode (22/22 checks) for both. The request format, JSON repair, retry and telemetry follow the Nebius, NVIDIA and vLLM docs and are covered by mocked tests.
- The demo images are synthetic illustrations, not real shelf photos. Accuracy on real photos still has to be measured.
- Lost-sales figures are estimates based on the average daily units in the synthetic data.

## Licence

MIT. See [LICENSE](LICENSE).
