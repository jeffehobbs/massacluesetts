// Build-time fetcher: pulls all 351 Massachusetts municipality articles from
// Wikipedia (REST v1 page HTML) and extracts quiz-relevant structure:
//   - headings (h2-h4)
//   - infobox key/value pairs, with group context ("Population (2020) • Total")
//   - infobox full-data rows ("Motto(s): ...", "Coordinates: ...")
//   - per-section text (History, Demographics, Notable people, ...)
//   - lead paragraphs (before first h2)
// Saves incrementally to raw-towns.json so a crash doesn't lose progress.
// Usage: node fetch-towns.mjs [limit]
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const LIMIT = process.argv[2] ? Number(process.argv[2]) : Infinity;
const OUT = new URL("./raw-towns.json", import.meta.url);
const UA = "MassTownQuizBuild/1.0 (local research script)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const municipalities = JSON.parse(readFileSync(new URL("./municipalities.json", import.meta.url), "utf8"));

const strip = (s) => s
  // Parsoid embeds original wikitext in data-mw attributes; those JSON blobs
  // can contain raw ">" which would break naive tag stripping. Drop them first.
  .replace(/\sdata-mw=('|\")[\s\S]*?\1/g, "")
  .replace(/<(style|script)[^>]*>[\s\S]*?<\/\1>/gi, "")
  .replace(/<[^>]*>/g, "")
  .replace(/&#160;|&nbsp;/g, " ")
  .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(d))
  .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"').replace(/&#39;|&rsquo;/g, "'")
  .replace(/\[[\d]+\]|\[[a-z]\]/g, "") // footnote markers like [14] or [a]
  .replace(/\s+/g, " ").trim();

// Extract a balanced <table>...</table> starting at the match index.
function balancedTable(html, startIdx) {
  let depth = 0;
  const tagRe = /<table\b|<\/table>/g;
  tagRe.lastIndex = startIdx;
  let t;
  while ((t = tagRe.exec(html)) !== null) {
    if (t[0] === "</table>") { depth--; if (depth === 0) return html.slice(startIdx, t.index + t[0].length); }
    else depth++;
  }
  return null;
}

// Returns [{ key, value }] preserving infobox group headers as key prefixes.
function extractInfobox(html) {
  const m = html.match(/<table[^>]*class="[^"]*\binfobox\b[^"]*"/);
  if (!m) return null;
  const table = balancedTable(html, m.index);
  if (!table) return null;
  const rows = [];
  let currentSection = null; // last header or plain label, for "•"-sub rows
  const rowRe = /<tr[^>]*>([\s\S]*?)<\/tr>/g;
  let r;
  while ((r = rowRe.exec(table)) !== null) {
    const cells = r[1].match(/<t[hd][^>]*>[\s\S]*?<\/t[hd]>/g) || [];
    if (!cells.length) continue;
    const first = cells[0];
    const isTh = /^<th/.test(first);
    const colspan = /colspan="2"/.test(first) || /colspan='2'/.test(first);

    if (colspan) {
      // Full-width row: section header, title, or "Key: value" full-data row.
      // NOTE: infobox-full-data rows can start with <td> as well as <th>
      // (e.g. Lenox's "Motto(s): ..." row) — match on class, not tag.
      const text = strip(first);
      if (isTh && /infobox-header/.test(first)) {
        currentSection = text || null; // group header (Government, Area, Population...)
      } else if (/infobox-full-data/.test(first)) {
        const ci = text.indexOf(":");
        if (ci > 0 && ci < 40) rows.push({ key: text.slice(0, ci).trim(), value: text.slice(ci + 1).trim() });
      }
      // infobox-above / infobox-subheader / map rows: skip.
      continue;
    }

    const th = (r[1].match(/<th[^>]*>([\s\S]*?)<\/th>/) || [])[1];
    const tds = r[1].match(/<td[^>]*>([\s\S]*?)<\/td>/g) || [];
    if (!th || !tds.length) continue;
    const rawKey = strip(th);
    const isBullet = rawKey.startsWith("•");
    let key = rawKey.replace(/^•\s*/, "");
    // Strip each cell with the full pipeline (data-mw + style aware) — do NOT
    // pre-strip tags naively: CSS with ">" selectors would break it.
    const value = tds.map((td) => strip(td)).filter(Boolean).join(" ");
    if (!key || !value) continue;
    if (isBullet && currentSection) key = `${currentSection} • ${key}`;
    rows.push({ key, value });
    if (!isBullet) currentSection = key; // plain labels also become context for following "•" rows
  }
  return rows;
}

// Split article into sections at h2 boundaries; keep text of each.
const SKIP_SECTIONS = /^(see also|references|external links|notes|citations|sources|bibliography|further reading|works cited)$/i;
function extractSections(html) {
  const h2Re = /<h2[^>]*>([\s\S]*?)<\/h2>/g;
  const marks = [];
  let m;
  while ((m = h2Re.exec(html)) !== null) marks.push({ idx: m.index, end: m.index + m[0].length, text: strip(m[1]) });
  const mainEnd = html.indexOf("</main>");
  const out = {};
  for (let i = 0; i < marks.length; i++) {
    const name = marks[i].text;
    if (SKIP_SECTIONS.test(name)) continue;
    const next = i + 1 < marks.length ? marks[i + 1].idx : mainEnd !== -1 ? mainEnd : html.length;
    const body = html.slice(marks[i].end, next);
    out[name] = strip(body).slice(0, 2000);
  }
  return out;
}

function extractHeadings(html) {
  const heads = [];
  const re = /<h([234])[^>]*>([\s\S]*?)<\/h\1>/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const text = strip(m[2]);
    if (text) heads.push({ level: +m[1], text });
  }
  return heads;
}

function extractLead(html) {
  // Paragraphs between end of infobox (or start) and first h2.
  const ibM = html.match(/<table[^>]*class="[^"]*\binfobox\b[^"]*"/);
  let start = 0;
  if (ibM) {
    const table = balancedTable(html, ibM.index);
    if (table) start = ibM.index + table.length;
  }
  const h2 = html.indexOf("<h2", start);
  const region = html.slice(start, h2 === -1 ? html.length : h2);
  const paras = [];
  const pRe = /<p[^>]*>([\s\S]*?)<\/p>/g;
  let m;
  while ((m = pRe.exec(region)) !== null) {
    const text = strip(m[1]);
    if (text.length > 30) paras.push(text);
    if (paras.length >= 3) break;
  }
  return paras;
}

async function fetchPage(page, attempt = 0) {
  const url = "https://en.wikipedia.org/api/rest_v1/page/html/" + encodeURIComponent(page.replace(/ /g, "_"));
  const res = await fetch(url, { headers: { "User-Agent": UA, "Api-User-Agent": UA } });
  if (res.status === 429) {
    if (attempt >= 10) throw new Error("429 after retries");
    const wait = Math.min(8000 * (attempt + 1), 45000) + Math.floor(Math.random() * 2000);
    console.log(`  429 on ${page}, waiting ${Math.round(wait / 1000)}s...`);
    await sleep(wait);
    return fetchPage(page, attempt + 1);
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();
  const titleM = html.match(/<title>([^<]*)<\/title>/);
  const rec = {
    page,
    title: titleM ? strip(titleM[1]) : page,
    headings: extractHeadings(html),
    infobox: extractInfobox(html),
    lead: extractLead(html),
    sections: extractSections(html),
  };
  // Sanity: flag any residual wikitext leakage.
  const blob = JSON.stringify(rec);
  if (blob.includes("{{")) console.log(`  WARN residual template text in ${page}`);
  return rec;
}

// Resume support: keep previously fetched entries.
let done = [];
if (existsSync(OUT)) {
  try { done = JSON.parse(readFileSync(OUT, "utf8")); } catch { done = []; }
}
const donePages = new Set(done.map((d) => d.page));

let count = 0;
let consecutiveErrors = 0;
for (const muni of municipalities) {
  if (donePages.has(muni.page)) continue;
  if (count >= LIMIT) break;
  if (consecutiveErrors >= 10) { console.log("ABORT: 10 consecutive failures — throttled or offline"); break; }
  try {
    const r = await fetchPage(muni.page);
    done.push(r);
    consecutiveErrors = 0;
    const h2s = r.headings.filter((h) => h.level === 2).map((h) => h.text).join(" | ");
    console.log(`OK\t${muni.name}\tsections=[${h2s}]\tinfobox=${r.infobox ? r.infobox.length : 0}`);
  } catch (e) {
    consecutiveErrors++;
    console.log(`ERR\t${muni.page}\t${e.message}`);
  }
  writeFileSync(OUT, JSON.stringify(done, null, 1));
  count++;
  await sleep(2500 + Math.floor(Math.random() * 1500));
}
console.log(`\nDone: ${done.length} total pages in raw-towns.json`);