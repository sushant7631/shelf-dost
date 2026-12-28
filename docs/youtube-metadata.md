# Shelf Dost — YouTube metadata and visibility decision

Prepared Monday 28 December 2026. **Nothing has been uploaded.**

## Visibility decision: Public (required)

Re-checked on 28 December 2026 against the official sources:

- Official Rules, https://nebiusaibuilderhackathon.devpost.com/rules, "Submission Requirements":
  > "Include a demonstration video of your Project. The video portion of the Submission:"
  > "- must be uploaded to and made publicly visible on YouTube and a link to the video must be provided on the submission form on the Hackathon Website; and"
- Overview, https://nebiusaibuilderhackathon.devpost.com/, "What to Submit":
  > "A demo video. Upload a public YouTube video of three minutes or less that shows your project working. Use the audio to explain how your project uses Nebius AI Cloud and/or Nebius Token Factory."

Public visibility is mandatory to be eligible, so the upload must be **Public**. Do not upload until Sushant approves, and only once the video has his own narration.

## Title

Shelf Dost: A Bilingual Shelf-Compliance Copilot on Nebius Token Factory

## Description

```
Shelf Dost turns a shelf photo into a ranked fix list for store teams, in English, Hindi or Hinglish.

A planogram only works if the shelf matches it. Shelf Dost compares what is on the shelf with the planned layout and the backroom stock, scores planogram compliance, and ranks fixes by estimated daily lost sales. Each fix says whether to restock from the backroom or reorder from the supplier.

How it uses Nebius: in Live mode, Shelf Dost sends the shelf photo straight to NVIDIA Nemotron 3.5 Super VL through the Nebius Token Factory API (https://api.tokenfactory.nebius.com/v1). The model returns structured observations for each shelf slot, and plain deterministic code does the planogram comparison, scoring and ranking.

About this video: the walkthrough runs in Demo mode, which uses pre-recorded observations for synthetic shelf images, so anyone can try it without a key. The shelf images are synthetic drawings of fictional products, not real store photos. Lost-sales figures are planning estimates, not measured sales. [If a live Nebius segment is added later, say here which segment is a live call.]

Code (MIT licence): https://github.com/sushant7631/shelf-dost

Built for the Nebius AI Builder Hackathon.
```

## Tags

Shelf Dost, Nebius, Nebius Token Factory, NVIDIA Nemotron, Nemotron 3.5 Super VL, planogram compliance, retail shelf audit, shelf compliance, retail AI, computer vision, Hindi, Hinglish, bilingual, open source, hackathon

## Chapters (match the silent walkthrough `/workspace/nebius-media/shelf-dost-demo-silent.mp4`, 2:30)

```
0:00 Home page and the three shelf scenarios
0:12 The Diwali Festive Endcap
0:25 Demo mode analysis
0:40 Slot-by-slot check and compliance
1:00 Ranked fix list and CSV export
1:15 Store-floor brief in English, Hindi and Hinglish
1:30 Custom planogram and stock editor
1:45 Live Nebius Token Factory mode (no key yet, no live call shown)
2:10 Direct Nebius call in the code and local tests
2:22 Results and repository link
```

## Thumbnail

`docs/youtube-thumbnail-1280x720.png` (already prepared).

## Before upload

- Add Sushant's own narration (see `docs/narration-script-final.md`) and upload `docs/shelf-dost-demo-captions.srt` as the caption track, or keep burned-in captions.
- Rules: no third-party trademarks or copyrighted music without permission. The video uses none.
