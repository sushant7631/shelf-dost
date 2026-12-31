// Deterministic retail-planning diff engine.
// Compares shelf observations (from the demo fixture or from Nemotron 3.5 Super VL)
// against the planogram and the backroom stock file. No model is involved here,
// so the same inputs always give the same numbers.

/** Share of a product's daily sales assumed lost when the problem is partial. */
export const LOSS_FACTORS = {
  out_of_stock: 1.0, // planned product missing from its slot: all of its daily sales at risk
  misplaced: 0.5, // wrong product in the slot: shoppers struggle to find the planned one
  low_facing: 0.5, // multiplied by the share of planned facings that are missing
  price_tag_missing: 0.1, // shoppers hesitate when no price is shown
};

export const ALERT_LABELS = {
  out_of_stock: "Out of stock",
  low_facing: "Low facing",
  misplaced: "Misplaced",
  price_tag_missing: "Price tag missing",
};

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const round1 = (n) => Math.round((n + Number.EPSILON) * 10) / 10;

/**
 * Check that observations have the expected shape.
 * Returns { ok, errors, observations } with cleaned values.
 */
export function validateObservations(raw, planogram) {
  const errors = [];
  const list = Array.isArray(raw) ? raw : raw && Array.isArray(raw.observations) ? raw.observations : null;
  if (!list) return { ok: false, errors: ["observations must be an array"], observations: [] };
  const known = new Set(planogram.products.map((p) => p.sku));
  const seen = new Set();
  const cleaned = [];
  for (const [i, o] of list.entries()) {
    if (!o || typeof o !== "object") { errors.push(`observation ${i} is not an object`); continue; }
    const shelf = Number(o.shelf), slot = Number(o.slot);
    if (!Number.isInteger(shelf) || !Number.isInteger(slot)) { errors.push(`observation ${i} has no shelf/slot`); continue; }
    const key = `${shelf}-${slot}`;
    if (seen.has(key)) { errors.push(`duplicate observation for shelf ${shelf} slot ${slot}`); continue; }
    seen.add(key);
    let sku = o.sku === undefined || o.sku === "" || o.sku === "empty" ? null : o.sku;
    if (sku !== null && !known.has(sku)) {
      // Unknown product: keep it, but mark it so the UI can flag it.
      sku = String(sku);
    }
    let facings = Number(o.facings);
    if (!Number.isFinite(facings) || facings < 0) facings = sku === null ? 0 : 1;
    facings = Math.round(facings);
    if (sku === null) facings = 0;
    const priceTag = !(o.priceTag === false || o.priceTag === "false" || o.price_tag === false);
    // A missing or null confidence stays null (Number(null) would otherwise become 0).
    const confidence = o.confidence !== null && o.confidence !== undefined && o.confidence !== "" && Number.isFinite(Number(o.confidence)) ? Number(o.confidence) : null;
    cleaned.push({ shelf, slot, sku, facings, priceTag, confidence, unknownSku: sku !== null && !known.has(sku) });
  }
  return { ok: errors.length === 0, errors, observations: cleaned };
}

/**
 * Main diff.
 * @param planogram { products: [...], shelves: [{ shelf, slots: [{ slot, sku, facings }] }] }
 * @param stock     { stock: [{ sku, backroomUnits }] }
 * @param observations array of { shelf, slot, sku|null, facings, priceTag, confidence }
 */
