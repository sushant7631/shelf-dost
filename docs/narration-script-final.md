# Shelf Dost — final narration script (for Sushant to record in his own voice)

This is the Nebius Token Factory version. For the Nebius AI Cloud route, use [narration-script-ai-cloud.md](narration-script-ai-cloud.md).

Matched to the silent walkthrough `/workspace/nebius-media/shelf-dost-demo-silent.mp4` (2:30, 1920×1080, no audio).
Timed subtitles for this script: `docs/shelf-dost-demo-captions.srt`.

This version uses the **no-live-key fallback** for 1:45–2:10, because no live Nebius call has been made yet. If a live Nebius run is recorded later, replace beat 8 with the live wording at the bottom and re-time the captions.

About 280 words, a relaxed pace under 150 words per minute in every beat, leaving pauses for the clicks. Keep the whole video under 3:00. Pace fix on 28 December 2026: beats 7, 9 and 10 were shortened.

| Beat | Time | On screen in the silent video | Say this |
| --- | --- | --- | --- |
| 1 | 0:00–0:12 | Home page with the three shelf cards | A planogram only works if the shelf matches it. I'm a retail planner, and this is Shelf Dost. It turns a shelf photo into a ranked fix list. |
| 2 | 0:12–0:25 | Diwali Festive Endcap card highlighted | Shelf checks are still mostly manual. Small stores, including multicultural stores, rarely have a simple tool for this, and the staff may prefer to read the result in Hindi. |
| 3 | 0:25–0:40 | Diwali selected, Demo mode, Analyse shelf | I open the Diwali Festive Endcap and keep Demo mode on. Demo mode uses pre-recorded observations for this synthetic shelf, so anyone can try it without a key. |
| 4 | 0:40–1:00 | Slot-by-slot check, 55.6% compliance, A$306.00 estimated daily lost sales | Here is the slot-by-slot check. Compliance is the share of slots that match the plan: here, 55.6 percent. The alerts mark empty gaps, low facings, products in the wrong place, and missing price tags. The lost-sales figure, 306 dollars a day, is a planning estimate, not measured sales. |
| 5 | 1:00–1:15 | Ranked fix list, exported CSV shown | The fixes are ranked by estimated revenue impact. Each line says whether to restock from the backroom or reorder from the supplier. I can export that ranked list as a CSV. |
| 6 | 1:15–1:30 | Brief tabs: English, हिन्दी, Hinglish | The store-floor brief uses only the computed numbers. I switch from English to Hindi, then to Hinglish, and the figures stay the same in every language. |
| 7 | 1:30–1:45 | Custom editor, mithai backroomUnits set to 12, Apply, Reset | In the custom editor I set mithai backroom units to twelve and apply. The mithai fixes change to restock from backroom, since stock is on hand. Reset restores the original numbers. |
| 8 | 1:45–2:10 | Live Nebius Token Factory selected; screen says no key on the server | Now I switch to Live Nebius Token Factory. Live mode is built to send the shelf photo straight to NVIDIA Nemotron 3.5 Super VL on Nebius Token Factory. There is no Nebius key yet, so this recording stays in demo mode, and I am not showing a live model call. |
| 9 | 2:10–2:22 | lib/nebius.mjs excerpt and 38/38 local tests | The code calls Nebius Token Factory directly. It repairs awkward JSON and retries once on errors. Local tests pass 38 out of 38. |
| 10 | 2:22–2:30 | Results screen and repo link | Shelf Dost gives store teams a ranked fix list in their language. It is open source, MIT licence. |

## Live wording for beat 8 (only if a real live Nebius result is shown on screen)

"Now I switch to Live Nebius Token Factory and analyse the shelf. Live mode sends the photo to NVIDIA Nemotron 3.5 Super VL on Nebius Token Factory. The telemetry strip shows the model, the endpoint, the latency, the tokens, and the estimated cost."

Do not use the live wording unless the video actually shows a live result.

## Recording tips

- Record in a quiet room, phone or laptop mic about a hand's width from your mouth, and do one clean take per beat if that is easier.
- Speak at a relaxed pace and pause briefly at each click. Leave a second of silence at the start and end.
- Save as M4A, WAV or MP3 and send the file in this chat, or say where it is saved.
- Target length: about 2:10–2:25 of speech, video under 3:00.

## Merge after recording

```bash
node scripts/finish_demo_video.mjs --audio <your-recording>
# With a saved real live run and the live scene 8 wording:
node scripts/finish_demo_video.mjs --live --audio <your-recording>
```
