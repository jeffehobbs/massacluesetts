// Build map-data.js — the reveal-map dataset (PROPOSAL.md rev 5).
//
// Sources:
//   - Town centroids: the "Coordinates" row of each article's infobox in
//     the fetched corpus (raw-towns.json) — CC BY-SA 4.0, zero network,
//     deterministic. (The Wikipedia coordinates API was tried first but is
//     flaky under batch load; the Census place gazetteer URLs 404.)
//   - State outline: us-atlas states-10m.json TopoJSON (Census 1:10m
//     boundaries, public domain), Douglas-Peucker simplified and projected
//     with a plain equirectangular scaling (x *= cos(42.3°)) — plenty
//     accurate for a 360px decorative map.
//
// Everything is projected into one viewBox space at build time, so the
// game only places circles — no projection math at runtime.
//
// Usage: node build-map-data.mjs
import { readFileSync, writeFileSync } from "node:fs";

const UA = { "User-Agent": "MassacluesettsBuild/1.0 (local build script)" };
const munis = JSON.parse(readFileSync(new URL("./municipalities.json", import.meta.url), "utf8"));

// --- 1. centroids -------------------------------------------------------
// Infobox row format: '42°21′37″N 71°3′28″W / 42.36028°N 71.05778°W /
// 42.36028; -71.05778' — prefer the decimal-degree segment.
const coords = {}; // page -> [lat, lon]
const titles = munis.map((m) => m.page);
const raw = JSON.parse(readFileSync(new URL("./raw-towns.json", import.meta.url), "utf8"));
const byPage = new Map(raw.map((r) => [r.page, r]));
for (const m of munis) {
  const rec = byPage.get(m.page);
  const row = (rec?.infobox || []).find((x) => /coordinat/i.test(x.key));
  const v = row && row.value;
  if (!v) continue;
  const dec = v.match(/(\d+\.\d+)°\s*N\s+(\d+\.\d+)°\s*W/);
  const semi = v.match(/;\s*(-?\d+\.\d+)[,\s]+(-?\d+\.\d+)/);
  if (dec) coords[m.page] = [Number(dec[1]), -Number(dec[2])];
  else if (semi) coords[m.page] = [Number(semi[1]), Number(semi[2])];
}
const missing = titles.filter((t) => !coords[t]);
if (missing.length) console.error(`MISSING coords for ${missing.length}: ${missing.slice(0, 10).join(", ")}${missing.length > 10 ? " …" : ""}`);

// --- 2. state outline (us-atlas TopoJSON, Census 1:10m — includes islands) ---
const TOPO_URL = "https://cdn.jsdelivr.net/npm/us-atlas@3/states-10m.json";
const topo = await (await fetch(TOPO_URL, { headers: UA })).json();
const ma = topo.objects.states.geometries.find(
  (g) => g.properties?.name === "Massachusetts" || g.id === "25"
);
if (!ma) { console.error("Massachusetts not found in TopoJSON"); process.exit(1); }
console.log("outline source:", TOPO_URL);

// Decode TopoJSON arcs (delta-encoded, quantized) into [lon, lat] rings.
const tr = topo.transform;
const decArc = (i) => {
  let a = topo.arcs[Math.abs(i)];
  if (tr) {
    let x = 0, y = 0;
    a = a.map(([dx, dy]) => {
      x += dx; y += dy;
      return [x * tr.scale[0] + tr.translate[0], y * tr.scale[1] + tr.translate[1]];
    });
  }
  return i < 0 ? a.slice().reverse() : a;
};
// Collect every ring (mainland + islands) as an array of [lon, lat] points.
const polys = ma.type === "MultiPolygon" ? ma.arcs : [ma.arcs];
const allRings = [];
for (const poly of polys) for (const ring of poly) {
  let pts = [];
  for (const ai of ring) {
    const arc = decArc(ai);
    if (pts.length) pts.pop(); // consecutive arcs share a junction point
    pts = pts.concat(arc);
  }
  allRings.push(pts);
}

// Douglas-Peucker simplify (epsilon in degrees ≈ 200 m).
const perp = (p, a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const L = dx * dx + dy * dy;
  if (L === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
};
function simplify(points, eps) {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    let maxD = -1, idx = -1;
    for (let i = s + 1; i < e; i++) {
      const d = perp(points[i], points[s], points[e]);
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > eps) { keep[idx] = 1; stack.push([s, idx], [idx, e]); }
  }
  return points.filter((_, i) => keep[i]);
}

// --- 3. project everything into one viewBox space -----------------------
const K = Math.cos((42.3 * Math.PI) / 180);
const px = ([lon, lat]) => [lon * K, -lat];
const simpRings = allRings.map((r) => simplify(r, 0.002));
// bbox over outline + every centroid we have
let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
const feed = (x, y) => { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; };
for (const r of simpRings) for (const p of r) { const q = px(p); feed(q[0], q[1]); }
for (const t of titles) if (coords[t]) { const q = px([coords[t][1], coords[t][0]]); feed(q[0], q[1]); }
const PAD = 40, W = 1000;
const scale = (W - 2 * PAD) / (maxX - minX);
const H = Math.round((maxY - minY) * scale + 2 * PAD);
const proj = ([lon, lat]) => [PAD + (lon * K - minX) * scale, PAD + (-lat - minY) * scale];
const r1 = (n) => Math.round(n * 10) / 10;

let outline = "";
for (const r of simpRings) {
  const pts = r.map((p) => proj(p));
  outline += `M${r1(pts[0][0])} ${r1(pts[0][1])}` + pts.slice(1).map((p) => `L${r1(p[0])} ${r1(p[1])}`).join("") + "Z";
}
const outCoords = {};
for (const t of titles) {
  const c = coords[t];
  if (!c) continue;
  const [x, y] = proj([c[1], c[0]]);
  outCoords[t] = [r1(x), r1(y)];
}
const ringPts = simpRings.reduce((n, r) => n + r.length, 0);
console.log(`outline: ${allRings.length} rings → ${ringPts} pts, path ${outline.length} chars, viewBox ${W}x${H}`);
console.log(`coords projected: ${Object.keys(outCoords).length}/${titles.length}`);

writeFileSync(
  new URL("./map-data.js", import.meta.url),
  "// Generated by build-map-data.mjs. Outline: simplified from US Census-derived\n" +
  "// state boundaries (public domain). Centroids: article infobox Coordinates\n" +
  "// rows (Wikipedia, CC BY-SA 4.0).\n" +
  "window.MAP_DATA = " + JSON.stringify({ w: W, h: H, outline, coords: outCoords }) + ";\n"
);
console.log("wrote map-data.js");
