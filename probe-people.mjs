// One-off probe: can we discern "born here" / "lives here" facts?
// Census of Notable-people sections (stub vs. real name lists) + a
// corpus-wide scan for current-residence phrasing.
import { readFileSync } from "node:fs";
const raw = JSON.parse(readFileSync(new URL("./raw-towns.json", import.meta.url), "utf8"));
const clip = (s, n) => (s || "").replace(/\s+/g, " ").slice(0, n);

let stub = 0, listy = 0, prose = 0, none = 0;
const samples = [];
const stubExamples = [];
for (const r of raw) {
  const secs = r.sections || {};
  const key = Object.keys(secs).find((s) => /^Notable people$/i.test(s));
  if (!key) { none++; continue; }
  const text = (secs[key] || "").replace(/\s+/g, " ").trim();
  // Strip wiki-artifact boilerplate to see what content is actually there.
  const real = text
    .replace(/Main article:[^.]*/gi, "")
    .replace(/Category:[^.]*/gi, "")
    .replace(/See also:[^.]*/gi, "")
    .trim();
  const bdYears = (real.match(/\([12]?\d{3}[–—-]\d{2,4}\)/g) || []).length;
  const bornTags = (real.match(/\(born /gi) || []).length;
  const names = Math.max(bdYears, bornTags);
  if (real.length < 120) {
    stub++;
    if (stubExamples.length < 6) stubExamples.push(r.page + " :: " + clip(text, 150));
  } else if (names >= 2) {
    listy++;
    if (samples.length < 14) samples.push(`${r.page} [${names} names] :: ${clip(real, 170)}`);
  } else {
    prose++;
    if (samples.length < 14) samples.push(`${r.page} [prose] :: ${clip(real, 170)}`);
  }
}
console.log(`sections: none=${none} stub=${stub} listy(2+ names)=${listy} prose/other=${prose}`);
console.log("\n--- stub examples ---");
stubExamples.forEach((s) => console.log(s));
console.log("\n--- content examples ---");
samples.forEach((s) => console.log(s));

// Current-residence phrasing anywhere in lead + sections.
let liveHits = 0;
const liveExamples = [];
for (const r of raw) {
  const all = (r.lead || []).join(" ") + " " + Object.values(r.sections || {}).join(" ");
  const m = all.match(/[^.]{0,70}(?:currently (?:live|reside)s?|lives in|live in|resides in|reside in)[^.]{0,70}/i);
  if (m) {
    liveHits++;
    if (liveExamples.length < 10) liveExamples.push(r.page + " :: " + clip(m[0], 120));
  }
}
console.log(`\nresidence-phrasing hits: ${liveHits}`);
liveExamples.forEach((s) => console.log(s));

// "was born in <town>" / birthplace phrasing in leads (expand existing type?)
let birthHits = 0;
const birthExamples = [];
for (const r of raw) {
  const l = (r.lead || []).join(" ");
  const m = l.match(/[^.]{0,70}(?:birthplace of|born in|born and (?:raised|lived) in)[^.]{0,90}/i);
  if (m) {
    birthHits++;
    if (birthExamples.length < 12) birthExamples.push(r.page + " :: " + clip(m[0], 130));
  }
}
console.log(`\nlead birth-phrasing hits: ${birthHits}`);
birthExamples.forEach((s) => console.log(s));