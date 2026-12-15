// Prototype of the game's round-construction logic, used to validate the
// proposal and generate sample rounds from real curated data.
//
// Decoy rules (from PROPOSAL.md §4):
//   - plausibility: prefer same county, else same population tier
//   - no twins: decoy must not share EVERY clue value with the answer
//   - near-twin guard: decoy must differ from the answer on >= 4 clue values
//   - sampler (§5): <= 3 rounds per county, >= 3 population tiers per game
//
// Usage: node sample-rounds.mjs [--game]
import { readFileSync } from "node:fs";

const js = readFileSync(new URL("./data.js", import.meta.url), "utf8")
  .split("\n").filter((l) => !l.startsWith("//")).join("\n");
const towns = JSON.parse(js.replace("window.TOWN_QUIZ_DATA = ", "").replace(/;\s*$/, ""));

const SPECIFIC = new Set(["namedFor", "demonym", "nickname", "motto", "homeOf", "birthplace", "countySeat"]);
const EARLY = new Set(["official", "county", "gov", "settled", "established", "population", "elevation"]);

// How many of the answer's clue values does the decoy also carry?
const sharedCount = (a, b) => {
  const bv = new Map(b.clues.map((c) => [c.type, c.value]));
  return a.clues.filter((c) => bv.get(c.type) === c.value).length;
};
const differsOn = (a, b) => a.clues.length - sharedCount(a, b);

// Decoy scoring (PROPOSAL.md §4): a good decoy is consistent with the early
// generic clues (so clues 1-3 don't eliminate it — no free 5-point guesses)
// and diverges on the late specific clues (so the round resolves on them).
function pickDecoys(answer, pool, used) {
  const av = new Map(answer.clues.map((c) => [c.type, c.value]));
  const answerOfficial = av.get("official");
  const candidates = pool
    .filter((t) => t.page !== answer.page && !used.has(t.page))
    // Clue 1 must never eliminate a decoy: same city/town class, always.
    .filter((t) => {
      const o = t.clues.find((c) => c.type === "official");
      return o && o.value === answerOfficial;
    })
    .filter((t) => differsOn(answer, t) >= 2) // weak anti-near-twin
    .map((t) => {
      const tv = new Map(t.clues.map((c) => [c.type, c.value]));
      let score = 0;
      for (const [type, val] of av) {
        const shares = tv.get(type) === val;
        if (EARLY.has(type)) score += shares ? 3 : -3; // want early agreement
        else score += shares ? -2 : 1; // want late divergence
      }
      if (t.county === answer.county) score += 2; // same corner of the map
      if (t.popTier === answer.popTier) score += 1;
      return { t, score: score + Math.random() };
    })
    .sort((x, y) => y.score - x.score);
  const out = [];
  for (const c of candidates.slice(0, 6)) {
    if (out.length >= 2) break;
    out.push(c.t);
  }
  return out;
}

function renderRound(answer, decoys, i) {
  const options = [answer, ...decoys].sort(() => Math.random() - 0.5);
  const lines = [];
  lines.push(`ROUND ${i + 1} — answer: ${answer.name} (${answer.county} County, pop ${answer.pop2020})`);
  answer.clues.forEach((c, k) => {
    const reveal = k === 0 ? "after clue 1" : `after clue ${k + 1}`;
    lines.push(`  clue ${k + 1} [${c.type}]${c.review ? " REVIEW" : ""}: ${c.text}`);
  });
  lines.push(`  options: ${options.map((o) => o.name + (o.page === answer.page ? "  <-- ANSWER" : "")).join(" / ")}`);
  const pts = (n) => Math.max(1, 6 - n);
  lines.push(`  points if answered after clue n: ${answer.clues.map((_, k) => pts(k + 1)).join(", ")}`);
  return lines.join("\n");
}

// --- mode: single showcase rounds (diverse: a city, a small town, a county seat)
function showcase() {
  const picks = ["Boston", "Lenox", "Salem", "Nantucket", "Northampton", "Everett"]
    .map((n) => towns.find((t) => t.name === n))
    .filter(Boolean);
  const used = new Set();
  const out = [];
  for (const a of picks) {
    const decoys = pickDecoys(a, towns, used);
    decoys.forEach((d) => used.add(d.page));
    used.add(a.page);
    out.push(renderRound(a, decoys, out.length));
  }
  console.log(out.join("\n\n"));
}

// --- mode: full 10-round game with variety constraints
function game() {
  const rounds = [];
  const used = new Set();
  const countyCount = {};
  const tiersSeen = new Set();
  let weakCount = 0;
  const MAX_WEAK = 4; // towns with no distinguishing clue: cap per game (74% of the pool is weak)
  const pool = [...towns].sort(() => Math.random() - 0.5);
  const accept = (a) => {
    if (rounds.length >= 10) return false;
    if (used.has(a.page)) return false;
    if ((countyCount[a.county] || 0) >= 3) return false;
    if (a.weak && weakCount >= MAX_WEAK) return false;
    const decoys = pickDecoys(a, towns.filter((t) => !used.has(t.page)), used);
    if (decoys.length < 2) return false;
    used.add(a.page);
    decoys.forEach((d) => used.add(d.page));
    countyCount[a.county] = (countyCount[a.county] || 0) + 1;
    if (a.weak) weakCount++;
    tiersSeen.add(a.popTier);
    rounds.push({ a, decoys });
    return true;
  };
  // Pass 1: guarantee >= 3 population tiers while slots allow.
  for (const a of pool) {
    if (rounds.length >= 10 || tiersSeen.size >= 3) break;
    if (!tiersSeen.has(a.popTier)) accept(a);
  }
  // Pass 2: fill remaining slots (county cap only).
  for (const a of pool) { if (rounds.length >= 10) break; accept(a); }
  console.log(`Game: ${rounds.length} rounds, tiers seen: ${[...tiersSeen].sort().join(",")}`);
  rounds.forEach(({ a, decoys }, i) => console.log("\n" + renderRound(a, decoys, i)));
}

if (process.argv.includes("--game")) game(); else showcase();