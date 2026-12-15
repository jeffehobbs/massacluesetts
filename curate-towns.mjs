// Curator: turn raw-towns.json + municipalities.json into quiz-ready data.
// For every town: build a facts object, render clue sentences from templates,
// gate on minimum clue count, and emit data.js + a curation report.
//
// Clue types are ordered generic -> specific (TYPE_ORDER); the game engine
// reveals them in that order, mirroring Personal Life's vague-to-specific
// subheading reveal. Each clue carries a normalized `value` so the engine can
// build a fairness index (a decoy may never share a revealed clue's value).
//
// Usage: node curate-towns.mjs [rawInput.json]   (default ./raw-towns.json)
import { readFileSync, writeFileSync } from "node:fs";

const RAW = new URL(process.argv[2] ? "./" + process.argv[2] : "./raw-towns.json", import.meta.url);
const MUNIS = JSON.parse(readFileSync(new URL("./municipalities.json", import.meta.url), "utf8"));
const raw = JSON.parse(readFileSync(RAW, "utf8"));
const muniByPage = Object.fromEntries(MUNIS.map((m) => [m.page, m]));

// ---------------------------------------------------------------- regions
const REGION = {
  Berkshire: "western Massachusetts",
  Franklin: "western Massachusetts",
  Hampden: "western Massachusetts",
  Hampshire: "western Massachusetts",
  Worcester: "central Massachusetts",
  Essex: "northeastern Massachusetts",
  Middlesex: "northeastern Massachusetts",
  Suffolk: "northeastern Massachusetts",
  Bristol: "southeastern Massachusetts",
  Plymouth: "southeastern Massachusetts",
  Norfolk: "southeastern Massachusetts",
  Barnstable: "Cape Cod",
  Dukes: "the Islands",
  Nantucket: "the Islands",
};

// ------------------------------------------------------- government forms
const GOV_TEXT = {
  "Open town meeting": "Governed by an open town meeting: residents vote on budgets and bylaws directly, in person, one day a year.",
  "Representative town meeting": "Governed by a representative town meeting: voters elect delegates who decide town business.",
  "Mayor-Council": "Runs a mayor-council government.",
  "Manager-Council": "Runs a council-manager government: a professional manager handles day-to-day operations.",
  "Mayor-Manager-Council": "Runs a hybrid government: a mayor, a council, and a professional manager.",
  "Administrator-Council": "Runs an administrator-council government.",
};

// ------------------------------------------------------- population tiers
const TIERS = [
  [1000, "Fewer than 1,000 people call this place home."],
  [2500, "Between 1,000 and 2,500 people call this place home."],
  [5000, "Around 2,500 to 5,000 people call this place home."],
  [10000, "Between 5,000 and 10,000 people call this place home."],
  [20000, "Around 10,000 to 20,000 people call this place home."],
  [50000, "Between 20,000 and 50,000 people call this place home."],
  [100000, "Around 50,000 to 100,000 people call this place home."],
  [Infinity, "More than 100,000 people call this place home."],
];
const popTier = (pop) => {
  for (let i = 0; i < TIERS.length; i++) if (pop < TIERS[i][0]) return i;
  return TIERS.length - 1;
};

// Reveal order: generic -> specific.
const TYPE_ORDER = ["official", "county", "gov", "settled", "established", "population", "elevation", "countySeat", "demonym", "namedFor", "nickname", "motto", "homeOf", "birthplace"];
// Clues that come from the article (vs. guaranteed list-page facts).
const ARTICLE_TYPES = new Set(["settled", "elevation", "countySeat", "demonym", "namedFor", "nickname", "motto", "homeOf", "birthplace"]);
// Clues that need a human eyeball before shipping: lead-paragraph regexes
// (homeOf, birthplace) and infobox values with known surface noise
// (nickname/motto: quoted or stacked cells, language-tag leftovers).
const REVIEW_TYPES = new Set(["homeOf", "birthplace", "nickname", "motto"]);

