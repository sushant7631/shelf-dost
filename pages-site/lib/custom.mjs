// Validation for a custom planogram / stock / observations set edited or uploaded by a judge.
// Returns { ok, errors, value } — errors are plain-English messages.

const isObj = (x) => x && typeof x === "object" && !Array.isArray(x);
const isNum = (x) => typeof x === "number" && Number.isFinite(x);

export function validateCustomInput({ planogram, stock, observations } = {}) {
  const errors = [];

  // Planogram
  if (!isObj(planogram)) errors.push("Planogram must be a JSON object with 'products' and 'shelves'.");
  const skus = new Set();
  if (isObj(planogram)) {
    if (!Array.isArray(planogram.products) || planogram.products.length === 0) {
      errors.push("Planogram 'products' must be a non-empty list.");
    } else {
      planogram.products.forEach((p, i) => {
        const at = `Product ${i + 1}`;
        if (!isObj(p)) { errors.push(`${at} must be an object.`); return; }
        if (typeof p.sku !== "string" || !p.sku.trim()) errors.push(`${at} needs a 'sku'.`);
        else if (skus.has(p.sku)) errors.push(`Duplicate product SKU '${p.sku}'.`);
        else skus.add(p.sku);
        if (typeof p.name !== "string" || !p.name.trim()) errors.push(`${at} (${p.sku ?? "?"}) needs a 'name'.`);
        if (!isNum(p.priceAud) || p.priceAud < 0) errors.push(`${at} (${p.sku ?? "?"}): 'priceAud' must be a number ≥ 0.`);
        if (!isNum(p.avgDailyUnits) || p.avgDailyUnits < 0) errors.push(`${at} (${p.sku ?? "?"}): 'avgDailyUnits' must be a number ≥ 0.`);
      });
    }
    if (!Array.isArray(planogram.shelves) || planogram.shelves.length === 0) {
      errors.push("Planogram 'shelves' must be a non-empty list.");
    } else {
      const shelfNums = new Set();
      let slotCount = 0;
      planogram.shelves.forEach((row, r) => {
        if (!isObj(row) || !Number.isInteger(row.shelf)) { errors.push(`Shelf row ${r + 1} needs an integer 'shelf' number.`); return; }
        if (shelfNums.has(row.shelf)) errors.push(`Shelf number ${row.shelf} appears twice.`);
        shelfNums.add(row.shelf);
        if (!Array.isArray(row.slots) || row.slots.length === 0) { errors.push(`Shelf ${row.shelf} needs a non-empty 'slots' list.`); return; }
        const slotNums = new Set();
        row.slots.forEach((s, i) => {
          slotCount++;
          if (!isObj(s)) { errors.push(`Shelf ${row.shelf}, slot ${i + 1} must be an object.`); return; }
          if (!Number.isInteger(s.slot)) errors.push(`Shelf ${row.shelf}, slot ${i + 1} needs an integer 'slot' number.`);
          else if (slotNums.has(s.slot)) errors.push(`Shelf ${row.shelf}: slot ${s.slot} appears twice.`);
          else slotNums.add(s.slot);
          if (typeof s.sku !== "string" || !skus.has(s.sku)) errors.push(`Shelf ${row.shelf}, slot ${s.slot ?? i + 1}: planned SKU '${s.sku}' is not in 'products'.`);
          if (!Number.isInteger(s.facings) || s.facings < 1) errors.push(`Shelf ${row.shelf}, slot ${s.slot ?? i + 1}: 'facings' must be a whole number ≥ 1.`);
        });
      });
      if (slotCount > 60) errors.push("Planogram has more than 60 slots; please keep it to 60 or fewer.");
    }
  }

  // Stock
  if (!isObj(stock) || !Array.isArray(stock.stock)) {
    errors.push("Stock must be a JSON object with a 'stock' list.");
  } else {
    stock.stock.forEach((s, i) => {
      if (!isObj(s)) { errors.push(`Stock line ${i + 1} must be an object.`); return; }
      if (typeof s.sku !== "string" || (skus.size && !skus.has(s.sku))) errors.push(`Stock line ${i + 1}: SKU '${s.sku}' is not in the planogram products.`);
      if (!isNum(s.backroomUnits) || s.backroomUnits < 0 || !Number.isInteger(s.backroomUnits)) errors.push(`Stock line ${i + 1} (${s.sku ?? "?"}): 'backroomUnits' must be a whole number ≥ 0.`);
    });
  }

  // Observations (optional: defaults to the scenario's demo observations)
  if (observations !== undefined && observations !== null) {
    const list = Array.isArray(observations) ? observations : isObj(observations) ? observations.observations : null;
    if (!Array.isArray(list)) errors.push("Observations must be a list, or an object with an 'observations' list.");
    else list.forEach((o, i) => {
      if (!isObj(o)) { errors.push(`Observation ${i + 1} must be an object.`); return; }
      if (!Number.isInteger(o.shelf) || !Number.isInteger(o.slot)) errors.push(`Observation ${i + 1} needs integer 'shelf' and 'slot'.`);
      if (o.sku !== null && o.sku !== undefined && typeof o.sku !== "string") errors.push(`Observation ${i + 1}: 'sku' must be text or null.`);
      if (o.facings !== undefined && (!isNum(o.facings) || o.facings < 0)) errors.push(`Observation ${i + 1}: 'facings' must be a number ≥ 0.`);
    });
  }

  return { ok: errors.length === 0, errors };
}
