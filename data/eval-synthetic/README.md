# Synthetic evaluation set (NOT real photos)

All three images here are **SYNTHETIC** drawings generated from the Shelf Dost scenario data. They are **not real shelf photos**. Any result measured on them must be reported as a synthetic-image result.

| Scenario | Image | Ground truth | Ready request body for `POST /api/analyse/live` |
| --- | --- | --- | --- |
| Beverage Aisle Gap | `beverage-gap.synthetic.png` | `beverage-gap.ground-truth.json` | `beverage-gap.request.json` |
| Diwali Festive Endcap | `diwali-endcap.synthetic.png` | `diwali-endcap.ground-truth.json` | `diwali-endcap.request.json` |
| Everyday Homewares Bay | `homewares-bay.synthetic.png` | `homewares-bay.ground-truth.json` | `homewares-bay.request.json` |

- Each image is the scenario shelf PNG with a banner: "SYNTHETIC IMAGE - NOT A REAL PHOTO".
- Ground truth is copied from `data/<scenarioId>.observations.json`, the observations the pictures were drawn from. Each slot lists `sku` (null if empty), `facings`, `priceTag`, plus the planned SKU and facings for context.
- Each request body is `{ "scenarioId": ..., "imageDataUrl": "data:image/png;base64,..." }`, the format the live endpoint accepts.
- Rebuild the set: `python3 scripts/prepare_eval_shelves.py`

## Run the evaluation

```bash
node scripts/evaluate_synthetic.mjs --check   # offline check of the set, no Nebius call
node scripts/evaluate_synthetic.mjs --mock    # plumbing check against a local mock (NOT a model result)
node scripts/evaluate_synthetic.mjs           # real run; needs NEBIUS_API_KEY in .env or the environment
```

The real run reports slot SKU accuracy, facings accuracy, price-tag accuracy, gap precision/recall, JSON validity, compliance-score error against the ground truth, and the telemetry the app returns. Without a key it exits with code 2 and calls nothing.