// --- human review pass (Dec 2026, full dump read line-by-line) ---
// Clues to drop outright: Wikipedia-side errors, truncated captures,
// region-wide "home to" facts, mascots, and cells that just aren't quiz
// material. Keys are "<page>|<type>"; note Boston's page key is plain
// "Boston" (its article has no ",_Massachusetts" suffix).
const REVIEW_DROP = new Set([
  // demonyms: run-together cell / infobox error
  "Holyoke,_Massachusetts|demonym",      // "HolyokerHolyokian (rare)" concatenated
  "Marblehead,_Massachusetts|demonym",   // "Header" — Wikipedia-side error
  // nicknames: former-name suffixes, mascots, bare abbreviations, dupes
  "Georgetown,_Massachusetts|nickname",        // "New Rowley (former official name)"
  "Lanesborough,_Massachusetts|nickname",      // "New Framingham (former official name)"
  "West_Stockbridge,_Massachusetts|nickname",  // "Queensborough (former official name)"
  "Lee,_Massachusetts|nickname",               // "Wildcats" — a mascot, not a nickname
  "Kingston,_Massachusetts|nickname",          // "Delano's Wharf (Kingston Bay)" — a place
  "Marblehead,_Massachusetts|nickname",        // "MHD" — bare abbreviation
  "West_Bridgewater,_Massachusetts|nickname",  // "WB"
  "North_Brookfield,_Massachusetts|nickname",  // "NB"
  "Stoughton,_Massachusetts|nickname",         // duplicates Lexington's cell (Wikipedia error)
  // homeOf: truncated captures or facts too broad/insider to quiz
  "Newton,_Massachusetts|homeOf",         // "the Charles River" — region-wide
  "Chicopee,_Massachusetts|homeOf",       // "specialty manufacturers" — not a place
  "Groton,_Massachusetts|homeOf",         // truncated capture
  "Maynard,_Massachusetts|homeOf",        // "many shops" — not a place
  "Hull,_Massachusetts|homeOf",           // truncated capture
  "Chatham,_Massachusetts|homeOf",        // truncated capture
  "Hopedale,_Massachusetts|homeOf",       // "highly ranked schools" — not a place
  "Deerfield,_Massachusetts|homeOf",      // truncated capture
  "Petersham,_Massachusetts|homeOf",      // conservation land — not quiz-worthy
  // birthplace: truncated capture
  "Stoneham,_Massachusetts|birthplace",   // ends mid-phrase "and is th"
]);
// Clues to keep but with a corrected value (re-rendered from the template).
const REVIEW_FIX = new Map([
  ["Boston|nickname", "Bean Town, Title Town"],                // Wikipedia cell ends ", others"
  ["Ashland,_Massachusetts|nickname", "Clock Town"],           // concatenated cell
  ["Springfield,_Massachusetts|demonym", "Springfieldian"],    // run-together w/ footnote marker
  ["Somerville,_Massachusetts|demonym", "Somervillian"],       // stray ", Villen" tail
]);

const MIN_CLUES = 6;
// Gate lowered from 2 to 1 after full-corpus run: a handful of towns
// (Concord, Hopkinton, Provincetown, …) settle and incorporate in the same
// year (settled clue deduped) or lack a plain Elevation row, leaving one
// article-derived clue. They still clear MIN_CLUES via the five guaranteed
// list facts; excluding them would drop expected names from the pool.
// Towns with no *distinguishing* clue are flagged `weak` instead, so the
// round sampler can cap how many weak towns appear per game.
const MIN_ARTICLE_CLUES = 1;
// Clues that actually distinguish a town from its county/tier neighbors.
const SPECIFIC_TYPES = new Set(["countySeat", "demonym", "namedFor", "nickname", "motto", "homeOf", "birthplace"]);
const MAX_CLUE_LEN = 120; // skip over-long values (messy infobox cells)