export function analyseShelf(planogram, stock, observations) {
  const products = Object.fromEntries(planogram.products.map((p) => [p.sku, p]));
  const backroom = Object.fromEntries((stock.stock || []).map((s) => [s.sku, Number(s.backroomUnits) || 0]));
  const obsMap = new Map(observations.map((o) => [`${o.shelf}-${o.slot}`, o]));

  const alerts = [];
  const slotResults = [];
  let plannedSlots = 0;
  let compliantSlots = 0;
  let plannedFacings = 0;
  let correctFacings = 0;

  for (const row of planogram.shelves) {
    for (const planned of row.slots) {
      plannedSlots++;
      plannedFacings += planned.facings;
      const p = products[planned.sku];
      const o = obsMap.get(`${row.shelf}-${planned.slot}`);
      const where = { shelf: row.shelf, slot: planned.slot };
      const dailyValue = p.priceAud * p.avgDailyUnits; // A$ of average daily sales for this product
      const slotAlerts = [];

      if (!o) {
        // Not seen by the observer: count as not compliant, ask a person to check.
        slotResults.push({ ...where, plannedSku: planned.sku, plannedFacings: planned.facings, observedSku: null, status: "not_observed", compliant: false, issues: ["not_observed"] });
        alerts.push(makeAlert("not_observed", where, p, null, 0, backroom, "Check this slot: it was not reported"));
        continue;
      }

      const empty = o.sku === null || o.facings === 0;
      if (empty) {
        slotAlerts.push(makeAlert("out_of_stock", where, p, o, dailyValue * LOSS_FACTORS.out_of_stock, backroom));
      } else if (o.sku !== planned.sku) {
        slotAlerts.push(makeAlert("misplaced", where, p, o, dailyValue * LOSS_FACTORS.misplaced, backroom, null, products[o.sku]));
      } else {
        const good = Math.min(o.facings, planned.facings);
        correctFacings += good;
        if (o.facings < planned.facings) {
          const missingShare = (planned.facings - o.facings) / planned.facings;
          slotAlerts.push(makeAlert("low_facing", where, p, o, dailyValue * missingShare * LOSS_FACTORS.low_facing, backroom, null, null, planned.facings));
        }
      }

      // A price-tag check only makes sense when something is on the shelf.
      if (!empty && o.priceTag === false) {
        slotAlerts.push(makeAlert("price_tag_missing", where, p, o, dailyValue * LOSS_FACTORS.price_tag_missing, backroom));
      }

      const compliant = slotAlerts.length === 0;
      if (compliant) compliantSlots++;
      alerts.push(...slotAlerts);
      slotResults.push({
        ...where,
        plannedSku: planned.sku,
        plannedFacings: planned.facings,
        observedSku: o.sku,
        observedFacings: o.facings,
        priceTag: o.priceTag,
        confidence: o.confidence,
        lowConfidence: o.confidence !== null && o.confidence < 0.6,
        compliant,
        issues: slotAlerts.map((a) => a.type),
      });
    }
  }

  // Rank by estimated daily lost sales (highest first); ties broken by shelf then slot.
  alerts.sort((a, b) => b.lostSalesAud - a.lostSalesAud || a.shelf - b.shelf || a.slot - b.slot);
  alerts.forEach((a, i) => { a.rank = i + 1; });

  const totalLost = round2(alerts.reduce((s, a) => s + a.lostSalesAud, 0));
  const counts = { out_of_stock: 0, low_facing: 0, misplaced: 0, price_tag_missing: 0, not_observed: 0 };
  for (const a of alerts) counts[a.type]++;

  return {
    complianceScore: round1((compliantSlots / plannedSlots) * 100),
    facingFillRate: round1((correctFacings / plannedFacings) * 100),
    plannedSlots,
    compliantSlots,
    estimatedDailyLostSalesAud: totalLost,
    alertCounts: counts,
    alerts,
    fixList: alerts,
    slots: slotResults,
    assumptions: {
      lossFactors: LOSS_FACTORS,
      note: "Lost sales are planning estimates: price x average daily units x loss factor. They are not measured sales.",
    },
  };
}

function makeAlert(type, where, plannedProduct, obs, lost, backroom, customAction, observedProduct, plannedFacings) {
  const backroomUnits = backroom[plannedProduct.sku] || 0;
  let action;
  let actionCode;
  if (customAction) {
    action = customAction;
    actionCode = "check";
  } else if (type === "price_tag_missing") {
    action = `Print and attach the A$${plannedProduct.priceAud.toFixed(2)} price tag`;
    actionCode = "replace_price_tag";
  } else {
    const verb = type === "misplaced"
      ? `Move ${observedProduct ? observedProduct.name : obs.sku} out and put ${plannedProduct.name} in`
      : type === "low_facing"
        ? `Top up ${plannedProduct.name} to ${plannedFacings} facings (now ${obs.facings})`
        : `Fill the gap with ${plannedProduct.name}`;
    if (backroomUnits > 0) {
      action = `${verb}: restock from backroom (${backroomUnits} on hand)`;
      actionCode = "restock_from_backroom";
    } else {
      action = `${verb}: trigger supplier reorder (0 in backroom)`;
      actionCode = "trigger_supplier_reorder";
    }
  }
  return {
    type,
    label: ALERT_LABELS[type] || "Not observed",
    shelf: where.shelf,
    slot: where.slot,
    sku: plannedProduct.sku,
    product: plannedProduct.name,
    productHi: plannedProduct.nameHi,
    observedSku: obs ? obs.sku : null,
    observedProduct: observedProduct ? observedProduct.name : null,
    backroomUnits,
    lostSalesAud: round2(lost),
    actionCode,
    action,
  };
}
