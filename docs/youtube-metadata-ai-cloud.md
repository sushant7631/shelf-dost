# Shelf Dost — YouTube metadata (Nebius AI Cloud version)

Updated Monday 28 December 2026. **Nothing has been uploaded.**

**Use this only after a real Nebius AI Cloud run.** No live run has happened yet, and the final video below does not exist yet. Narration: `docs/narration-script-ai-cloud.md`. Captions: `docs/shelf-dost-demo-captions-ai-cloud.srt`.

## Visibility: Public (required by the rules)

The Official Rules (https://nebiusaibuilderhackathon.devpost.com/rules) say the video "must be uploaded to and made publicly visible on YouTube". Upload only after Sushant approves and the video has his own narration.

## 1. Video file

Expected output of `node scripts/finish_demo_video.mjs --live --audio <recording>`:

````text
/workspace/nebius-media/shelf-dost-demo-final.mp4
````

## 2. Title

````text
Shelf Dost: A Bilingual Shelf-Compliance Copilot on Nebius AI Cloud
````

## 3. Description

````text
Shelf Dost turns a shelf photo into a ranked fix list for store teams, in English, Hindi or Hinglish.

A planogram only works if the shelf matches it. Shelf Dost compares what is on the shelf with the planned layout and the backroom stock, scores planogram compliance, and ranks fixes by estimated daily lost sales. Each fix says whether to restock from the backroom or reorder from the supplier.

How it uses Nebius: in Live mode, Shelf Dost sends the shelf photo to NVIDIA Nemotron 3.5 Super VL, served with vLLM on a Nebius AI Cloud Serverless AI endpoint. The model returns structured observations for each shelf slot. Plain deterministic code then does the planogram comparison, scoring and ranking, and fixed templates write the briefs.

About this video: 0:00 to 1:45 runs in Demo mode, which uses pre-recorded observations for a synthetic shelf image and makes no model call. The shelf images are synthetic drawings of fictional products, not real store photos. Lost-sales figures are planning estimates, not measured sales. The Hindi and Hinglish briefs say the same thing as the English brief shown just before them.

Code (MIT licence): https://github.com/sushant7631/shelf-dost

Chapters
0:00 Shelf Dost and the three shelf scenarios
0:12 Why shelf checks matter
0:25 Demo mode analysis
0:40 Slot-by-slot check and compliance
1:00 Ranked fix list and CSV export
1:15 Store-floor brief in English, Hindi and Hinglish
1:30 Custom planogram and stock editor
1:45 Live Nebius AI Cloud mode
2:10 Nebius AI Cloud setup, local tests and repository

Built for the Nebius AI Builder Hackathon.
````

Only once scene 8 shows the saved real result, add this line under "About this video":

- Live scene 8: `1:45 to 2:10 shows a real Live mode result from Nemotron 3.5 Super VL on Nebius AI Cloud, recorded on [DATE], using the same synthetic shelf image.`

## 4. Thumbnail

````text
/workspace/nebius-2027/shelf-dost/docs/youtube-thumbnail-ai-cloud-1280x720.png
````

## 5. Audience

````text
No, it's not made for kids
````

## 6. Altered or synthetic content

````text
No
````

The video is a screen recording with Sushant's own voice. The shelf pictures are plainly drawn illustrations and are labelled synthetic.

## 7. Tags

````text
Shelf Dost, Nebius, Nebius AI Cloud, NVIDIA Nemotron, Nemotron 3.5 Super VL, planogram compliance, retail shelf audit, shelf compliance, retail AI, computer vision, Hindi, Hinglish, bilingual, open source, hackathon
````

## 8. Language and category

````text
English
````
````text
Science & Technology
````

## 9. Subtitles

Do not upload the .srt file. Captions are burned into the video, so a subtitle track would show them twice.

## 10. Visibility

````text
Public
````