// Strip alphabetic footnote markers too ("Springfieldian[a]Springfielder").
const clean = (s) => s.replace(/\s+/g, " ").replace(/\[[a-z]\]/g, "").replace(/[.;:]+$/, "").trim();
const firstYear = (s) => { const m = s && s.match(/\b(1[6-9]\d{2}|20\d{2})\b/); return m ? +m[1] : null; };

// Infobox keys can carry a group prefix ("Population (2020) • Demonym",
// "Area • Elevation"); match against the leaf label.
const leafKey = (row) => row.key.split("•").pop().trim();
function infoboxValue(infobox, re) {
  if (!infobox) return null;
  for (const row of infobox) if (re.test(leafKey(row))) return clean(row.value);
  return null;
}

function buildClues(muni, rec) {
  const clues = [];
  const add = (type, text, value) => {
    text = clean(text);
    if (!text || text.length > MAX_CLUE_LEN) return;
    clues.push({ type, text, value: String(value).toLowerCase(), review: REVIEW_TYPES.has(type) });
  };

  // --- guaranteed facts from the municipality list page ---
  if (muni.type.startsWith("City")) {
    add("official", "This place is officially a city — one of just 59 in Massachusetts.", "city");
  } else {
    add("official", "This place is officially a town — one of 292 in Massachusetts.", "town");
  }
  add("county", `Sits in ${muni.county} County, in ${REGION[muni.county] || muni.county}.`, muni.county);
  const govText = GOV_TEXT[muni.gov];
  if (govText) add("gov", govText, muni.gov.toLowerCase());

  // --- article-derived facts ---
  const ib = rec.infobox;
  // Settled year (infobox) vs. established year (list): two distinct facts
  // when they differ; skip "settled" when redundant.
  const settledYear = firstYear(infoboxValue(ib, /^settled/i));
  const estYear = Number(muni.established);
  if (settledYear && settledYear !== estYear) add("settled", `First settled in ${settledYear}.`, settledYear);
  // The list's "Year established" is usually the town-incorporation year;
  // phrase it precisely when the infobox agrees.
  const incYear = firstYear(infoboxValue(ib, /^incorporated/i));
  if (incYear === estYear) add("established", `Incorporated in ${estYear}.`, estYear);
  else add("established", `Established in ${estYear}.`, estYear);
  const tier = popTier(muni.pop2020);
  add("population", TIERS[tier][1], "tier" + tier);
  const elevRaw = infoboxValue(ib, /^elevation/i);
  const elevM = elevRaw && elevRaw.match(/([\d,]+)\s*(?:ft|feet)\b/i);
  if (elevM) add("elevation", `Sits about ${elevM[1]} feet above sea level.`, elevM[1].replace(/,/g, ""));
  if (muni.countySeat) add("countySeat", `Serves as the county seat of ${muni.county} County.`, muni.county.toLowerCase());
  const dem = infoboxValue(ib, /^demonym/i);
  if (dem && dem.length <= 40) add("demonym", `People from here are called ${dem}.`, dem);
  const namedFor = infoboxValue(ib, /^named (for|after)/i);
  if (namedFor && namedFor.length <= MAX_CLUE_LEN - 25) add("namedFor", `Takes its name from ${namedFor}.`, namedFor);
  // Nickname cells often wrap values in double quotes ("City of Presidents")
  // or stack several ("City of Sin" and "City of Firsts"); drop the quotes
  // and let the human review pass handle stacked/concatenated cells.
  const nick = infoboxValue(ib, /nickname/i);
  const nickClean = nick
    ? nick.replace(/"/g, "").replace(/\s*,\s*/g, ", ").replace(/\s+/g, " ").trim()
    : null;
  if (nickClean && nickClean.length <= 40) add("nickname", `Locals know it as “${nickClean}”.`, nickClean);
  // Motto rows often carry a language tag plus a translated quote tail
  // (Lenox: 'En La Rose, Je Fleurie (French)"In the Rose, I Flowered"…';
  // Weymouth: 'Latin: Laborare Est Vincere("To Work Is to Conquer")').
  // Keep just the motto itself: cut at the first quote, drop "(Language)"
  // tags, a leading "Latin:" prefix, and any dangling unclosed "(..." tail.
  const mottoRaw = infoboxValue(ib, /motto/i);
  const motto = mottoRaw
    ? mottoRaw
        .split('"')[0]
        .replace(/^(?:Latin|Language)\s*:\s*/i, "")
        .replace(/\s*\([A-Za-z ]+\)\s*/g, " ")
        .replace(/\s*\([A-Za-z]+\s*:[^)]*\)\s*/g, " ") // closed "(Latin: translation)" gloss (Salem)
        .replace(/\s*\([^)]*$/, "")
        .replace(/\s+/g, " ")
        .trim()
    : null;
  if (motto && motto.length <= MAX_CLUE_LEN - 15) add("motto", `Its motto is “${motto}”.`, motto);

  // --- lead-paragraph patterns (flagged for review) ---
  const lead = (rec.lead || []).join(" ");
  // Guard: reject truncation artifacts like "two U" (strict regex stops at "U.S.").
  const okCapture = (s) => s.length >= 8 && !/\s[U-Z]\.?$/.test(s);
  // Try a strict capture (no internal punctuation); if it looks truncated,
  // retry allowing periods, then cut at a real sentence boundary while
  // keeping abbreviation periods ("U.S.") intact.
  function grabLead(reStrict, reLoose) {
    let m = lead.match(reStrict);
    let cap = m ? clean(m[1]) : null;
    if (!cap || !okCapture(cap)) {
      m = lead.match(reLoose);
      cap = m ? clean(m[1]) : null;
      if (cap) {
        const cut = cap.search(/\.\s+[A-Z]/);
        if (cut !== -1) cap = cap.slice(0, cut);
        cap = clean(cap);
      }
    }
    return cap && okCapture(cap) ? cap : null;
  }
  const home = grabLead(/\bis home to ([^.!,;]{3,60})/, /\bis home to ([^!,;]{3,60})/);
  if (home) add("homeOf", `Is home to ${home}.`, home);
  const birth = grabLead(/\bis (?:the |also )?birthplace of ([^.!,;]{3,60})/, /\bis (?:the |also )?birthplace of ([^!,;]{3,60})/);
  if (birth) add("birthplace", `Is the birthplace of ${birth}.`, birth);

  clues.sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type));
  return clues;
}

