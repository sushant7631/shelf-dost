# Shelf Dost narration script (Nebius AI Cloud version)

**Not recorded yet. No live Nebius AI Cloud run has happened.** Record this only after a real run with NVIDIA Nemotron 3.5 Super VL has been saved and scene 8 shows that result.

The video is 2:30 long. Captions: `docs/shelf-dost-demo-captions-ai-cloud.srt`, which match the words below exactly.

| Scene | Time | On screen | Say this |
| --- | --- | --- | --- |
| 1 | 0:00–0:12 | Introduction | A planogram only works if the shelf matches it. I'm a retail planner, and this is Shelf Dost. It turns a shelf photo into a ranked fix list. |
| 2 | 0:12–0:25 | Why shelf checks matter | Shelf checks are still mostly manual. Small stores, including multicultural stores, rarely have a simple tool for this, and the staff may prefer to read the result in Hindi. |
| 3 | 0:25–0:40 | Demo mode analysis | I open the Diwali Festive Endcap and keep Demo mode on. Demo mode uses pre-recorded observations for this synthetic shelf, so anyone can try it without a key. |
| 4 | 0:40–1:00 | Slot-by-slot check and compliance | Here is the slot-by-slot check. Compliance is the share of slots that match the plan: here, 55.6 percent. The alerts mark empty gaps, low facings, products in the wrong place, and missing price tags. The lost-sales figure, 306 dollars a day, is a planning estimate, not measured sales. |
| 5 | 1:00–1:15 | Ranked fix list and CSV export | The fixes are ranked by estimated revenue impact. Each line says whether to restock from the backroom or reorder from the supplier. I can export that ranked list as a CSV. |
| 6 | 1:15–1:30 | Store-floor brief in three languages | The store-floor brief uses only the computed numbers. I switch from English to Hindi, then to Hinglish, and the figures stay the same in every language. |
| 7 | 1:30–1:45 | Custom planogram and stock editor | In the custom editor I set mithai backroom units to twelve and apply. The mithai fixes change to restock from backroom, since stock is on hand. Reset restores the original numbers. |
| 8 | 1:45–2:10 | Live Nebius AI Cloud mode | Now I switch to Live Nebius AI Cloud and analyse the shelf. Live mode sends the photo to NVIDIA Nemotron 3.5 Super VL on my own Nebius AI Cloud endpoint. The telemetry strip shows the model, the endpoint, the latency, the tokens, and that it ran on AI Cloud. |
| 9 | 2:10–2:22 | Nebius AI Cloud setup in the code and local tests | The code sets up the Nebius AI Cloud endpoint. It repairs awkward JSON and retries once on errors. Local tests pass 42 out of 42. |
| 10 | 2:22–2:30 | Closing | Shelf Dost gives store teams a ranked fix list in their language. It is open source, MIT licence. |

## After recording

```bash
node scripts/finish_demo_video.mjs --live --audio <your-recording>
```

This replays the saved live run in scene 8 and makes no new Nebius call. Nothing is uploaded.
