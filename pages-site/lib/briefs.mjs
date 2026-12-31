// Store-floor briefs in English, Hindi and Hinglish.
// Briefs are built ONLY from the deterministic diff result, using fixed sentence
// templates. No language model writes them, so they can never invent numbers.

const TYPE_TEXT = {
  en: { out_of_stock: "Out of stock", low_facing: "Low facing", misplaced: "Misplaced", price_tag_missing: "Price tag missing", not_observed: "Not observed" },
  hi: { out_of_stock: "स्टॉक खत्म", low_facing: "फेसिंग कम", misplaced: "गलत जगह", price_tag_missing: "प्राइस टैग नहीं", not_observed: "दिखा नहीं" },
  hinglish: { out_of_stock: "Stock khatam", low_facing: "Facing kam", misplaced: "Galat jagah", price_tag_missing: "Price tag missing", not_observed: "Dikha nahi" },
};

const money = (n) => "A$" + Number(n).toFixed(2);

function actionText(a, lang) {
  const name = lang === "hi" ? a.productHi || a.product : a.product;
  if (lang === "en") return a.action;
  if (a.actionCode === "replace_price_tag") {
    return lang === "hi" ? "प्राइस टैग प्रिंट करके लगाएँ" : "Price tag print karke lagayein";
  }
  if (a.actionCode === "check") {
    return lang === "hi" ? "यह स्लॉट खुद जाकर देखें" : "Yeh slot khud jaakar check karein";
  }
  const backroom = a.actionCode === "restock_from_backroom";
  if (lang === "hi") {
    const verb = a.type === "misplaced" ? `गलत सामान हटाकर ${name} रखें`
      : a.type === "low_facing" ? `${name} की फेसिंग पूरी करें`
      : `खाली जगह में ${name} भरें`;
    return backroom
      ? `${verb}: बैकरूम से स्टॉक लाएँ (${a.backroomUnits} उपलब्ध)`
      : `${verb}: सप्लायर को दोबारा ऑर्डर करें (बैकरूम में 0)`;
  }
  const verb = a.type === "misplaced" ? `Galat item hataakar ${name} rakhein`
    : a.type === "low_facing" ? `${name} ki facing poori karein`
    : `Khaali jagah mein ${name} bharein`;
  return backroom
    ? `${verb}: backroom se stock laayein (${a.backroomUnits} available)`
    : `${verb}: supplier ko reorder karein (backroom mein 0)`;
}

function location(a, lang) {
  if (lang === "hi") return `शेल्फ ${a.shelf}, स्लॉट ${a.slot}`;
  return `Shelf ${a.shelf}, slot ${a.slot}`;
}

/** Build one brief. lang: "en" | "hi" | "hinglish". */
export function buildBrief(result, scenario, lang = "en", maxItems = 5) {
  if (!TYPE_TEXT[lang]) lang = "en";
  const c = result.alertCounts;
  const top = result.fixList.slice(0, maxItems);
  const bay = scenario ? `${scenario.name} (${scenario.bay})` : "this bay";
  const lines = [];

  if (lang === "hi") {
    lines.push(`${bay} — शेल्फ ब्रीफ`);
    lines.push(`प्लानोग्राम अनुपालन: ${result.complianceScore}% (${result.plannedSlots} में से ${result.compliantSlots} स्लॉट सही)।`);
    lines.push(`अनुमानित रोज़ का बिक्री नुकसान: ${money(result.estimatedDailyLostSalesAud)}।`);
    lines.push(`अलर्ट: स्टॉक खत्म ${c.out_of_stock}, फेसिंग कम ${c.low_facing}, गलत जगह ${c.misplaced}, प्राइस टैग नहीं ${c.price_tag_missing}।`);
    lines.push(top.length ? "पहले ये काम करें (सबसे ज़्यादा नुकसान वाले पहले):" : "सब ठीक है — कोई काम बाकी नहीं।");
  } else if (lang === "hinglish") {
    lines.push(`${bay} — shelf brief`);
    lines.push(`Planogram compliance: ${result.complianceScore}% (${result.plannedSlots} mein se ${result.compliantSlots} slots sahi).`);
    lines.push(`Estimated daily lost sales: ${money(result.estimatedDailyLostSalesAud)}.`);
    lines.push(`Alerts: stock khatam ${c.out_of_stock}, facing kam ${c.low_facing}, galat jagah ${c.misplaced}, price tag missing ${c.price_tag_missing}.`);
    lines.push(top.length ? "Pehle yeh kaam karein (sabse zyada loss wale pehle):" : "Sab theek hai — koi kaam baaki nahi.");
  } else {
    lines.push(`${bay} — shelf brief`);
    lines.push(`Planogram compliance: ${result.complianceScore}% (${result.compliantSlots} of ${result.plannedSlots} slots correct).`);
    lines.push(`Estimated daily lost sales: ${money(result.estimatedDailyLostSalesAud)}.`);
    lines.push(`Alerts: out of stock ${c.out_of_stock}, low facing ${c.low_facing}, misplaced ${c.misplaced}, price tag missing ${c.price_tag_missing}.`);
    lines.push(top.length ? "Do these first (biggest revenue impact first):" : "All good — nothing to fix.");
  }

  for (const a of top) {
    const name = lang === "hi" ? a.productHi || a.product : a.product;
    lines.push(`${a.rank}. ${location(a, lang)} — ${TYPE_TEXT[lang][a.type]}: ${name} (~${money(a.lostSalesAud)}/day). ${actionText(a, lang)}.`);
  }
  if (result.fixList.length > top.length) {
    const more = result.fixList.length - top.length;
    lines.push(lang === "hi" ? `...और ${more} काम सूची में हैं।` : lang === "hinglish" ? `...aur ${more} kaam list mein hain.` : `...and ${more} more in the fix list.`);
  }
  return lines.join("\n");
}

export function buildAllBriefs(result, scenario) {
  return {
    en: buildBrief(result, scenario, "en"),
    hi: buildBrief(result, scenario, "hi"),
    hinglish: buildBrief(result, scenario, "hinglish"),
  };
}
