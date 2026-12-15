// Research scan: what OTHER facts exist across the 351 articles that could
// make clues more interesting? Measures availability + prints real examples.
import { readFileSync } from "node:fs";

const raw = JSON.parse(readFileSync(new URL("./raw-towns.json", import.meta.url), "utf8"));
const munis = JSON.parse(readFileSync(new URL("./municipalities.json", import.meta.url), "utf8"));
const byPage = new Map(munis.map((m) => [m.page, m]));
const name = (r) => (byPage.get(r.page) || { name: r.page }).name;
const lead = (r) => (r.lead || []).join(" ");
const sec = (r, re) => Object.entries(r.sections || {}).find(([k]) => re.test(k));

const clip = (s, n = 95) => s.replace(/\s+/g, " ").trim().slice(0, n);
function probe(label, fn, maxEx = 3) {
  const hits = [];
  for (const r of raw) {
    const hit = fn(r);
    if (hit) hits.push([name(r), hit]);
  }
  console.log(`\n== ${label}: ${hits.length} articles`);
  for (const [n, h] of hits.slice(0, maxEx)) console.log(`   ${n}: ${clip(h)}`);
  return hits.length;
}

// 1. "In popular culture" sections
probe("In popular culture section", (r) => {
  const s = sec(r, /^In popular culture$/i);
  return s ? clip(s[1], 110) : null;
}, 4);

// 2. lead: known as / known for / nicknamed
probe("lead: known as/for/nicknamed", (r) => {
  const m = lead(r).match(/(?:is known as|known for|nicknamed|dubbed)\s+([^.,;]{3,60})/i);
  return m ? m[0] : null;
}, 4);

// 3. lead: site of / birthplace of (beyond current strict birthplace capture)
probe("lead: site of", (r) => {
  const m = lead(r).match(/(?:the site of|site of|location of)\s+([^.,;]{3,70})/i);
  return m ? m[0] : null;
}, 4);
probe("lead: born/grew up (any resident phrasing)", (r) => {
  const m = lead(r).match(/\b(?:was born|grew up|raised|lived)\b[^.]{0,80}/i);
  return m ? m[0] : null;
}, 3);

// 4. lead: firsts
probe("lead: 'first ...'", (r) => {
  const m = lead(r).match(/(?:the first|first)\s+[^.]{3,80}/i);
  return m ? clip(m[0], 90) : null;
}, 5);

// 5. etymology / name meaning (lead + History)
probe("etymology: name derived/means (lead+History)", (r) => {
  const txt = lead(r) + " " + ((r.sections || {})["History"] || "");
  const m = txt.match(/[^.]*\b(?:derived from|corrupted from|corruption of|a corruption|name (?:comes|is derived)|word means|means "|meaning "|from the (?:Massachusetts|Algonquian|Nipmuc|Wampanoag|Narragansett|Abenaki|Mohegan|Penobscot|[A-Za-z]+) (?:word|language|term))[^.]*\./i);
  return m ? clip(m[0], 130) : null;
}, 6);

// 6. colleges/universities in lead
probe("lead: College/University named", (r) => {
  const m = lead(r).match(/\b[A-Z][A-Za-z'.&]+ (?:College|University|Institute of|Academy)\b/);
  return m ? m[0] : null;
}, 5);

// 7. historic landmark designations in lead
probe("lead: NHL / NRHP / historic district", (r) => {
  const m = lead(r).match(/[^.]*\b(?:National Historic Landmark|National Register of Historic Places|historic district|listed on the National)[^.]*\./i);
  return m ? clip(m[0], 110) : null;
}, 4);

// 8. sports
probe("sports: home of/stadium/arena/team (lead+sections)", (r) => {
  const txt = lead(r) + " " + Object.values(r.sections || {}).join(" ");
  const m = txt.match(/[^.]*(?:home of the|home to the|spring training|stadium|arena|minor league|college hockey|basketball|football team)[^.]*\./i);
  return m ? clip(m[0], 110) : null;
}, 4);

// 9. Mayflower/Pilgrim lore
probe("Mayflower/Pilgrim in lead", (r) => {
  const m = lead(r).match(/[^.]*(?:Mayflower|Pilgrim)[^.]*\./i);
  return m ? clip(m[0], 110) : null;
}, 4);

// 10. legends
probe("legend in lead+History", (r) => {
  const txt = lead(r) + " " + ((r.sections || {})["History"] || "");
  const m = txt.match(/[^.]*\blegend(?:s|ed|ary)?\b[^.]*\./i);
  return m ? clip(m[0], 110) : null;
}, 4);

// 11. Highest-elevation infobox rows (superlative potential)
console.log("\n== infobox 'Highest elevation' rows (top 8):");
const highs = [];
for (const r of raw) {
  const row = (r.infobox || []).find((x) => /^highest elevation/i.test(x.key.split("•").pop().trim()));
  if (row) {
    const n = parseInt((row.value.match(/([\d,]+)\s*ft/) || [])[1]?.replace(/,/g, ""));
    if (n) highs.push([name(r), n, row.value.slice(0, 40)]);
  }
}
highs.sort((a, b) => b[1] - a[1]);
console.log(`   ${highs.length} towns have a Highest-elevation row`);
for (const [n, ft, v] of highs.slice(0, 8)) console.log(`   ${n}: ${v}`);

// 12. sister cities sample (extractability check)
probe("sister cities section sample", (r) => {
  const s = sec(r, /sister|twin/i);
  return s ? `${s[0]} => ${clip(s[1], 100)}` : null;
}, 3);

// 13. Notable people: how extractable are names? sample 3 section heads
probe("Notable people section head sample", (r) => {
  const s = sec(r, /^Notable people$/i);
  return s ? clip(s[1], 120) : null;
}, 3);
