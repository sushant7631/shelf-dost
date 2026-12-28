# Shelf Dost — voiceover teleprompter (target 2:30, hard stop 3:00)

Matched to `docs/demo-cue-sheet.md`. Same ten beats, same order, spoken lines paced for about **2:30**.

Narrate in English. Say clearly which part is demo mode and which part is a live Nebius call. Demo mode uses pre-recorded observations for a synthetic shelf. Do not present mocked output as live. If live mode is not available when you record, use the fallback line under beat 8 and do not show a fake telemetry strip as a live result.

Speak at about 140 words per minute, with a short pause at each click. The read-through is about 340 words, which is about 2 minutes 26 seconds of speech, plus brief pauses, for a finish near 2:30. Stay under 3:00.

| Beat | Speak between | On screen | Say this |
| --- | --- | --- | --- |
| 1 | 0:00–0:12 | Home page with the three shelf cards | A planogram only works if the shelf matches it. I'm a retail planner, and this is Shelf Dost. It turns a shelf photo into a ranked fix list. |
| 2 | 0:12–0:25 | Point at the Diwali Festive Endcap card | Shelf checks are still mostly manual. Small stores, including multicultural stores, rarely have a simple tool for this, and the staff may prefer to read the result in Hindi. |
| 3 | 0:25–0:40 | Click Diwali Festive Endcap, keep Demo, click Analyse shelf | I open the Diwali Festive Endcap and keep Demo mode on. Demo mode uses pre-recorded observations for this synthetic shelf, so anyone can try it without a key. |
| 4 | 0:40–1:00 | Slot-by-slot check and the KPIs | Here is the slot-by-slot check. Compliance is the share of slots that match the plan. The alerts mark empty gaps, low facing, products in the wrong place, and missing price tags. The lost-sales figure is a planning estimate, not measured sales. |
| 5 | 1:00–1:15 | Ranked fix list, Export ranked fix list (CSV), open the file | The fixes are ranked by estimated revenue impact. Each line says whether to restock from the backroom or reorder from the supplier. I can export that ranked list as a CSV and open it. |
| 6 | 1:15–1:30 | Brief tabs: English, हिन्दी, Hinglish | The store-floor brief uses only the computed numbers. I switch from English to Hindi, then to Hinglish, and the figures stay the same in every language. |
| 7 | 1:30–1:45 | Custom editor, set mithai backroomUnits to 12, Apply & recalculate, Reset to scenario | In the custom editor I set the mithai backroom units to twelve and apply. The action can flip from reorder to restock, because the stock is now on hand. Reset to scenario puts the original numbers back. |
| 8 | 1:45–2:10 | Switch to Live Nebius Token Factory and analyse | Now I switch to Live Nebius Token Factory and analyse the shelf. Live mode sends the photo to NVIDIA Nemotron 3.5 Super VL on Nebius Token Factory. The telemetry strip shows the model, the endpoint, the latency, the tokens, and the estimated cost. |
| 9 | 2:10–2:22 | Show lib/nebius.mjs and the test run | The Nebius call is a direct request in the code. The app can repair awkward JSON, and it retries once if the service rate-limits or returns a server error. The local test run is the check behind that behaviour. |
| 10 | 2:22–2:30 | Results screen and repo link | Shelf Dost is for store teams who need a ranked fix list in the language they use. The code is open source, under the MIT licence. Thanks for watching. |

**Fallback for beat 8, only if live mode is not available:** "Live mode needs a Nebius key, so this recording stays in demo mode. I am not showing a live model call."

## Read-through (teleprompter order)

1. A planogram only works if the shelf matches it. I'm a retail planner, and this is Shelf Dost. It turns a shelf photo into a ranked fix list.
2. Shelf checks are still mostly manual. Small stores, including multicultural stores, rarely have a simple tool for this, and the staff may prefer to read the result in Hindi.
3. I open the Diwali Festive Endcap and keep Demo mode on. Demo mode uses pre-recorded observations for this synthetic shelf, so anyone can try it without a key.
4. Here is the slot-by-slot check. Compliance is the share of slots that match the plan. The alerts mark empty gaps, low facing, products in the wrong place, and missing price tags. The lost-sales figure is a planning estimate, not measured sales.
5. The fixes are ranked by estimated revenue impact. Each line says whether to restock from the backroom or reorder from the supplier. I can export that ranked list as a CSV and open it.
6. The store-floor brief uses only the computed numbers. I switch from English to Hindi, then to Hinglish, and the figures stay the same in every language.
7. In the custom editor I set the mithai backroom units to twelve and apply. The action can flip from reorder to restock, because the stock is now on hand. Reset to scenario puts the original numbers back.
8. Now I switch to Live Nebius Token Factory and analyse the shelf. Live mode sends the photo to NVIDIA Nemotron 3.5 Super VL on Nebius Token Factory. The telemetry strip shows the model, the endpoint, the latency, the tokens, and the estimated cost.
9. The Nebius call is a direct request in the code. The app can repair awkward JSON, and it retries once if the service rate-limits or returns a server error. The local test run is the check behind that behaviour.
10. Shelf Dost is for store teams who need a ranked fix list in the language they use. The code is open source, under the MIT licence. Thanks for watching.

## After the voiceover

```bash
bash scripts/mux_demo_video.sh path/to/screen-recording.mp4 path/to/voiceover.wav docs/shelf-dost-demo-voiceover.mp4
```

The script normalises the voice to −14 LUFS and writes an MP4. It does not upload anything.
