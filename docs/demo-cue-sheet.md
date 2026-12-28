## Demo recording cue sheet (target 2:30, must stay under 3:00)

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
| 2:10–2:22 | Show `lib/nebius.mjs` direct call and the test run `38/38` | Mention JSON repair, one retry on 429/5xx, and the tests. |
| 2:22–2:30 | Results screen, repo link | Close: impact for store teams, open source, MIT licence. |

If live mode is not available when recording, record the demo flow and say live mode needs a Nebius key. Do not present mocked output as live.