// Human review pass (Dec 2026): drop the REVIEW_DROP clues outright and
// re-render REVIEW_FIX clues from the corrected value using the same
// templates as buildClues (clean() strips the trailing period, so the
// re-rendered text matches what add() would have produced).
function applyReview(clues, page) {
  const out = [];
  for (const c of clues) {
    const key = `${page}|${c.type}`;
    if (REVIEW_DROP.has(key)) continue;
    const fix = REVIEW_FIX.get(key);
    if (fix) {
      c.value = fix.toLowerCase();
      if (c.type === "demonym") c.text = clean(`People from here are called ${fix}.`);
      else if (c.type === "nickname") c.text = clean(`Locals know it as “${fix}”.`);
      else if (c.type === "motto") c.text = clean(`Its motto is “${fix}”.`);
    }
    out.push(c);
  }
  return out;
}

// ------------------------------------------------------------------ run
const included = [];
const excluded = [];
const typeCounts = {};
const reviewCounts = {};

for (const muni of MUNIS) {
  const rec = raw.find((r) => r.page === muni.page);
  if (!rec) { excluded.push({ name: muni.name, why: "no article fetched" }); continue; }
  const clues = applyReview(buildClues(muni, rec), muni.page);
  const articleClues = clues.filter((c) => ARTICLE_TYPES.has(c.type));
  if (clues.length < MIN_CLUES) { excluded.push({ name: muni.name, why: `only ${clues.length} clues` }); continue; }
  if (articleClues.length < MIN_ARTICLE_CLUES) { excluded.push({ name: muni.name, why: `only ${articleClues.length} article-derived clues` }); continue; }
  included.push({
    page: muni.page,
    name: muni.name,
    county: muni.county,
    region: REGION[muni.county],
    type: muni.type,
    pop2020: muni.pop2020,
    popTier: popTier(muni.pop2020),
    gov: muni.gov,
    countySeat: !!muni.countySeat,
    weak: !clues.some((c) => SPECIFIC_TYPES.has(c.type)),
    clues,
  });
  for (const c of clues) {
    typeCounts[c.type] = (typeCounts[c.type] || 0) + 1;
    if (c.review) reviewCounts[c.type] = (reviewCounts[c.type] || 0) + 1;
  }
}

