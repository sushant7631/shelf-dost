// Generates the three synthetic shelf images (SVG) from the planogram + demo observations,
// so the picture always matches the demo data. Run: node scripts/generate_shelves.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = (p) => JSON.parse(readFileSync(path.join(root, p), "utf8"));
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");

const scenarios = read("data/scenarios.json").scenarios;

for (const sc of scenarios) {
  const plano = read("data/" + sc.planogram);
  const obs = read("data/" + sc.demoObservations).observations;
  const products = Object.fromEntries(plano.products.map((p) => [p.sku, p]));
  const W = 960, H = 640, left = 70, top = 90, slotW = 270, shelfH = 170, gapX = 12;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(sc.name)} synthetic shelf photo">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f7f3ec"/><stop offset="1" stop-color="#e9e1d3"/></linearGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect x="40" y="60" width="880" height="560" rx="10" fill="#fbfaf7" stroke="#b8a98f" stroke-width="6"/>
  <text x="60" y="42" font-family="DejaVu Sans, Arial" font-size="22" font-weight="700" fill="#3b3226">${esc(sc.name)}</text>
  <text x="900" y="42" text-anchor="end" font-family="DejaVu Sans, Arial" font-size="15" fill="#7a6a55">${esc(sc.bay)} · synthetic demo image</text>`;

  plano.shelves.forEach((row, r) => {
    const y = top + r * shelfH;
    row.slots.forEach((slot, i) => {
      const x = left + i * (slotW + gapX);
      const o = obs.find((q) => q.shelf === row.shelf && q.slot === slot.slot) || { sku: null, facings: 0, priceTag: true };
      // slot outline and position label
      svg += `<rect x="${x}" y="${y}" width="${slotW}" height="${shelfH - 22}" fill="#ffffff" stroke="#e3dccf" stroke-dasharray="4 4"/>`;
      svg += `<text x="${x + 6}" y="${y + 16}" font-family="DejaVu Sans, Arial" font-size="12" fill="#9a8c78">S${row.shelf}-${slot.slot}</text>`;
      const prod = o.sku ? products[o.sku] : null;
      const facings = prod ? o.facings : 0;
      if (prod && facings > 0) {
        const unitW = Math.min(58, (slotW - 24) / Math.max(slot.facings, facings));
        for (let f = 0; f < facings; f++) {
          const ux = x + 12 + f * (unitW + 4);
          const uh = 104, uy = y + shelfH - 30 - uh;
          svg += `<rect x="${ux}" y="${uy}" width="${unitW}" height="${uh}" rx="6" fill="${prod.colour}" stroke="#00000022"/>`;
          svg += `<rect x="${ux + 6}" y="${uy + 34}" width="${unitW - 12}" height="${30}" rx="3" fill="#ffffffdd"/>`;
          svg += `<text x="${ux + unitW / 2}" y="${uy + 53}" text-anchor="middle" font-family="DejaVu Sans, Arial" font-size="${unitW < 46 ? 8 : 10}" font-weight="700" fill="#222">${esc(prod.label)}</text>`;
        }
      } else {
        // empty gap
        svg += `<rect x="${x + 30}" y="${y + 40}" width="${slotW - 60}" height="${90}" rx="6" fill="none" stroke="#c0392b" stroke-width="2" stroke-dasharray="8 6"/>`;
        svg += `<text x="${x + slotW / 2}" y="${y + 92}" text-anchor="middle" font-family="DejaVu Sans, Arial" font-size="16" fill="#c0392b">EMPTY</text>`;
      }
      // shelf board + price tag rail
      const boardY = y + shelfH - 22;
      svg += `<rect x="${x - 4}" y="${boardY}" width="${slotW + 8}" height="${14}" fill="#c9b79a"/>`;
      if (o.priceTag) {
        const planned = products[slot.sku];
        svg += `<rect x="${x + slotW / 2 - 34}" y="${boardY + 1}" width="${68}" height="${12}" rx="2" fill="#fffbe6" stroke="#d4c27a"/>`;
        svg += `<text x="${x + slotW / 2}" y="${boardY + 10.5}" text-anchor="middle" font-family="DejaVu Sans, Arial" font-size="9" fill="#333">A$${planned.priceAud.toFixed(2)}</text>`;
      }
    });
  });
  svg += `<text x="60" y="632" font-family="DejaVu Sans, Arial" font-size="12" fill="#7a6a55">Fictional products and prices. Generated for the Shelf Dost demo.</text></svg>\n`;
  writeFileSync(path.join(root, "public/shelves", sc.id + ".svg"), svg);
  console.log("wrote public/shelves/" + sc.id + ".svg");
}
