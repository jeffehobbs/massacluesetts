// Extract the full table of Massachusetts municipalities from the
// "List of municipalities in Massachusetts" page (fetched via REST v1 HTML).
// Writes municipalities.json: [{ page, name, type, county, gov, pop2020, pop2010, change, totalArea, landArea, established }]
import { readFileSync, writeFileSync } from "node:fs";

const html = readFileSync(new URL("./muni-list.html", import.meta.url), "utf8");
const tables = html.match(/<table[\s\S]*?<\/table>/g);
const t = tables[2]; // the 352-row master table
const rows = t.split(/<tr[^>]*>/).slice(1);

const strip = (c) => c
  .replace(/<[^>]*>/g, "")
  .replace(/&#160;|&nbsp;/g, " ")
  .replace(/&#\d+;/g, " ")
  .replace(/&amp;/g, "&")
  .replace(/\s+/g, " ")
  .trim();

const out = [];
for (const row of rows) {
  const cells = row.match(/<t[hd][^>]*>[\s\S]*?<\/t[hd]>/g) || [];
  if (cells.length < 10) continue;
  const linkM = cells[0].match(/href="(?:\/wiki\/|\.\/)([^"]+)"/);
  if (!linkM) continue; // header row etc.
  const page = decodeURIComponent(linkM[1]);
  const text = cells.map(strip);
  out.push({
    page,
    name: text[0],
    type: text[1],
    county: text[2].replace(/\s*\(seat\)\s*/, ""),
    countySeat: /\(seat\)/.test(text[2]),
    gov: text[3],
    pop2020: Number(text[4].replace(/,/g, "")),
    pop2010: Number(text[5].replace(/,/g, "")),
    change: text[6],
    totalArea: text[7],
    landArea: text[8],
    established: text[9],
  });
}

writeFileSync(new URL("./municipalities.json", import.meta.url), JSON.stringify(out, null, 2));
console.log(`Extracted ${out.length} municipalities`);
const byType = {};
for (const m of out) byType[m.type] = (byType[m.type] || 0) + 1;
console.log("By type:", JSON.stringify(byType));
const byCounty = {};
for (const m of out) byCounty[m.county] = (byCounty[m.county] || 0) + 1;
console.log("By county:", JSON.stringify(byCounty));
console.log("Established values sample:", out.slice(0, 5).map((m) => m.established));
const noEst = out.filter((m) => !/^\d{4}$/.test(m.established));
console.log("Non-4-digit established:", noEst.length, noEst.slice(0, 10).map((m) => `${m.name}="${m.established}"`));