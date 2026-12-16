# Mass Town Mystery — proposal

*A Wikipedia guessing game: three Massachusetts towns, one at a time, and a
stream of clues about the real one.*

Working title **mass-town** (mirroring `personal-life`). Alternatives:
"Name That Town", "Which Town?".

Status of this document: design proposal grounded in an actual crawl of all
351 Massachusetts municipality articles on Wikipedia (Dec 2026). Numbers in
§3 are measured, not guessed.

**Revision 2 (Dec 2026, post-build playtest):** removed the `official`
(city vs. town) and `gov` (form of government) clue types — both read as
arbitrary trivia. Consequences: every town lost exactly those two clues
(distribution now 4–10 per town, mode 5); the curation floor dropped
6 → 4 so all 351 towns stay in the pool; the decoy matcher still pairs
same city/town class, now invisibly via the town record's `type` field
instead of clue 1. §3.1 rows 1 and 3 are struck through; §7's showcase
rounds predate the change.

**Revision 3 (Dec 2026, the "dry clues" pass):** added five clue types
mined from article prose and one computed from the corpus: `etymology`
(5 towns, hand-curated — Lowell's Massachusett name means "at the
falls", Chelsea's first name Winnisimmet meant "swamp hill"); `firsts`
(17 towns, one per town, site-of preferred — Lexington "Is the site of
the first shots of the American Revolutionary War", Springfield "Is the
site of the Springfield Armory"); `college` (9 towns — "Home to Harvard
University." for Cambridge, Clark University for Worcester);
`popCulture` (13 towns, hand-curated — the Fig Newton cookie is named
after Newton; Newburyport inspired Lovecraft's Innsmouth; Nahant appears
in Fallout 4); and a computed `superlative` (Peru: "Sits at the highest
elevation of any municipality in Massachusetts"). `birthplace` expanded
2 → 7 towns via "known as the birthplace of X" and reverse "X was born
in {town}" patterns plus three hand-verified extras (Leonard Bernstein &
Robert Goulet in Lawrence, John F. Kennedy in Brookline, Clara Barton in
Oxford). A "famous resident" clue was investigated and rejected:
Notable-people sections are unusable as a structured source (citation
banners inline, stub heads), and "currently lives in" facts don't exist
cleanly in the prose. Effects: distribution now 4–11 per town (mode 5);
towns with at least one distinguishing clue rose 134 → 149 (weak 217 →
202). §3.1 rows 15–19 are the additions.

**Revision 4 (Dec 2026, playtest feedback):** the `settled` and
`established` clues are merged into one — "settled and incorporated should
be part of the same clue." Towns with distinct years now show "First
settled in 1726; established in 1761."; settle = incorporate towns keep the
single-year "Incorporated in 1635." The `settled` type is deleted; the
merged clue carries a composite value (both years) for twin-matching.
Effects: 329 towns lost one clue — distribution 3–10 per town (mode 4);
the two floor towns with distinct years and no plain Elevation row (Great
Barrington, Provincetown) sit at 3 clues and still clear the gate
(MIN_CLUES 4 → 3). Weak count unchanged (202). The start-screen Scoring copy
was refreshed to match: with most towns at three to five clues, the 5→1 ladder
usually bottoms out at two or three points rather than one.

**Revision 5 (Dec 2026, playtest feedback):** after a round is revealed, a
small map of Massachusetts shows where the town actually is — the state
outline plus a dot at the town's coordinates, with grey dots marking the two
decoys. Build-time dataset (`map-data.js`, ~16KB): centroids parsed from each
article's infobox Coordinates row (Wikipedia, CC BY-SA 4.0 — all 351 towns
have one); outline from Census-derived 1:10m state boundaries (public domain,
Douglas-Peucker simplified, islands included). Both files are committed and
service-worker precached, so the map works fully offline.

**Revision 6 (Dec 2026, playtest feedback):** three curator changes;
game.js untouched. (1) Population clues are approximations, not tier
bands: "Around 53,000 people call this place home" — the clue value is the
rounded population (2 significant figures; nearest 10 below 1,000), so the
clue only agrees between towns whose approximations match. The tier field
still drives decoy scoring and the per-game tier-spread guarantee.
(2) A name filter drops any clue whose text contains the town's own name —
89 dropped (namedFor origins, demonyms, landmarks, nicknames, county clues
for name-equals-county towns). All 351 towns still pass the gate; twins 0;
weak 228; distribution 3–9 (mode 4). (3) Boston's type normalizes from
"City (capital)" to "City" — it was the only town of its class, and the
decoy picker's same-class filter silently excluded it from every game.

**Revision 7 (Dec 2026, playtest feedback):** two changes, both aimed at
the "first four clues are dull" problem. (1) New `politics` clue in slot 2:
every town's 2024 presidential vote share — "In the 2024 presidential
election, this city voted roughly 77% Democratic and 20% Republican." —
from MIT Election Lab precinct returns aggregated to municipality level
(351/351 coverage, open data, attribution in the footer). Universal but
inherently interesting, and sharp: the clue value is the exact rounded
D/R split. (2) Front-loading: each town's most evocative specific clue
(pop culture, firsts, nickname, …) moves up to slot 3 when it isn't
already there — 113 of 351 towns. The reveal ladder is now county →
politics → best flavor → years → population → elevation → the rest.

**Revision 8 (Dec 2026, playtest feedback):** three new clue types.
(1) `age` — "The median resident is about 32 years old." — extracted from
each article's Demographics prose (307/351 towns). (2) `income` —
"Median household income is about $83,000." — household median rounded to
the nearest $1,000 (258/351; family-income figures and out-of-range values
rejected). Caveat: the underlying ACS vintages are mixed (2009–2021), so
the "about" wording carries the fuzz. (3) `landmark` — 23 hand-curated
National Register properties ("Whistler House is listed on the National
Register of Historic Places."; Fall River gets a custom Battleship Cove
line), chosen from a 63-town candidate dump and skipping anything whose
name contains the town's own name or whose NRHP status wasn't confirmable.
A broader landmarks type was considered and mostly skipped: the homeOf and
firsts types already cover the famous "home to" landmarks, and NRHP prose
in the corpus is usually counts or See-also pointers rather than named
properties. Ladder: county → politics → best flavor → years → population →
age → income → elevation → the rest. Weak count drops 228 → 216 (12
landmark towns gained their first distinguishing clue).

**Revision 9 (Dec 2026, playtest feedback):** the rev-6 name filter dropped
89 clues containing the town's own name. Rev 9 splits that list by hand:
29 clues where the name was incidental get hand-written rewrites ("Takes
its name from a town in Lincolnshire, England" for Boston; "Is the
birthplace of two U.S. presidents—father and son" for Quincy), and 60 stay
suppressed because the name IS the fact (demonyms, nicknames,
person-origin namesakes, mottos, name-equals-county county clues).
Censored rewrites keep the original clue's value and clear the review flag;
the name filter re-checks them, so a buggy rewrite would be dropped, never
leaked. One care point: a rewrite must not contain the town's name even
inside a longer word ("Worcestershire" would re-trigger the filter for
Worcester) — the Severn, Cam and Ouse formulations sidestep that. Weak
towns drop 216 → 210; front-loaded slot-3 clues rise 125 → 132.

**Revision 10 (Dec 2026, playtest feedback):** the 210 "weak" towns all
rode the universal ladder, and their articles' Notable-people sections were
the biggest untapped source — 177 of the 210 have one. Rev 10 hand-curates
them: 40 towns gain a `notable` clue. 31 are explicit birth/origin claims
backed by an origin verb in the text ("Is the birthplace of George H. W.
Bush, the 41st president of the United States" for Milton; "Josh D'Amaro,
the CEO of The Walt Disney Company, is from here." for Medfield); the other
15 name strongly-famous people the article lists WITHOUT an origin verb,
phrased as association and never birth ("Barry Clifford, who discovered the
Whydah shipwreck, is among the notable people associated with this place."
for Provincetown). The false-positive classes were rejected by hand:
"(born 1972)"-style parentheticals are birth years, not origins;
"German-born"-style adjectives say nothing about the town; summer residents
and cut-off names were skipped; one entry (Mary Lavin) conflicted with
outside memory and was dropped. Weak towns drop 210 → 170, and `notable`
is front-loadable, so slot-3 gems rise 132 → 172.

**Revision 11 (Dec 2026, playtest feedback):** Rev 10 left 170 towns still
riding the ladder, but their articles' Notable sections list famous people
too — just with no origin verb, so no birthplace can be honestly claimed.
Rev 11 mines those bare lists: 46 more towns gain an association-tier
`notable` clue, phrased as association and never birth ("Grover Cleveland,
a U.S. President, is among the notable people associated with this place."
for Tyringham; "Paul Harding, the Pulitzer Prize-winning author of Tinkers"
for Wenham). A fame bar kept the entries honest: a named pro team or league,
Olympic, Nobel, Hall of Fame, vice president / senator / governor, Medal of
Honor, Pulitzer, a major award, or a renowned actor / author / musician /
director — the descriptor must show the fame, verbatim from the text. Skipped
by hand: negative figures (one article's only "notable" was a convicted
murderer), fictional characters, truncated or obscure descriptors, and tenuous
connections. One care point: the clue text must not contain the town's own
name even incidentally (Harwich's Ruby Braff entry drops any resident
framing). Weak towns drop 170 → 124; slot-3 front-loaded gems rise 172 → 218.
The remaining 124 ladder-riders have thin or obscure Notable material, so
this is the point of diminishing returns for the type.

**Revision 12 (Dec 2026, playtest feedback):** Rev 11 bottomed out the
Notable-people vein, but 124 towns still rode the universal ladder. Rev 12
hand-writes an `essence` one-liner for each — a single evocative fact from
the article's History/lead prose: a founding story, a former name, a
geographic superlative, a local landmark. Gosnold gets "This is the least
populous town in Massachusetts"; Hancock gets "This town's Shaker Village is
famous for its Round Stone Barn"; New Ashford gets "For a few years after
1916, this town cast the first vote in US presidential elections." 82 of the
124 dry towns got a hook; 42 were skipped as too dry, garbled, or because
the only fact tangled with the town's own name. The name-filter rule still
applies — a hook can't contain its town's name even inside a longer word
(Colrain's old "Colraine" spelling is described, not quoted). Weak towns
drop 124 → 42; slot-3 front-loaded gems rise 218 → 300. With only 42 weak
towns left (12%), the universal ladder is now the exception, not the rule.

**Revision 13 (Dec 2026, playtest feedback):** Playtest direction: order the
stack by how interesting and unique each clue is — lead with the genuinely
unique aspects of each town and leave the dull, data-based clues for the
end. Rev 13 flips the reveal ladder: `TYPE_ORDER` now runs interesting →
dull. The round opens with the evocative tier (pop-culture ties, notable
people, curated essence hooks, firsts, landmarks, nicknames, "home to" /
birthplace, namesake and etymology stories, then county seats and demonyms),
and the data rungs — county, founding year, population, age, income,
elevation, and the 2024 vote share — close it out. 309 of 351 towns now
open on a distinguishing clue; the 42 weak towns (no specific clue at all)
still open on county. The rev-7 front-load hack — pulling one good clue up
to slot 3 past the dry openers — is retired: the stack is natively
interesting-first now, so slot 1 *is* the town's best clue. One knock-on
effect to watch: the 5→1 scoring pays most for an early guess, and the
early clues are now the *strongest* ones — early guesses are informed calls
rather than gambles. If that inverts the risk/reward gradient too much, the
scoring can be re-shaped in a later revision.

**Revision 14 (Dec 2026):** Brand art swap. The placeholder icon generator —
a drawn pine-green pin — is replaced by two committed source artworks in
`img/src/` (a landscape logo card, a square map-pin icon), and
`build-icons.py` now derives every asset from them: `og-image.jpg`
(1200×630, the crawler canonical, 116 KB), the 512/192 icons, a 180
apple-touch-icon, a 64 favicon, and a maskable 512 that scales the art to
78% on a canvas of the icon's own sampled navy (`#011643`) so launcher masks
never clip the artwork. Filenames and the precache list are unchanged, so the
swap is pure content; `theme-color` and the manifest colors move from pine
green to that navy. The in-page UI keeps its pine-green accent for now —
aligning it with the navy branding is an open question.

---

## 1. Concept

**Personal Life** asks: *which celebrity is this?* — revealed one
"Personal life" subheading at a time. **Mass Town Mystery** asks: *which
Massachusetts town is this?* — revealed one fact at a time.

The core insight transfers perfectly: Wikipedia's municipality articles are
highly templated, which means every town has a reliable supply of small,
checkable facts — and the *combination* of facts is what makes the guess.
Unlike celebrities, though, towns have a natural difficulty ladder built in:
county and population are broad, while a demonym, a namesake, or a motto is
near-decisive. The reveal order *is* the difficulty curve.

| | Personal Life | Mass Town Mystery |
|---|---|---|
| Answer | A celebrity | One of 351 MA municipalities |
| Clue | A "Personal life" subheading | A curated fact (sentence) |
| Clue source | Article structure | Infobox + municipality list + lead |
| Options | 3 celebrities, same "corner of fame" | 3 towns, same corner of the map |
| Rounds | 10 | 10 |
| Max score | 50 | 50 |

## 2. Round anatomy

Identical pacing to Personal Life (proven on iOS, PWA-installable):

- Round starts; first clue appears after **1.2 s**.
- Each subsequent clue every **4.0 s** (slightly slower than Personal Life's
  3.8 s — clues are full sentences, not two-word subheadings).
- After the last clue, a **9 s grace period**; then the round resolves
  (0 points) and the answer is revealed with a link to the article.
- Player may answer after **any** clue; keyboard `1`/`2`/`3`, tap/click on
  mobile.
- Scoring: `pointsFor(cluesShown) = max(1, 6 - cluesShown)` → **5 points**
  for guessing after clue 1, down to **1 point** after clue 5+. Guessing
  early is a gamble — the first clues are true of dozens of towns.
- **Timerless mode**: all of a town's clues shown at once, scrambled, flat
  5 points. Same as Personal Life; great for reading on the couch.
- Ranks at 45/35/25/15 points (Excellent → Needs Work), high score and mute
  in `localStorage`, end screen as a fake Wikipedia article with an
  `.infobox` result table. All of this lifts directly.

A round uses **all** of a town's clues (measured, rev 4: 3–10 per town;
200 of 351 towns have exactly 4), revealed generic → specific. The player
never sees a "clue budget" — the tension is how long they can resist
guessing.

## 3. Facts in play

Every fact below was extracted from the real crawl (§6). Availability = %
of the 351 towns the fact exists for. Clue types are marked
**[list]** (from the Wikipedia *List of municipalities in Massachusetts* —
uniform, 100% coverage by construction) or **[article]** (from the town's
own article — richer, but variable).

### 3.1 Shipping clue types

| # | Clue type | Src | Avail. | Example (real data) |
|---|-----------|-----|--------|---------------------|
| 1 | ~~`official` — city vs. town~~ *(removed, rev 2 — arbitrary)* | list | — | — |
| 2 | `county` + region | list | 100% | "Sits in Berkshire County, in western Massachusetts." |
| 3 | ~~`gov` — form of government~~ *(removed, rev 2 — arbitrary)* | list | — | — |
| 4 | `established` — settled + incorporation years | article + list | 100% | "First settled in 1634; incorporated in 1668." |
| ~~5~~ | ~~`settled` — first settlement year~~ | ~~article~~ | — | *removed, rev 4 — merged into row 4* |
| 6 | `population` — 2020 census approximation | list | 100% | "Around 53,000 people call this place home." |
| 7 | `elevation` | article | 99% | "Sits about 180 feet above sea level." |
| 8 | `countySeat` | list | 5% (17 towns) | "Serves as the county seat of Essex County." |
| 9 | `demonym` | article | 7% (23 towns) | "People from here are called Dracuteer." |
| 10 | `namedFor` — namesake | article | 14% (48 towns) | "Takes its name from Boston, Lincolnshire." |
| 11 | `nickname` | article | 14% (50 towns) | "Locals know it as 'The Meadow City'." (Northampton) |
| 12 | `motto` | article | 12% (41 towns) | "Its motto is 'En La Rose, Je Fleurie'." (Lenox) |
| 13 | `homeOf` — lead-paragraph | article | 7% (26 towns) | "Is home to the House of Seven Gables." (Salem) |
| 14 | `birthplace` — lead-paragraph + curated | article | 2% (7 towns) | "Is the birthplace of two U.S. presidents—John Adams and his son John Quincy Adams." (Quincy) |
| 15 | `superlative` — computed statewide extreme | corpus | 0.3% (1 town) | "Sits at the highest elevation of any municipality in Massachusetts." (Peru) |
| 16 | `etymology` — hand-curated name meaning | article | 1.4% (5 towns) | "The land's Massachusett name means 'at the falls'." (Lowell) |
| 17 | `firsts` — "first"/"site of" lead claims | article | 5% (17 towns) | "Is the site of the first shots of the American Revolutionary War." (Lexington) |
| 18 | `college` — institution in the lead | article | 2.6% (9 towns) | "Home to Harvard University." (Cambridge) |
| 19 | `popCulture` — hand-curated pop-culture tie | article | 3.7% (13 towns) | "The Fig Newton cookie is named after this city." (Newton) |
| 20 | `politics` — 2024 presidential vote share | external (MEDSL) | 100% | "In the 2024 presidential election, this city voted roughly 77% Democratic and 20% Republican." (Boston) |
| 21 | `age` — median resident age | article (Demographics) | 87% | "The median resident is about 32 years old." (Springfield) |
| 22 | `income` — median household income | article (Demographics) | 74% | "Median household income is about $83,000." (Brookline) |
| 23 | `landmark` — NRHP landmark | curated | 7% | "Whistler House is listed on the National Register of Historic Places." (Lowell) |
| 24 | `notable` — notable person | curated | 24% (86 towns) | "Josh D'Amaro, the CEO of The Walt Disney Company, is from here." (Medfield) |
| 25 | `essence` — hand-curated one-liner | curated | 23% (82 towns) | "This is the least populous town in Massachusetts." (Gosnold) |

† The first crawl found 0 nickname/motto rows — an extractor bug: these live
in `<td>` full-data rows (Lenox's motto is exactly one), not the `<th>` label
rows the first extractor expected. The fixed extractor's second crawl
recaptures 59 nicknames and 41 mottos; the values still need the §6 human
pass (the cells carry Wikipedia-side noise).

Six types are **review-flagged** — 147 clues in total (rev 3): nickname,
motto, homeOf, birthplace, firsts, college. The nickname/motto cells are
machine-cleaned (quotes, language tags, translation glosses) but noisy at
the margins (§6); the lead-paragraph regexes are good but not perfect ("Is
home to the Charles River" — Newton — is technically true and quiz-useless).
The curation workflow (§6) puts all of these through a human pass before
shipping; the curated maps (etymology, popCulture, BIRTHPLACE_EXTRA) are
hand-verified and unflagged.

### 3.2 Why this mix works

- **Every town clears the bar.** Guaranteed list facts (county, established,
  population) plus near-universal article facts (elevation, the merged
  settled/incorporated clue) give every town ≥3 clues. The curation gate
  (≥3 total, ≥1 article-derived) includes **351 of 351 towns**, even after
  the rev-6 name filter drops 89 clues containing the town's own name. The
  5 towns at the 3-clue floor (Great Barrington, Provincetown, and Norfolk,
  Hampden and Essex, whose county clues are their own names) resolve on
  distinct settlement years plus population and elevation. Concord's motto
  clue — "Quam Firma Res Concordia" — was itself caught by the name filter;
  Concord still clears the gate on years, population, elevation and county.
- **The ladder is real, and its rungs are measured.** Rev 13 flipped the
  stack interesting-first, but the diagnostic gradient underneath is
  unchanged: the data clues are still true of dozens of towns each — 60
  share Worcester County, 54 share Middlesex County — while years
  discriminate harder (165 distinct incorporation years across 351 towns,
  though 1775 alone accounts for 35) and elevations give 189 distinct
  values. Rev 6 sharpened population: the old tier bands put 86 towns in
  one rung; the 2-significant-figure approximations top out at 12 towns
  sharing a value (150 distinct values across 351). Rev 7's politics clue
  (every town carries its 2024 presidential vote share — the value is the
  exact rounded D/R split, so only identical splits share it) moved to the
  bottom of the stack in rev 13. Rev 8 added age and income (307 and 258
  towns) and a curated NRHP landmark type (23 towns). `namedFor`/`demonym`/
  `nickname`/`motto`/`homeOf` are usually true of exactly one town — and
  they now lead the round instead of trailing it. The 5→1 scoring still
  pays for early guesses; rev 13 makes those early clues the *strongest*
  ones, so an early guess is now an informed call rather than a coin flip.
- **Honest caveat: a thin tail still rides the universal ladder.** 309
  of 351 towns (88%) now carry at least one *distinguishing* clue (county
  seat, namesake, demonym, nickname, motto, "home to", birthplace, plus the
  rev-3 firsts / college / pop-culture / etymology facts, the rev-8 curated
  NRHP landmark, the rev-10/11 curated notable people, and the rev-12
  curated essence one-liners). The other 42 rounds resolve on county →
  years → population → age → income → elevation → vote share — still
  diagnostic, just less flavorful. The curator flags those towns `weak` and
  the round sampler caps weak rounds at ≤4 per game. (Rev 6's name filter
  cost ~26 towns their sole distinguishing clue; rev 8's curated landmarks
  gave 12 of them back, rev 9's censored rewrites gave 6 more, rev 10's
  notable-people clues gave 40 more, rev 11's bare-list associations gave 46
  more, and rev 12's essence one-liners gave 82 more.)
- **Massachusetts flavor is the hook.** 260 of 351 municipalities (74%) run
  **open town meetings** — residents vote on budgets in person, one day a
  year; add the 32 representative-town-meeting towns and every municipality
  outside the 59 cities runs some form of town meeting. The rev-1 `gov`
  clue surfaced this and was cut in rev 2 as dry, but the city/town split
  still shapes the game invisibly: the decoy picker never offers a town as
  an option against a city answer, and the city/town quirks (Framingham
  became a city in 2018 largely for state-aid reasons; Amherst — home of
  Amherst College — is officially a city) stay in the trivia file, not the
  clues.
- **Namesakes are the rare spice.** 48 towns (14%) carry a `namedFor` fact,
  and they're delightful: Boston ← Boston (Lincolnshire); Worcester ←
  Worcester (Worcestershire); Springfield ← Springfield (Essex); Lowell ←
  Francis Cabot Lowell; Lynn ← King's Lynn; Lawrence ← Abbott Lawrence. A
  round that ends on "Takes its name from Worcestershire, England" feels
  like a reveal, not a statistic.

### 3.3 Considered and rejected

| Fact | Why not |
|---|---|
| ZIP codes, FIPS, GNIS IDs | Real but unquiz-worthy; players can't reason with them. |
| Area codes | Regional overlays ("508/774"), identify a region at best; and they change. |
| Area / density / water % | Dry, and "32.1 sq mi" means nothing to a guesser. |
| Mayor / council member names | Rot weekly; a quiz fact must be stable. |
| Time zone, website, coordinates | Uniform or useless. |
| Sister cities | Section exists in 28 articles (8%) and the list formatting is chaotic; parking-lot for v2. |
| Notable people | The juiciest content, but "which town is the birthplace of X" flips the game into a trivial lookup, and ranking who's "notable enough" needs per-town curation. Future mode, not v1. |
| History-section prose | Too long/variable to quiz fairly; the `settled`/`established`/`namedFor` distillations capture what matters. |

**Where v2 facts would come from** (measured in the same crawl — the next
lift beyond the 42% distinguishing-clue rate the re-crawl reached):

| Source | Availability | Clue shape |
|---|---|---|
| "Points of interest"/"Sites of interest" section | 103 articles (29%); 90 with >150 chars of content | Landmark clues: "Is home to Battleship Cove, the world's largest historic naval ship exhibit." (Fall River) — same flavor as `homeOf`, needs a human curation pass over list-prose |
| Sister cities section | 28 articles (8%) | "Its twin town is a city in Brittany." — formatting is chaotic; v2 |
| Notable people section | 273 articles (78%) with >200 chars | Future mode: "Which town did X grow up in?" — flips the game into a lookup, needs its own design |

## 4. Decoy design — "the same corner of the map"

Personal Life draws decoys from the same celebrity `category` so options
feel like a coherent set. The town equivalent:

1. **Plausibility pairing.** Prefer decoys from the same county, else the
   same population tier, else the same region. A round about a small
   Berkshires town should offer other small Berkshires/Worcester-county
   towns, not Nantucket and Boston. (Nantucket as a decoy for Lenox is a
   free point; as a decoy for Worcester it's absurd.) Islands are the
   special case: Nantucket and Dukes counties hold 8 municipalities
   between them, so an island answer falls back to tier-matched mainland
   decoys — and clue 2 ("…in the Islands") gives it away instantly. Either
   build an islands-and-coast decoy pool (Cape Cod + Islands + seaside
   towns) or accept island rounds as easy breathers.
2. **The twin rule.** A decoy is disqualified if it shares *every* clue
   value with the answer — then the full clue set wouldn't uniquely identify
   the town. Measured: **0 twin pairs across all 351 towns** (two towns
   would have to agree on city/town, county, gov form, both years,
   population tier, elevation, and every specific fact). Cheap to re-check
   at build time; the curator reports twin groups.
3. **Near-twin guard.** Prefer decoys that differ from the answer on ≥4
   clue values, weighting the specific clues (namedFor, demonym, nickname,
   motto, homeOf) higher. A decoy that differs only on elevation makes the
   round feel like a gotcha instead of a deduction.
4. **No spoilers.** Never use a future round's answer as a decoy (same rule
   as Personal Life), and don't reuse a decoy within a game.
5. **Mid-round ambiguity is a feature, not a bug.** If the player answers
   after clue 2, any option *can* be "consistent" with two vague clues —
   that's exactly why answering early pays 5 and waiting pays 1. Personal
   Life has the identical property; nobody complained that subheading #1
   didn't narrow things enough.

Worked example (real data): answer = **Medford**. Clues so far: county
(Middlesex), tier (20–50k), `homeOf` = "Is home to Tufts University".
Somerville also says "home to Tufts" — the twin-rule/fairness check must
not pair Medford with Somerville *while that clue is revealed*… in practice
the engine simply avoids near-twin decoys, and Tufts-straddling pairs get
excluded at build time (the curator's shared-value index makes this a
lookup, not a judgment call).

## 5. Game construction

- **10 rounds per game**, sampled with variety constraints:
  - ≤3 rounds per county (Worcester County alone has 60 towns — without
    this, a game can feel like one county);
  - ≥3 distinct population tiers per game;
  - prefer covering regions across the game (western / central /
    northeastern / southeastern / Cape Cod / the Islands);
  - ≤4 `weak` rounds (towns with no distinguishing clue — §3.2), so most
    games end on something memorable.
- **Clue order** is fixed by type priority (generic → specific, §3.1).
  One clue per type per town — no repetition.
- **Answer buttons** show town names only (the article title minus
  ", Massachusetts"). Long names are a UI note: "North Attleborough" and
  "Middleborough" need the same truncation care Personal Life gave long
  celebrity names.
- **Reveal copy**: each clue is a standalone sentence card, Wikipedia-ish
  styling, same animation family as Personal Life's subheadings.

## 6. Data pipeline

```
List of municipalities in Massachusetts (REST v1 HTML)
        │  extract-list.mjs
        ▼
municipalities.json          351 records: name, type, county, countySeat,
        │                    gov form, pop2020/2010, area, established year
        │  fetch-towns.mjs   (2.5–4 s/page + jitter, 429 backoff, resumable)
        ▼
raw-towns.json               per town: headings, infobox rows (group-aware),
        │                    lead paragraphs, section text
        │  curate-towns.mjs  templates + gates + review flags
        ▼
towns-data.js                window.TOWN_QUIZ_DATA = [{name, county,
        │                    popTier, clues:[{type, text, value, review}]}]
        ▼
game (static site, no server — same as personal-life)
```

Build-time facts (not runtime): the game ships a static data file exactly
like Personal Life's `data.js`; no Wikipedia calls from the client. The
politics clue builds the same way: `build-politics-data.mjs` aggregates the
MIT Election Lab's 2024 precinct returns (a pinned Harvard Dataverse file)
into `politics-data.js`, which the curator folds into `data.js` at build
time — the browser never sees the 18MB raw file. Age and income come from
the curator itself (regexes over each article's Demographics prose), and the
23 NRHP landmarks, the 86-town notable-people map, and the 82-town essence
map are hand-curated inside the curator — no new build step for any of them.

**Curation workflow** (mirrors Personal Life's `curate.mjs`):

1. Curator emits every town with ≥3 clues (≥1 article-derived), after the
   rev-6 name filter drops clues containing the town's own name — measured:
   **351 of 351 pass**.
2. Review-flagged clues get a human pass — the report lists all 137: 59
   `nickname`, 41 `motto`, 35 `homeOf`, 2 `birthplace` (target: keep ~70%).
   Mechanical cleanup already ran (quotes, language tags, translation
   glosses), but residual noise needs eyes: Beverly's motto ends in a stray
   "was" (a `(Latin)was` fragment in the Wikipedia cell), Boston's nickname
   reads "Bean Town, Title Town, others" (the ", others" is verbatim
   Wikipedia), Ashland's nickname is two values run together, and three
   towns carry "(former official name)" suffixes. The 25 `demonym` values
   also need an eyeball: "HolyokerHolyokian (rare)" — two values run
   together in one cell; Marblehead's infobox literally contains
   `demonym = Header` — a Wikipedia-side error, verified against the live
   page; the real demonym is "Marbleheader".
3. A small `overrides` table (like Personal Life's `BLOCKLIST` +
   `CATEGORY_OVERRIDES`) for Wikipedia quirks, all found in the crawl:
   Boston's infobox says "Settled 1625" (the predating trading post) while
   the city's origin is 1630; Boston's total-area and total-population rows
   are labeled "• State capital" (template artifact — harmless, the curator
   doesn't read those rows); Provincetown carries no plain Elevation row
   (only Highest/Lowest). Overrides are one-line patches, not re-fetches.
4. **Attribution**: CC BY-SA 3.0 footer + per-round "Read the article" link,
   same as Personal Life. Facts are paraphrased into templates, but the
   underlying data is Wikipedia's — attribution is non-negotiable.

**Politeness note**: the full crawl (351 pages) at 2.5–4 s/page with
exponential 429 backoff took ~20 minutes on the first pass; the second
crawl hit heavier rate-limiting and needed one resume pass for 2 pages.
Either way this is a once-a-year rebuild, not a runtime dependency.

## 7. Sample rounds (real data)

> **Rev 2–6 note:** the rounds below predate the removal of the `official`
> and `gov` clue types, the rev-3 clue types (etymology, firsts, college,
> popCulture, superlative), the rev-4 settled/incorporated merge, and the
> rev-6 population approximation + name filter (see the revision notes at
> the top of the document). Current rounds drop the first two, open on the
> county clue, can carry the rev-3 flavor clues, show a single merged years
> clue and an "Around N people" population clue, and never print the town's
> own name in a clue; the decoy logic still pairs same city/town class,
> invisibly.

Generated by `sample-rounds.mjs` from the actual 351-town `towns-data.js`;
every clue below is verbatim from the crawl. The points line shows the 5→1
scoring: guess after clue 1 for 5 points, after clue 5+ for 1.

**Round 1 — Boston** (options: Revere / Quincy / **Boston** — all cities):

> 1. This place is officially a city — one of just 59 in Massachusetts
> 2. Sits in Suffolk County, in northeastern Massachusetts
> 3. Runs a mayor-council government
> 4. First settled in 1625
> 5. Incorporated in 1630
> 6. More than 100,000 people call this place home
> 7. Sits about 46 feet above sea level
> 8. Serves as the county seat of Suffolk County
> 9. People from here are called Bostonian
> 10. Takes its name from Boston, Lincolnshire
> 11. Locals know it as “Bean Town, Title Town, others” *(review-flagged)*
> 12. Its motto is “Sicut patribus sit Deus nobis” *(review-flagged)*
>
> points: 5, 4, 3, 2, 1, 1, 1, 1, 1, 1, 1, 1

Clues 1–3 are true of dozens of towns — an early guess is the 5-point
gamble. Clue 2 already eliminates Quincy (Norfolk); clue 4 eliminates
Revere (settled 1630); clue 8 clinches it. Clues 11–12 are the re-crawl's
additions — Boston is the only 12-clue town in the state. Two design notes
fall out:

- **Suffolk County holds 4 municipalities (Boston, Chelsea, Revere,
  Winthrop), all cities.** County + city/town narrows the field to ≤4
  almost everywhere in the state. That's fine — it's exactly why early
  answers pay 5 and patient ones pay 1.
- Clue 4 is the Boston override case (§6): the curated clue should say
  1630, not the infobox's trading-post 1625 — and note that Revere's own
  settled year *is* 1630, so applying the override re-pairs this round's
  decoys via the shared-value index. The fairness machinery is doing its
  job, not just documenting quirks. (And clue 11 ships only after the
  review pass trims the verbatim ", others" tail.)

**Round 2 — Salem** (options: Gloucester / Beverly / **Salem** — all
Essex cities):

> 1. This place is officially a city — one of just 59 in Massachusetts
> 2. Sits in Essex County, in northeastern Massachusetts
> 3. Runs a mayor-council government
> 4. Established in 1626
> 5. Between 20,000 and 50,000 people call this place home
> 6. Sits about 26 feet above sea level
> 7. Serves as the county seat of Essex County
> 8. Its motto is “Divitis Indiae usque ad ultimum sinum” *(review-flagged)*
> 9. Is home to the House of Seven Gables *(review-flagged)*
>
> points: 5, 4, 3, 2, 1, 1, 1, 1, 1

The ladder working as designed: Beverly and Gloucester share clues 1–3
*and* the population tier, so clues 1–5 barely narrow the field. Salem's
settled clue deduped away (settled = incorporated, 1626). The round turns
on clue 4 (established 1626 vs Beverly 1668, Gloucester 1623), confirms
at clue 7 (county seat), and finishes with flavor at clues 8–9 — a Latin
motto and the House of Seven Gables, both review-flagged, both exactly the
kind of closer that makes players want another game.

**Round 3 — Lenox** (options: **Lenox** / Lee / Williamstown — all
Berkshire towns):

> 1. This place is officially a town — one of 292 in Massachusetts
> 2. Sits in Berkshire County, in western Massachusetts
> 3. Governed by an open town meeting: residents vote on budgets and bylaws
>    directly, in person, one day a year
> 4. First settled in 1750
> 5. Established in 1775
> 6. Between 5,000 and 10,000 people call this place home
> 7. Sits about 1,201 feet above sea level
> 8. Its motto is “En La Rose, Je Fleurie” *(review-flagged)*
>
> points: 5, 4, 3, 2, 1, 1, 1, 1

All three options share clues 1–3 and 6. The years separate Lenox from
Williamstown (settled 1749, established 1765 — a one-year gap from
Lenox's 1750, which shows how exact the year clues are) and from Lee
(1760/1777); clue 7's 1,201 ft sits far above Williamstown's 636 ft and
Lee's 1,001 ft. This round is the re-crawl's value proposition in one
line: it had no distinguishing clue in the first crawl — a `weak` round in
§3.2's sense — and the motto recapture gave it one. 42% of the pool now
ends on something like clue 8, up from 26%.

**Round 4 — Nantucket** (options: Westwood / **Nantucket** / Scituate):

> 1. This place is officially a town — one of 292 in Massachusetts
> 2. Sits in Nantucket County, in the Islands
> 3. Governed by an open town meeting: residents vote on budgets and bylaws
>    directly, in person, one day a year
> 4. First settled in 1641
> 5. Incorporated in 1671
> 6. Around 10,000 to 20,000 people call this place home
> 7. Sits about 30 feet above sea level
> 8. Serves as the county seat of Nantucket County
>
> points: 5, 4, 3, 2, 1, 1, 1, 1

Clue 2 gives this one away instantly — the Islands region holds 8
municipalities total, and the decoy pool has no island to pair with. This
is §4's island special case made concrete: build an islands-and-coast
decoy pool (Cape Cod + Islands + seaside towns), or treat island rounds
as 5-point breathers.

**What a full game looks like** (`sample-rounds.mjs --game`, one run):

> Southwick (Hampden) · Uxbridge (Worcester) · Marblehead (Essex) ·
> Gloucester (Essex) · Randolph (Norfolk) · Reading (Middlesex) · Holyoke
> (Hampden) · Raynham (Bristol) · Carver (Plymouth) · Cambridge
> (Middlesex)

Seven counties in ten rounds, never more than two of any (≤3 cap); four
population tiers from >100k (Cambridge) down to the 5–10k band
(Southwick); four regions. The decoys lean into Massachusetts's
name-collision culture: Holyoke gets Westfield *and* West Springfield;
Carver gets Hanson and Hanover; Marblehead gets Andover and North
Andover. Rounds like "West Springfield or Holyoke? The clues say…" are a
feature (§8.5).

Taken together the four rounds show the design holding: the difficulty
gradient is real (early clues shared by decoys, late clues decisive), the
decoy filter keeps options in the same corner of the map and the same
official class, and the re-crawl's nickname/motto recapture is what turns
rounds like Lenox's from a statistics lesson into a reveal.

## 8. Risks and open questions

1. **Ambiguity is the design, not a bug** — but it must stay *fair*. The
   twin rule + shared-value index handle the pathological cases; the
   curator report is the safety net.
2. **Thin articles — solved, with a floor.** The ≥1-article-clue gate admits
   all 351 towns. The 5 towns at the 3-clue floor (Great Barrington,
   Provincetown, Norfolk, Hampden, Essex) resolve purely on years + tier;
   playable but bland, hence the weak-round cap (§5). If playtesting shows
   the floor rounds feel arbitrary, hand-curate a fact from their Geography
   sections via the overrides table.
3. **Wikipedia drift and errors.** Infobox labels vary ("ZIP Code"/"ZIP
   Codes", "Area code"/"Area code(s)", en-dash "Mayor–council"). The
   fetcher's group-aware parsing already normalizes most of it; the curator
   matches on leaf-label regexes. Value-level errors exist too —
   Marblehead's demonym literally reads "Header" on the live page — which
   is what the human review pass (§6) is for. Re-crawl annually or when
   the game stalls.
4. **Obscure-town fairness.** 58% of towns carry no distinguishing clue
   (§3.2) — rounds about them resolve on years, tier and elevation.
   Acceptable: the years are exact (165 distinct incorporation years across
   the state) and Timerless mode exists for exactly these. The ≤4-weak-round
   cap trades pool breadth for round quality — 6 of 10 rounds would come
   from the 149 distinguishing-clue towns; loosen the cap if playtesting
   wants more obscurity.
5. **Name collisions across the state.** There are multiple towns named
   for the same English places, and near-duplicate names (West
   Springfield / Springfield; North Andover / Andover / North Reading…).
   Decoy pairing should avoid same-name-family pairs unless intentional —
   actually, *including* them occasionally is great ("West Springfield or
   Springfield? The clues say…"). Flag for playtesting.
6. **Open question — how many clue types per round?** All of them (6–12)
   is the Personal Life behavior. Alternative: cap at 8 for pacing.
   Playtest decides.

## 9. Build plan

Lifts directly from `personal-life` (same author, same stack, zero server):
`game.js` timer/scoring/state machine, PWA manifest + service worker, WAV
sound synthesis + iOS unlock, dark Wikipedia CSS, start/end article screens,
localStorage high score.

New work (items 2–3 are prototyped and validated against real data —
`sample-rounds.mjs` generated the rounds in §7; production versions fold
into the game):
1. `curate-towns.mjs` hardening + review pass on the 137 flagged clues +
   25 demonyms (~half a day to a day, mostly reading).
2. Decoy selection module — county/tier pairing + official-class hard
   filter + twin/near-twin rules + early-agree/late-diverge scoring
   (~1 day; prototype exists).
3. Round sampler with variety constraints — ≤3/county, ≥3 tiers, regional
   coverage, ≤4 weak (~half a day; prototype exists).
4. Clue-card UI polish (sentence-length clues, long town names) (~half a
   day).
5. Attribution + overrides table (~1 hour).

Total: roughly a weekend on top of the existing codebase — the research
and data plumbing (this proposal's evidence) is already done.