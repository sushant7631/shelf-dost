#!/usr/bin/env python3
"""Build the SYNTHETIC shelf evaluation set for Shelf Dost.

Reads the three existing scenario shelf PNGs (public/shelves/<id>.png, themselves
generated from the planogram + demo observations) and the demo observations
(data/<id>.observations.json), and writes, for each scenario:
  data/eval-synthetic/<id>.synthetic.png          image with a clear SYNTHETIC banner
  data/eval-synthetic/<id>.ground-truth.json     ground-truth slot labels
  data/eval-synthetic/<id>.request.json          ready POST body for /api/analyse/live
plus data/eval-synthetic/manifest.json.

These are synthetic drawings, not real shelf photos. Ground truth comes straight
from the scenario observation files; nothing is measured or invented here.
Run from the repo root: python3 scripts/prepare_eval_shelves.py
"""
import base64, json, os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "eval-synthetic")
os.makedirs(OUT, exist_ok=True)

def load(p):
    with open(os.path.join(ROOT, p), encoding="utf-8") as f:
        return json.load(f)

def font(size, bold=False):
    name = "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"
    return ImageFont.truetype("/usr/share/fonts/truetype/dejavu/" + name, size)

scenarios = load("data/scenarios.json")["scenarios"]
manifest = {
    "name": "Shelf Dost synthetic evaluation set",
    "synthetic": True,
    "warning": "All images are SYNTHETIC drawings generated from the scenario data. They are not real shelf photos and results on them must be reported as synthetic-image results.",
    "groundTruthSource": "data/<scenarioId>.observations.json (the pre-recorded demo observations the images were drawn from)",
    "liveEndpoint": "POST /api/analyse/live with body {scenarioId, imageDataUrl}",
    "items": [],
}
BANNER_H = 44
for sc in scenarios:
    sid = sc["id"]
    src = Image.open(os.path.join(ROOT, "public", "shelves", sid + ".png")).convert("RGB")
    w, h = src.size
    img = Image.new("RGB", (w, h + BANNER_H), "#7f1d1d")
    img.paste(src, (0, 0))
    d = ImageDraw.Draw(img)
    d.text((14, h + 10), "SYNTHETIC IMAGE - NOT A REAL PHOTO", font=font(20, True), fill="#ffffff")
    d.text((w - 14, h + 13), "Shelf Dost evaluation set - fictional products", font=font(15), fill="#fecaca", anchor="ra")
    png_name = sid + ".synthetic.png"
    img.save(os.path.join(OUT, png_name), optimize=True)

    obs = load("data/" + sc["demoObservations"])
    plano = load("data/" + sc["planogram"])
    names = {p["sku"]: p["name"] for p in plano["products"]}
    planned = {(s["shelf"], sl["slot"]): sl for s in plano["shelves"] for sl in s["slots"]}
    gt = []
    for o in obs["observations"]:
        p = planned[(o["shelf"], o["slot"])]
        gt.append({
            "shelf": o["shelf"], "slot": o["slot"],
            "sku": o["sku"], "productName": names.get(o["sku"]) if o["sku"] else None,
            "facings": o["facings"], "priceTag": o["priceTag"],
            "plannedSku": p["sku"], "plannedFacings": p["facings"],
            "empty": o["sku"] is None or o["facings"] == 0,
        })
    gt_doc = {
        "scenarioId": sid,
        "scenarioName": sc["name"],
        "synthetic": True,
        "note": "Ground-truth labels for the SYNTHETIC image " + png_name + ". Not a real photo and not a model response.",
        "image": png_name,
        "planogram": "data/" + sc["planogram"],
        "stock": "data/" + sc["stock"],
        "labelFields": {
            "sku": "product SKU seen in the slot, or null if the slot is empty",
            "facings": "number of visible units facing the shopper (0 if empty)",
            "priceTag": "true if a price label is present on the shelf rail under the slot",
            "plannedSku": "SKU the planogram assigns to this slot (context only)",
            "plannedFacings": "facings the planogram assigns to this slot (context only)",
        },
        "slots": gt,
    }
    with open(os.path.join(OUT, sid + ".ground-truth.json"), "w", encoding="utf-8") as f:
        json.dump(gt_doc, f, indent=2, ensure_ascii=False)
        f.write("\n")
    with open(os.path.join(OUT, png_name), "rb") as f:
        b64 = base64.b64encode(f.read()).decode("ascii")
    with open(os.path.join(OUT, sid + ".request.json"), "w", encoding="utf-8") as f:
        json.dump({"scenarioId": sid, "imageDataUrl": "data:image/png;base64," + b64}, f)
    manifest["items"].append({
        "scenarioId": sid, "image": png_name,
        "groundTruth": sid + ".ground-truth.json",
        "requestBody": sid + ".request.json",
        "slots": len(gt),
    })
with open(os.path.join(OUT, "manifest.json"), "w", encoding="utf-8") as f:
    json.dump(manifest, f, indent=2, ensure_ascii=False)
    f.write("\n")
print("wrote", len(manifest["items"]), "synthetic evaluation items to data/eval-synthetic/")
