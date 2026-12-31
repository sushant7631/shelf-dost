// CSV export of the ranked fix list (the store manager's restock / reorder sheet).

export const CSV_COLUMNS = [
  ["rank", "Rank"],
  ["shelf", "Shelf"],
  ["slot", "Slot"],
  ["type", "Alert code"],
  ["label", "Alert"],
  ["sku", "Planned SKU"],
  ["product", "Planned product"],
  ["observedSku", "Seen SKU"],
  ["backroomUnits", "Backroom units"],
  ["lostSalesAud", "Est. daily lost sales (A$)"],
  ["actionCode", "Action code"],
  ["action", "Action"],
];

/**
 * Escape one CSV cell (RFC 4180): quote if it contains comma, quote, CR or LF.
 * Also neutralise spreadsheet formula injection: text starting with = + - @ gets a leading apostrophe.
 */
export function csvCell(value) {
  if (value === null || value === undefined) return "";
  let s = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

/** Build the CSV text for a diff result. Uses CRLF line endings and a UTF-8 BOM so Excel opens it cleanly. */
export function fixListToCsv(result, { scenario } = {}) {
  const rows = [CSV_COLUMNS.map(([, title]) => csvCell(title)).join(",")];
  for (const a of result.fixList || []) {
    rows.push(CSV_COLUMNS.map(([key]) => {
      const v = a[key];
      return key === "lostSalesAud" ? csvCell(Number(v).toFixed(2)) : csvCell(v);
    }).join(","));
  }
  if (scenario) {
    rows.push("");
    rows.push([csvCell("Scenario"), csvCell(scenario.name)].join(","));
    rows.push([csvCell("Planogram compliance (%)"), csvCell(result.complianceScore)].join(","));
    rows.push([csvCell("Estimated daily lost sales (A$)"), csvCell(Number(result.estimatedDailyLostSalesAud).toFixed(2))].join(","));
  }
  return "\uFEFF" + rows.join("\r\n") + "\r\n";
}

export function csvFilename(scenarioId) {
  const safe = String(scenarioId || "shelf").replace(/[^a-z0-9-]/gi, "-");
  return `shelf-dost-fix-list-${safe}.csv`;
}