// Ambiguity hotspots: values shared by many towns (per clue type).
const shared = {};
for (const t of included) {
  for (const c of t.clues) {
    const k = c.type + "\u0000" + c.value;
    (shared[k] ||= []).push(t.name);
  }
}
const hotspots = Object.entries(shared)
  .filter(([, towns]) => towns.length >= 5)
  .sort((a, b) => b[1].length - a[1].length)
  .slice(0, 25)
  .map(([k, towns]) => `${k.replace("\u0000", " = ")}  (${towns.length} towns)`);

// Twin towns: identical on every clue value. The engine's fairness rule
// (decoys must differ on every revealed clue) leaves no valid decoy for
// these, so they should be paired carefully or excluded from each other.
const sigMap = {};
for (const t of included) {
  const sig = t.clues.map((c) => c.type + "=" + c.value).sort().join("|");
  (sigMap[sig] ||= []).push(t.name);
}
const twins = Object.values(sigMap).filter((g) => g.length > 1);

// ---------------------------------------------------------------- output
const dataJs = "// Generated by curate-towns.mjs — facts from Wikipedia (CC BY-SA 4.0).\n" +
  "// Each clue: {type, text, value, review}. Reveal in array order (generic -> specific).\n" +
  "window.TOWN_QUIZ_DATA = " + JSON.stringify(included, null, 1) + ";\n";
writeFileSync(new URL("./data.js", import.meta.url), dataJs);

const report = [];
report.push(`Towns included: ${included.length} / ${MUNIS.length}`);
report.push(`Excluded: ${excluded.length}`);
for (const e of excluded) report.push(`  - ${e.name}: ${e.why}`);
report.push("\nClue availability (towns with >=1 clue of type):");
for (const t of TYPE_ORDER) {
  const n = typeCounts[t] || 0;
  const rv = reviewCounts[t] ? ` (${reviewCounts[t]} flagged for review)` : "";
  report.push(`  ${t.padEnd(12)} ${n}${rv}`);
}
report.push("\nClue-count distribution:");
const dist = {};
for (const t of included) dist[t.clues.length] = (dist[t.clues.length] || 0) + 1;
for (const [n, c] of Object.entries(dist).sort((a, b) => a[0] - b[0])) report.push(`  ${n} clues: ${c} towns`);
report.push("\nAmbiguity hotspots (values shared by >=5 towns):");
report.push(...hotspots.map((h) => "  " + h));
report.push(`\nTwin towns (identical on all clue values — no fair decoy between them): ${twins.length} groups`);
for (const g of twins) report.push("  " + g.join(" / "));
const weakTowns = included.filter((t) => t.weak);
report.push(`\nWeak towns (no distinguishing clue — settle on years/elevation): ${weakTowns.length}`);
report.push("  " + weakTowns.map((t) => t.name).join(", "));
report.push("\nSample towns:");
const samples = ["Boston", "Worcester", "Lenox", "Nantucket", "Northampton", "Everett"].map((n) => included.find((t) => t.name === n)).filter(Boolean);
for (const t of samples) {
  report.push(`\n--- ${t.name} (${t.county} County, pop ${t.pop2020}) ---`);
  for (const c of t.clues) report.push(`  [${c.type}${c.review ? ",REVIEW" : ""}] ${c.text}`);
}
writeFileSync(new URL("./curate-report.txt", import.meta.url), report.join("\n") + "\n");
console.log(report.join("\n"));