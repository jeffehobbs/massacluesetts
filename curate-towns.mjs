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
// Rev 7: 2024 presidential vote shares (built by build-politics-data.mjs).
const polWin = {};
new Function("window", readFileSync(new URL("./politics-data.js", import.meta.url), "utf8"))(polWin);
const POLITICS = polWin.POLITICS_DATA.towns;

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

// Rev 6 (playtest): population clues give an approximation, not a range —
// two significant figures for pop >= 1,000, nearest 10 below that. The
// tier boundaries above still feed the `popTier` data field, which the
// decoy picker and the game-assembly tier guarantee use.
const approxPop = (pop) => {
  if (pop < 1000) return Math.round(pop / 10) * 10;
  const mag = 10 ** (Math.floor(Math.log10(pop)) - 1);
  return Math.round(pop / mag) * mag;
};

// Reveal order: generic -> specific.
const TYPE_ORDER = ["county", "politics", "established", "population", "age", "income", "elevation", "superlative", "landmark", "notable", "essence", "countySeat", "demonym", "namedFor", "etymology", "firsts", "college", "nickname", "motto", "popCulture", "homeOf", "birthplace"];
// Rev 7: which specific clues are worth pulling up to slot 3 (most evocative first).
const FRONTLOAD_PRIORITY = ["popCulture", "notable", "essence", "firsts", "landmark", "nickname", "homeOf", "birthplace", "etymology", "college", "namedFor", "motto", "superlative"];
// Clues that come from the article (vs. guaranteed list-page facts).
const ARTICLE_TYPES = new Set(["established", "elevation", "superlative", "countySeat", "demonym", "namedFor", "etymology", "firsts", "college", "nickname", "motto", "popCulture", "homeOf", "birthplace", "age", "income", "landmark", "notable", "essence"]);
// Clues that need a human eyeball before shipping: lead-paragraph regexes
// (homeOf, birthplace) and infobox values with known surface noise
// (nickname/motto: quoted or stacked cells, language-tag leftovers).
const REVIEW_TYPES = new Set(["homeOf", "birthplace", "nickname", "motto", "firsts", "college"]);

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
  // (Stoneham's truncated birthplace capture moved to REVIEW_FIX — the
  // rev-3 reverse "was born in" pattern doesn't cover this phrasing.)
  // firsts (rev-3 candidate-dump review): junk, truncated, or dubious claims
  "New_Bedford,_Massachusetts|firsts",   // "first half of the 19th century" — junk
  "Nantucket,_Massachusetts|firsts",     // "first quarter of 2018" — junk
  "Tisbury,_Massachusetts|firsts",       // "first names of the port" — junk
  "Watertown,_Massachusetts|firsts",     // truncated capture
  "Uxbridge,_Massachusetts|firsts",      // "first US Air Force Dress Uniform" — odd
  "Carver,_Massachusetts|firsts",        // "first governor of the Plymouth Colony" — dubious
  "Holyoke,_Massachusetts|firsts",       // "first accurate means of measuring large-scale flows" — vague
  "Dedham,_Massachusetts|firsts",        // "first public school in America in 1643" — conflicts with Boston Latin
  "Oxford,_Massachusetts|firsts",        // Clara Barton claim → moved to birthplace (BIRTHPLACE_EXTRA)
  // college: wrong town or too obscure to quiz
  "Lowell,_Massachusetts|college",       // Middlesex Community College
  "New_Bedford,_Massachusetts|college",  // "States Coast Guard Academy" — it's in Connecticut
  "Chelmsford,_Massachusetts|college",   // Innovation Academy — obscure
  "Gardner,_Massachusetts|college",      // Mount Wachusett CC
  "Grafton,_Massachusetts|college",      // Tufts — campus is not in Grafton
  "Harvard,_Massachusetts|college",      // Harvard University is not in the town of Harvard
  // birthplace: disputed title
  "Marblehead,_Massachusetts|birthplace", // "birthplace of the American Navy" — disputed
]);
// Clues to keep but with a corrected value (re-rendered from the template).
const REVIEW_FIX = new Map([
  ["Boston|nickname", "Bean Town, Title Town"],                // Wikipedia cell ends ", others"
  ["Ashland,_Massachusetts|nickname", "Clock Town"],           // concatenated cell
  ["Springfield,_Massachusetts|demonym", "Springfieldian"],    // run-together w/ footnote marker
  ["Somerville,_Massachusetts|demonym", "Somervillian"],       // stray ", Villen" tail
  ["Stoneham,_Massachusetts|birthplace", { text: "Is the birthplace of Olympic figure-skating medalist Nancy Kerrigan.", value: "Nancy Kerrigan" }],
  // rev-3 firsts/college captures needing hand-written phrasing (Boston's
  // page key is plain "Boston" — no ",_Massachusetts" suffix).
  ["Boston|firsts", { text: "Home to the Boston Latin School, the oldest public school in America.", value: "Boston Latin School" }],
  ["Cambridge,_Massachusetts|firsts", { text: "Was one of the first cities established in the Thirteen Colonies.", value: "first cities" }],
  ["Chelmsford,_Massachusetts|firsts", { text: "Was one of the first large-scale factory towns in the United States.", value: "factory towns" }],
  ["Dartmouth,_Massachusetts|firsts", { text: "Home to the first area of Southeastern Massachusetts to be settled by Europeans, in 1652.", value: "first settled" }],
  ["Chicopee,_Massachusetts|firsts", { text: "Home to the first American producer of friction matches.", value: "friction matches" }],
  ["Cambridge,_Massachusetts|college", { text: "Home to Harvard University.", value: "Harvard University" }],
]);
// FIX values may also be objects { text, value } for types without a
// re-render template (firsts, college): text replaces the clue wholesale.

// --- rev-3 curated maps (hand-reviewed Dec 2026) ---
// Etymology and popular-culture prose is too varied for a fair auto-
// template, so the good ones are transcribed here by hand after reading
// every candidate (scan-ideas.mjs lists sources; re-crawls should extend
// these maps when new towns gain etymology / popular-culture sentences).
const ETYMOLOGY = {
  // Only clean NON-English-name etymologies: English namesakes are already
  // covered by the `namedFor` type. Hand-picked from the 31 scan hits; the
  // rest were junk-context, misconceptions, or meaning-less in the corpus.
  "Lowell,_Massachusetts": { text: "The land’s Massachusett name means ‘at the falls’.", value: "at the falls" },
  "Brockton,_Massachusetts": { text: "The ‘Brock’ in its name comes from an old word meaning ‘badger’.", value: "badger" },
  "Westfield,_Massachusetts": { text: "Before settlers, the area was called Waranoke — ‘the winding land’.", value: "Waranoke" },
  "Chelsea,_Massachusetts": { text: "Its first name, Winnisimmet, meant ‘swamp hill’ in the Naumkeag language.", value: "Winnisimmet" },
  "Chicopee,_Massachusetts": { text: "Its Nipmuc-derived name likely means ‘chief fishing place’ or ‘big watery place’.", value: "Nipmuc" },
};
const POP_CULTURE = {
  // Hand-curated from the 27 "In popular culture" sections; the other 14
  // were too obscure to quiz (Arlington, Salem, Natick, Dartmouth,
  // Falmouth, North Attleborough, Milford, Georgetown, Cohasset, Boxford,
  // Chatham, Rowley, Worthington, Chilmark).
  "Newton,_Massachusetts": { text: "The Fig Newton cookie is named after this city.", value: "Fig Newton" },
  "New_Bedford,_Massachusetts": { text: "Was the setting for the 2002 film Passionada.", value: "Passionada" },
  "Brookline,_Massachusetts": { text: "Scenes from American Hustle were filmed here.", value: "American Hustle" },
  "Revere,_Massachusetts": { text: "The film Next Stop Wonderland takes its title from this city’s Wonderland station.", value: "Next Stop Wonderland" },
  "Everett,_Massachusetts": { text: "Was home to the set of the 2012 TV series Boston’s Finest.", value: "Boston’s Finest" },
  "Fitchburg,_Massachusetts": { text: "In the Harry Potter world, this city is home to the Fitchburg Finches Quidditch team.", value: "Fitchburg Finches" },
  "Northampton,_Massachusetts": { text: "Who’s Afraid of Virginia Woolf? was filmed here.", value: "Virginia Woolf" },
  "Concord,_Massachusetts": { text: "Assassin’s Creed III and Assassin’s Creed Valhalla both feature this town.", value: "Assassin’s Creed" },
  "Newburyport,_Massachusetts": { text: "It inspired H. P. Lovecraft’s fictional town of Innsmouth.", value: "Innsmouth" },
  "Lincoln,_Massachusetts": { text: "They Might Be Giants named their 1988 album after this town.", value: "They Might Be Giants" },
  "Dover,_Massachusetts": { text: "It’s the home of the Dover Demon, a creature supposedly sighted here.", value: "Dover Demon" },
  "Nahant,_Massachusetts": { text: "This town appears in the video game Fallout 4.", value: "Fallout 4" },
  "Stockbridge,_Massachusetts": { text: "Arlo Guthrie’s ‘Alice’s Restaurant’ describes a real spot here.", value: "Alice’s Restaurant" },
};
// Hand-verified birthplaces the lead regexes don't capture (probe Dec 2026;
// historically documented). Added only when no birthplace clue fired.
const BIRTHPLACE_EXTRA = {
  "Lawrence,_Massachusetts": { text: "Is the birthplace of Leonard Bernstein and Robert Goulet.", value: "Leonard Bernstein" },
  "Brookline,_Massachusetts": { text: "Is the birthplace of John F. Kennedy.", value: "John F. Kennedy" },
  "Oxford,_Massachusetts": { text: "Is the birthplace of Clara Barton, founder of the American Red Cross.", value: "Clara Barton" },
};

// Rev 8: hand-curated National Register landmarks (probe Dec 2026; each name
// dump-verified against the article's NRHP mentions). One per town; names
// never contain the town's own name (the rev-6 name filter re-checks anyway).
const LANDMARKS = {
  "Lowell,_Massachusetts": "Whistler House",
  "Lynn,_Massachusetts": "Diamond Historic District",
  "Fall_River,_Massachusetts": { text: "Battleship Cove, the world's largest historic naval ship exhibit, preserves a fleet of vintage warships.", value: "Battleship Cove" },
  "Brookline,_Massachusetts": "John Goddard House",
  "Medford,_Massachusetts": "John Wade House",
  "Chicopee,_Massachusetts": "Edward Bellamy House",
  "Everett,_Massachusetts": "Revere Beach Parkway",
  "Fitchburg,_Massachusetts": "Crocker Field",
  "Randolph,_Massachusetts": "Jonathan Belcher House",
  "Reading,_Massachusetts": "Nathaniel Parker Red House",
  "Mansfield,_Massachusetts": "Fisher–Richardson House",
  "Stoneham,_Massachusetts": "Old Burying Ground",
  "Rockland,_Massachusetts": "Grand Army of the Republic Hall",
  "Westwood,_Massachusetts": "Colburn School",
  "Easthampton,_Massachusetts": "Emily Williston Memorial Library",
  "Fairhaven,_Massachusetts": "Oxford School",
  "Bedford,_Massachusetts": "Two Brothers Rocks–Dudley Road Historic District",
  "Ipswich,_Massachusetts": "John Whipple House",
  "Sutton,_Massachusetts": "Blackstone Canal Historic District",
  "Westminster,_Massachusetts": "Ahijah Wood House",
  "Dighton,_Massachusetts": "Coram Shipyard Historic District",
  "Mattapoisett,_Massachusetts": "Ned Point Light",
  "Phillipston,_Massachusetts": "Searles Hill Cemetery",
};

// Rev 9: hand-written rewrites for clues the rev-6 name filter dropped
// because the town's own name appeared incidentally (place-origin namesakes,
// a landmark named inside its own descriptor, etc.). Keyed by town name ->
// clue type; applied before the filter, so the rewritten text is re-checked
// like any other clue (a buggy rewrite gets dropped and logged, never
// leaked). Clues where the name IS the fact — demonyms, nicknames,
// person-origin namesakes, mottos, name-equals-county county clues — stay
// suppressed: the rewrite would either leak or be vague. Values are
// preserved from the original clue; review is cleared because the rewrite
// is the human pass.
const CENSORS = {
  Boston: {
    namedFor: "Takes its name from a town in Lincolnshire, England",
    firsts: "Home to the oldest public school in America",
  },
  Worcester: { namedFor: "Takes its name from a cathedral city on the River Severn" },
  Springfield: {
    namedFor: "Takes its name from a town in Essex, England",
    firsts: "Is the site of a famous historic U.S. Army armory",
  },
  Cambridge: { namedFor: "Takes its name from an English university city on the River Cam" },
  Haverhill: { namedFor: "Takes its name from a town in Suffolk, England" },
  Waltham: { namedFor: "Takes its name from an abbey town in Essex, England" },
  Plymouth: { namedFor: "Takes its name from the English port where the Mayflower sailed from" },
  Lynn: { namedFor: "Takes its name from a port town in Norfolk, England" },
  Taunton: { namedFor: "Takes its name from a town in Somerset, England" },
  Attleboro: { namedFor: "Takes its name from a town in Norfolk, England" },
  Billerica: { namedFor: "Takes its name from a town in Essex, England" },
  Woburn: { namedFor: "Takes its name from a town in Bedfordshire, England" },
  Needham: { namedFor: "Takes its name from a village in Suffolk, England" },
  Chelmsford: { namedFor: "Takes its name from the county town of Essex, England" },
  Gloucester: { namedFor: "Takes its name from a cathedral city famous for its historic docks" },
  Dedham: { namedFor: "Takes its name from a village in Essex, England" },
  Yarmouth: { namedFor: "Takes its name from a seaside town in Norfolk, England" },
  Pembroke: { namedFor: "Takes its name from a Welsh town famous for its castle" },
  Groton: { namedFor: "Takes its name from a village in Suffolk, England" },
  Chatham: { namedFor: "Takes its name from a historic dockyard town in Kent, England" },
  Bedford: { namedFor: "Takes its name from a county town on the River Ouse in England" },
  Ipswich: { namedFor: "Takes its name from a port town in Suffolk, England" },
  Reading: { namedFor: "Takes its name from a large town in Berkshire, England" },
  Quincy: { birthplace: "Is the birthplace of two U.S. presidents—father and son" },
  Newton: { popCulture: "A famous fig-filled cookie is named after this city" },
  Dover: { popCulture: "A famous cryptid is named after this town" },
  Sturbridge: { homeOf: "Is home to a famous living history museum" },
};

// Rev 10: hand-curated notable-people clues from the articles' "Notable
// people" sections (dumped for the 210 weak towns, curated by hand). T1
// entries have explicit origin-verb evidence in the source text ("born in",
// "grew up", "hometown"); T2 entries are strongly famous people (pro
// leagues / Olympic / Medal of Honor / renowned authors-directors) listed
// in the section WITHOUT an origin verb — worded as "associated with" so
// no birth is ever claimed. Clue texts never contain the town's own name
// (the rev-6 filter re-checks downstream anyway); values drive decoy
// matching; curation IS the human pass, so review is false.
const NOTABLES = {
  Methuen: [{ text: "Is the birthplace of John Ruiz, a professional boxer", value: "John Ruiz" }],
  Stoughton: [{ text: "Fred Richard, an American artistic gymnast, is from here.", value: "Fred Richard" }],
  Bridgewater: [{ text: "Is the birthplace of Nathaniel Ames, publisher of the first annual almanac", value: "Nathaniel Ames" }],
  Milton: [
    { text: "Is the birthplace of George H. W. Bush, the 41st president of the United States", value: "George H. W. Bush" },
    { text: "Is the birthplace of Tim Bulman, an NFL player", value: "Tim Bulman" },
  ],
  Westford: [{ text: "Is the birthplace of Joel Abbot, a noted naval officer", value: "Joel Abbot" }],
  "East Longmeadow": [{ text: "Is the hometown of Erik P. Kraft, a writer whose novel Miracle Wimp is set here", value: "Erik P. Kraft" }],
  Northbridge: [{ text: "Is the birthplace of Royal C. Taft, a governor of Rhode Island", value: "Royal C. Taft" }],
  Mashpee: [{ text: "Is the birthplace of Adrian Haynes, a chief of the Wampanoag Nation", value: "Adrian Haynes" }],
  Medfield: [{ text: "Josh D'Amaro, the CEO of The Walt Disney Company, is from here.", value: "Josh D'Amaro" }],
  Norwell: [{ text: "Is the birthplace of John R. Stilgoe, an American historian", value: "John R. Stilgoe" }],
  Rochester: [{ text: "Is the birthplace of Joseph Bates, a founder of the Seventh-Day Adventist Church", value: "Joseph Bates" }],
  Sterling: [{ text: "Is the birthplace of Prentice Rugg, chief justice of the Massachusetts Supreme Court", value: "Prentice Rugg" }],
  "West Boylston": [{ text: "Is the birthplace of Erastus Brigham Bigelow, an inventor and businessman", value: "Erastus Brigham Bigelow" }],
  Stow: [{ text: "Tom Barrasso, a former NHL goaltender, is from here.", value: "Tom Barrasso" }],
  Berkley: [
    { text: "Is the birthplace of Tony Gaffney, a former professional basketball player", value: "Tony Gaffney" },
    { text: "Is the birthplace of C. G. W. French, a jurist and politician", value: "C. G. W. French" },
  ],
  Georgetown: [{ text: "Is the birthplace of Fred Tenney, a baseball player and manager", value: "Fred Tenney" }],
  Hull: [{ text: "Is the birthplace of Joseph P. Kennedy Jr., brother of President John F. Kennedy", value: "Joseph P. Kennedy Jr." }],
  Cheshire: [{ text: "Is the birthplace of Horace Smith, co-founder of Smith & Wesson", value: "Horace Smith" }],
  Ashfield: [
    { text: "Is the birthplace of Alon Bement, an artist, author, and educator", value: "Alon Bement" },
    { text: "Cecil B. DeMille, a film director, is among the notable people associated with this place.", value: "Cecil B. DeMille" },
  ],
  Russell: [{ text: "Is the birthplace of Reuben Atwater Chapman, chief justice of the Massachusetts Supreme Court", value: "Reuben Atwater Chapman" }],
  Becket: [{ text: "Is the birthplace of Joseph Plumb Martin, a Revolutionary War soldier", value: "Joseph Plumb Martin" }],
  Hardwick: [{ text: "Is the birthplace of Adeliza Perry, a Civil War nurse and educator", value: "Adeliza Perry" }],
  Essex: [{ text: "Is the birthplace of Benn Ferriero, an NHL player", value: "Benn Ferriero" }],
  Boxborough: [{ text: "Ted Crowley, an NHL hockey player, grew up here.", value: "Ted Crowley" }],
  Plainfield: [{ text: "Is the birthplace of Charles Dudley Warner, an author and editor of the Hartford Courant", value: "Charles Dudley Warner" }],
  Alford: [{ text: "Is the birthplace of John W. Hulbert, a lawyer and congressman", value: "John W. Hulbert" }],
  Blandford: [{ text: "Is the birthplace of George Ashmun, a U.S. congressman from Massachusetts", value: "George Ashmun" }],
  Upton: [{ text: "Is the birthplace of Samuel Taft, a Revolutionary War soldier who hosted George Washington", value: "Samuel Taft" }],
  Deerfield: [{ text: "Is the birthplace of John Williams, an Episcopal bishop", value: "John Williams" }],
  Sharon: [
    { text: "John Brebbia, an MLB pitcher for the Chicago White Sox, is among the notable people associated with this place.", value: "John Brebbia" },
    { text: "Jake Fishman, an MLB and Team Israel baseball player, is among the notable people associated with this place.", value: "Jake Fishman" },
  ],
  Wellesley: [
    { text: "Nicole Freedman, an Olympic cyclist, is among the notable people associated with this place.", value: "Nicole Freedman" },
    { text: "Nate Freiman, an MLB first baseman, is among the notable people associated with this place.", value: "Nate Freiman" },
  ],
  Belmont: [{ text: "Sebastian Junger, an author and journalist, is among the notable people associated with this place.", value: "Sebastian Junger" }],
  Adams: [{ text: "Stacy Schiff, an author, is among the notable people associated with this place.", value: "Stacy Schiff" }],
  Auburn: [{ text: "Tyler Beede, a baseball pitcher for the Pittsburgh Pirates, is among the notable people associated with this place.", value: "Tyler Beede" }],
  Marshfield: [{ text: "David Warsofsky, an NHL player, is among the notable people associated with this place.", value: "David Warsofsky" }],
  Boxford: [{ text: "Chris Kreider, an NHL player, is among the notable people associated with this place.", value: "Chris Kreider" }],
  Newbury: [{ text: "Andre Dubus III, an author and short story writer, is among the notable people associated with this place.", value: "Andre Dubus III" }],
  Bolton: [
    { text: "Hal Gill, a former NHL player, is among the notable people associated with this place.", value: "Hal Gill" },
    { text: "Heather K. Gerken, a Yale Law School dean, is among the notable people associated with this place.", value: "Heather K. Gerken" },
  ],
  Paxton: [{ text: "David Goodman, a U.S. Army Medal of Honor recipient, is among the notable people associated with this place.", value: "David Goodman" }],
  Provincetown: [{ text: "Barry Clifford, who discovered the Whydah shipwreck, is among the notable people associated with this place.", value: "Barry Clifford" }],
};

// Rev 11: bare-list notable-people associations. These towns' Notable-people
// sections list famous figures with NO origin verb, so we never claim a
// birthplace — only that the person is "among the notable people associated
// with this place" (honest, text-supported). Merged into NOTABLES below so
// the existing push loop picks them up unchanged. One per town.
const NOTABLES_BARE = {
  Dracut: [{ text: "Scott Grimes, an actor, is among the notable people associated with this place.", value: "Scott Grimes" }],
  Norwood: [{ text: "Dicky Barrett, the lead singer of The Mighty Mighty Bosstones, is among the notable people associated with this place.", value: "Dicky Barrett" }],
  Milford: [{ text: "Norm Abram, a carpenter and co-host of This Old House, is among the notable people associated with this place.", value: "Norm Abram" }],
  Agawam: [{ text: "Creighton Abrams, a Vietnam War commander, is among the notable people associated with this place.", value: "Creighton Abrams" }],
  Bourne: [{ text: "Peter Gammons, a sportswriter, is among the notable people associated with this place.", value: "Peter Gammons" }],
  Marblehead: [{ text: "Elbridge Gerry, the fifth Vice President of the United States, is among the notable people associated with this place.", value: "Elbridge Gerry" }],
  Winthrop: [{ text: "Mark Bavaro, a former National Football League player, is among the notable people associated with this place.", value: "Mark Bavaro" }],
  Somerset: [{ text: "Pamela Bustin, a 1996 Olympic field hockey player, is among the notable people associated with this place.", value: "Pamela Bustin" }],
  Bellingham: [{ text: "Geoff Bodine, a NASCAR driver, is among the notable people associated with this place.", value: "Geoff Bodine" }],
  Clinton: [{ text: "Clarence Brown, a film director, is among the notable people associated with this place.", value: "Clarence Brown" }],
  Whitman: [{ text: "Sean Conover, a former defensive end for the St. Louis Rams, is among the notable people associated with this place.", value: "Sean Conover" }],
  Swampscott: [{ text: "Harold Alfond, the founder of Dexter Shoe, is among the notable people associated with this place.", value: "Harold Alfond" }],
  Dennis: [{ text: "Higgins Clark, an author, is among the notable people associated with this place.", value: "Higgins Clark" }],
  Wilbraham: [{ text: "Bill Guerin, a former hockey player and general manager, is among the notable people associated with this place.", value: "Bill Guerin" }],
  Millbury: [{ text: "Ron Darling, a Major League Baseball player, is among the notable people associated with this place.", value: "Ron Darling" }],
  Harwich: [{ text: "Ruby Braff, a jazz trumpeter, is among the notable people associated with this place.", value: "Ruby Braff" }],
  Wrentham: [{ text: "Scott Brown, a former U.S. Senator from Massachusetts, is among the notable people associated with this place.", value: "Scott Brown" }],
  Lunenburg: [{ text: "George S. Boutwell, a former Governor of Massachusetts, is among the notable people associated with this place.", value: "George S. Boutwell" }],
  Holbrook: [{ text: "Andrew Card, a former White House Chief of Staff, is among the notable people associated with this place.", value: "Andrew Card" }],
  Littleton: [{ text: "Steve Carell, an actor, is among the notable people associated with this place.", value: "Steve Carell" }],
  Plainville: [{ text: "Jeff Kinney, an author, is among the notable people associated with this place.", value: "Jeff Kinney" }],
  Middleton: [{ text: "Coco Crisp, a Boston Red Sox outfielder, is among the notable people associated with this place.", value: "Coco Crisp" }],
  Ayer: [{ text: "Bill Aucoin, the band manager of Kiss, is among the notable people associated with this place.", value: "Bill Aucoin" }],
  Hamilton: [{ text: "George S. Patton, a U.S. Army general, is among the notable people associated with this place.", value: "George S. Patton" }],
  Shirley: [{ text: "Benton MacKaye, who proposed the Appalachian Trail, is among the notable people associated with this place.", value: "Benton MacKaye" }],
  "Great Barrington": [{ text: "Karen Allen, an actress known for Raiders of the Lost Ark, is among the notable people associated with this place.", value: "Karen Allen" }],
  Rockport: [{ text: "Paula Cole, a Grammy Award-winning singer, is among the notable people associated with this place.", value: "Paula Cole" }],
  Topsfield: [{ text: "Donna Murphy, a stage and film actress, is among the notable people associated with this place.", value: "Donna Murphy" }],
  Dalton: [{ text: "Dan Duquette, a former Boston Red Sox general manager, is among the notable people associated with this place.", value: "Dan Duquette" }],
  "Manchester-by-the-Sea": [{ text: "Nat Faxon, a comedian and Oscar winner, is among the notable people associated with this place.", value: "Nat Faxon" }],
  "Oak Bluffs": [{ text: "Stephen L. Carter, a Yale Law professor and writer, is among the notable people associated with this place.", value: "Stephen L. Carter" }],
  Carlisle: [{ text: "John Berman, a journalist and CNN anchor, is among the notable people associated with this place.", value: "John Berman" }],
  Wenham: [{ text: "Paul Harding, the Pulitzer Prize-winning author of Tinkers, is among the notable people associated with this place.", value: "Paul Harding" }],
  Tisbury: [{ text: "Katharine Cornell, an actress, is among the notable people associated with this place.", value: "Katharine Cornell" }],
  Wellfleet: [{ text: "Samuel Bellamy, a pirate, is among the notable people associated with this place.", value: "Samuel Bellamy" }],
  "West Tisbury": [{ text: "John Belushi, a comedian and actor, is among the notable people associated with this place.", value: "John Belushi" }],
  Truro: [{ text: "Edward Hopper, an artist, is among the notable people associated with this place.", value: "Edward Hopper" }],
  "East Brookfield": [{ text: "Connie Mack, a baseball player, manager, and long-time owner, is among the notable people associated with this place.", value: "Connie Mack" }],
  Conway: [{ text: "Jack Chesbro, a Hall of Fame pitcher, is among the notable people associated with this place.", value: "Jack Chesbro" }],
  Gill: [{ text: "Bryan Callen, a stand-up comedian and actor, is among the notable people associated with this place.", value: "Bryan Callen" }],
  Richmond: [{ text: "Deval Patrick, a former governor of Massachusetts, is among the notable people associated with this place.", value: "Deval Patrick" }],
  Sandisfield: [{ text: "Simon Winchester, a British author and journalist, is among the notable people associated with this place.", value: "Simon Winchester" }],
  Cummington: [{ text: "William Cullen Bryant, a poet, is among the notable people associated with this place.", value: "William Cullen Bryant" }],
  Washington: [{ text: "James Taylor, a singer-songwriter, is among the notable people associated with this place.", value: "James Taylor" }],
  Tyringham: [{ text: "Grover Cleveland, a U.S. President, is among the notable people associated with this place.", value: "Grover Cleveland" }],
  Middlefield: [{ text: "Elijah Churchill, a Revolutionary War hero, is among the notable people associated with this place.", value: "Elijah Churchill" }],
};
for (const [k, v] of Object.entries(NOTABLES_BARE)) {
  (NOTABLES[k] = NOTABLES[k] || []).push(...v);
}

// Rev 12: hand-curated "essence" one-liners for the driest towns — each a
// single evocative hook grounded in the article's lead/History prose, phrased
// so the text never contains the town's own name. Keyed by town name.
const ESSENCES = {
  Framingham: { text: "The area's first European settler, John Stone, established a farm on the Sudbury River in 1647.", value: "John Stone" },
  Braintree: { text: "Several present-day municipalities were carved out of this town's original territory.", value: "town splits" },
  Andover: { text: "Early settlers here purchased land from a sachem for six pounds of currency and a coat.", value: "land purchase" },
  Falmouth: { text: "This town hosts the ferry terminal to Martha's Vineyard.", value: "Vineyard ferry" },
  "North Attleborough": { text: "A French settler established a brass forge here around 1780, launching the local industrial era.", value: "brass forge" },
  Wareham: { text: "This town is home to the oldest nail manufacturer in the United States.", value: "Tremont Nail" },
  Winchester: { text: "This is one of the wealthiest municipalities in Massachusetts.", value: "wealthy" },
  Ludlow: { text: "This town began as Stony Hill Parish before incorporating separately in 1774.", value: "Stony Hill Parish" },
  Holden: { text: "Founded on All Hallows' Eve in 1741, its town common was donated by John Hancock.", value: "John Hancock" },
  Sudbury: { text: "This town contributed the most militia during King Philip's War.", value: "King Philip's War" },
  Hopkinton: { text: "This town is the starting point of the Boston Marathon.", value: "Boston Marathon" },
  Webster: { text: "Textile pioneer Samuel Slater founded this town and built mills here.", value: "Samuel Slater" },
  Swansea: { text: "In 1667, a Baptist church fleeing religious intolerance relocated here.", value: "Baptist church" },
  Westport: { text: "This was the westernmost port in the early Massachusetts Bay Colony.", value: "westernmost port" },
  Duxbury: { text: "This town may be named after Myles Standish's ancestral home in England.", value: "Myles Standish" },
  Longmeadow: { text: "Princeton University's neo-Gothic library is made of brownstone quarried here.", value: "brownstone" },
  Raynham: { text: "This town was founded by the first woman to found a town in America.", value: "Elizabeth Pole" },
  Uxbridge: { text: "The uncle of President John Adams was the first local minister of the Great Awakening.", value: "John Adams uncle" },
  Wayland: { text: "The public library here is arguably the first free public library in the state.", value: "first free library" },
  Kingston: { text: "One of the oldest houses in Massachusetts stands here.", value: "oldest house" },
  Rehoboth: { text: "This rural community preserves 53 historic sites.", value: "53 historic sites" },
  Carver: { text: "This town is named for the first governor of Plymouth Colony.", value: "John Carver" },
  Leicester: { text: "Before colonization, the Nipmuc people knew this area as Towtaid.", value: "Towtaid" },
  Brewster: { text: "This town is named after a Mayflower Pilgrim elder.", value: "Mayflower elder" },
  Ware: { text: "This area was once called 'Manor of Peace'.", value: "Manor of Peace" },
  Salisbury: { text: "This beach town was laid out defensively, with a garrison house and night watch.", value: "defensive layout" },
  Southwick: { text: "Early settlers nicknamed this area 'Poverty Plains' because the land seemed infertile.", value: "Poverty Plains" },
  Blackstone: { text: "Named after William Blaxton, the first European settler of Boston and Rhode Island.", value: "William Blaxton" },
  Freetown: { text: "This land was purchased from the Wampanoag for 20 coats, 2 rugs, and two yards of broadcloth.", value: "Wampanoag purchase" },
  Townsend: { text: "Named after Charles Townshend, an English statesman who opposed the Tories.", value: "Charles Townshend" },
  Lancaster: { text: "Incorporated in 1653, this is the oldest town in Worcester County.", value: "oldest Worcester County town" },
  Cohasset: { text: "This town's name comes from the Massachusett word 'Conahasset'.", value: "Conahasset" },
  Monson: { text: "This was the site of the first house built between Springfield and Brookfield.", value: "first house" },
  Harvard: { text: "The land here was purchased from Nashaway sachems Sholan and his nephew Tahanto.", value: "Sholan and Tahanto" },
  Orleans: { text: "This town was named in honor of France's support during the American Revolution.", value: "French alliance" },
  Mendon: { text: "This town is part of the Blackstone River Valley, an early center of the Industrial Revolution.", value: "Industrial Revolution corridor" },
  Rowley: { text: "This town was first known as Rogers Plantation.", value: "Rogers Plantation" },
  Hopedale: { text: "This town originated as a Christian utopian community.", value: "utopian community" },
  Eastham: { text: "This was the site of the Pilgrims' first encounter with the Nauset people.", value: "First Encounter Beach" },
  Barre: { text: "This town was incorporated as Hutchinson in 1774 before taking its current name.", value: "Hutchinson" },
  Marion: { text: "This coastal town was once known for its many sea captains and sailors.", value: "sea captains" },
  Hadley: { text: "Before it was renamed, this area was known as Norwottuck.", value: "Norwottuck" },
  Warren: { text: "Named for a Revolutionary War general who fell at Bunker Hill.", value: "Bunker Hill general" },
  Avon: { text: "This land was once part of the largest town in New England.", value: "Dorchester New Grant" },
  Hubbardston: { text: "A colonial official promised to supply the glass for this town's meetinghouse.", value: "meetinghouse glass" },
  Ashby: { text: "This is the least populous municipality in Middlesex County.", value: "least populous Middlesex" },
  Berlin: { text: "This town is named for a German city but stresses the first syllable.", value: "pronunciation" },
  Plympton: { text: "Deborah Sampson, who fought in the Revolution disguised as a man, was born here.", value: "Deborah Sampson" },
  Northfield: { text: "Before colonization, this area was home to the Nashaway Nipmuc and Sokoki Abenaki.", value: "Nashaway and Sokoki" },
  Holland: { text: "This town is named for a British statesman who backed American independence.", value: "Lord Holland" },
  Hinsdale: { text: "This town was first incorporated under the name Partridgefield.", value: "Partridgefield" },
  Shelburne: { text: "This town honors an Irish-born British politician who became prime minister.", value: "Prime Minister namesake" },
  Leverett: { text: "The New England Peace Pagoda, a Buddhist stupa, stands in this town.", value: "Peace Pagoda" },
  Oakham: { text: "One village here developed around a natural iron spring.", value: "Coldbrook iron spring" },
  Buckland: { text: "Mary Lyon, founder of Mount Holyoke, was born in this town.", value: "Mary Lyon" },
  Shutesbury: { text: "This town was once known as 'Road Town' before taking its current name.", value: "Road Town" },
  Erving: { text: "This town was nearly the last unincorporated land in Massachusetts.", value: "last unincorporated" },
  Lee: { text: "Before it was renamed, the area here was known as Dodgetown.", value: "Dodgetown" },
  Hampden: { text: "This area was once known as Springfield Mountain.", value: "Springfield Mountain" },
  Westhampton: { text: "The first minister here was the brother of American spy Nathan Hale.", value: "Nathan Hale brother" },
  Colrain: { text: "For over a century, official maps spelled this town's name with an extra 'e'.", value: "extra-e spelling" },
  Granville: { text: "A famous resident, Oliver Phelps, purchased 6 million acres in western New York.", value: "Oliver Phelps" },
  Egremont: { text: "This town was first settled in 1722 by Dutch settlers from New York.", value: "Dutch settlers" },
  Chester: { text: "This town was first incorporated under the name Murrayfield.", value: "Murrayfield" },
  Chilmark: { text: "This was the first town to separate from the island's two original towns.", value: "first separate town" },
  Petersham: { text: "This town was the site of the second battle of Shays' Rebellion.", value: "Shays' Rebellion battle" },
  Monterey: { text: "This town was named to commemorate a battle in the Mexican-American War.", value: "Mexican-American War namesake" },
  "New Braintree": { text: "People lived here for at least 9,000 years before European settlement.", value: "9,000 years" },
  Windsor: { text: "This town was first named 'Gageborough' for a British general, then renamed.", value: "Gageborough" },
  Montgomery: { text: "This town honors a general who fell trying to capture Quebec City.", value: "General Richard Montgomery" },
  Warwick: { text: "This area was initially called 'Gardner's Canada'.", value: "Gardner's Canada" },
  Hancock: { text: "This town's Shaker Village is famous for its Round Stone Barn.", value: "Shaker Round Barn" },
  Leyden: { text: "This town is named for the Dutch city where the Pilgrims found refuge.", value: "Leiden Pilgrim refuge" },
  Heath: { text: "A Pre-Columbian stone circle, Burnt Hill, stands in this town.", value: "Burnt Hill Stone Circle" },
  Savoy: { text: "This town was originally called 'New Seconk' by its settlers.", value: "New Seconk" },
  Tolland: { text: "This is the smallest town in Hampden County by population.", value: "smallest Hampden County" },
  Aquinnah: { text: "From 1870 to 1997, this town was incorporated as Gay Head.", value: "Gay Head" },
  Rowe: { text: "This town was once named 'Myrifield', from the Greek word for 'thousand'.", value: "Myrifield" },
  Hawley: { text: "This town was called the 'Hatfield Reserve' before its 1792 incorporation.", value: "Hatfield Reserve" },
  "New Ashford": { text: "For a few years after 1916, this town cast the first vote in US presidential elections.", value: "first presidential vote" },
  Monroe: { text: "This is the second-smallest town by population in Massachusetts.", value: "second-smallest in Commonwealth" },
  Gosnold: { text: "This is the least populous town in Massachusetts.", value: "least populous in Massachusetts" },
};

// Rev 2 (playtest): the `official` (city/town) and `gov` clue types were
// removed — both read as arbitrary trivia. Every town lost exactly those
// two clues, so the floor drops 6 → 4: the three remaining guaranteed list
// facts (county, established, population) plus ≥1 article-derived clue.
// Gate history: article-clue gate lowered 2 → 1 after the full-corpus run
// (settle=incorporate dedupes or a missing Elevation row leave some towns
// with one article clue); excluding them would drop expected names
// (Hopkinton, Provincetown, Wellfleet, …) from the pool. Towns with no
// *distinguishing* clue are flagged `weak` instead, so the round sampler
// can cap how many weak towns appear per game.
// Rev 4: the settled/incorporated merge removes one clue from every town
// with distinct years; the floor towns (Hopkinton, Great Barrington,
// Provincetown, …) drop to 3 clues and must stay playable.
const MIN_CLUES = 3;
const MIN_ARTICLE_CLUES = 1;
// Clues that actually distinguish a town from its county/tier neighbors.
const SPECIFIC_TYPES = new Set(["countySeat", "demonym", "namedFor", "etymology", "firsts", "college", "nickname", "motto", "popCulture", "homeOf", "birthplace", "superlative", "landmark", "notable", "essence"]);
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
  // (Rev 2: the city/town `official` and `gov` clues were removed after
  // playtest — arbitrary trivia. The city/town class still shapes decoys
  // via the town record's `type` field, invisibly.)
  add("county", `Sits in ${muni.county} County, in ${REGION[muni.county] || muni.county}.`, muni.county);

  // --- article-derived facts ---
  const ib = rec.infobox;
  // Settled year (infobox) vs. established year (list): two distinct facts
  // when they differ; skip "settled" when redundant.
  const settledYear = firstYear(infoboxValue(ib, /^settled/i));
  const estYear = Number(muni.established);
  // Rev 4 (playtest): settled + incorporated share ONE clue.
  const mergedYear = settledYear && settledYear !== estYear ? `${settledYear}-${estYear}` : null;
  // The list's "Year established" is usually the town-incorporation year;
  // phrase it precisely when the infobox agrees.
  const incYear = firstYear(infoboxValue(ib, /^incorporated/i));
  if (mergedYear) {
    const verb = incYear === estYear ? "incorporated" : "established";
    add("established", `First settled in ${settledYear}; ${verb} in ${estYear}.`, mergedYear);
  } else if (incYear === estYear) add("established", `Incorporated in ${estYear}.`, estYear);
  else add("established", `Established in ${estYear}.`, estYear);
  const apop = approxPop(muni.pop2020);
  add("population", `Around ${apop.toLocaleString("en-US")} people call this place home.`, apop);
  // Rev 8: census demographics from the Demographics section (mixed ACS
  // vintages — the "about" wording carries it; family-income rows rejected).
  const secText = (rec.lead || []).join(" ") + " " + Object.values(rec.sections || {}).join(" ");
  const ageM = secText.match(/median age([^.\n]{0,25}?)(\d{2})/i);
  if (ageM && !/famil/i.test(ageM[1])) {
    const a = Number(ageM[2]);
    if (a >= 20 && a <= 65) add("age", `The median resident is about ${a} years old.`, a);
  }
  const incM = secText.match(/median (?:household )?income([^.\n]{0,60}?)\$([\d,]{5,})/i);
  if (incM && !/famil/i.test(incM[1])) {
    const v = Number(incM[2].replace(/,/g, ""));
    if (v >= 25000 && v <= 250000) {
      const rounded = Math.round(v / 1000) * 1000;
      add("income", `Median household income is about $${(rounded / 1000).toFixed(0)},000.`, rounded);
    }
  }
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
  // Birthplace: three capture strategies, first match wins (all flagged).
  let birth = grabLead(/\bis (?:the |also )?birthplace of ([^.!,;]{3,60})/, /\bis (?:the |also )?birthplace of ([^!,;]{3,60})/);
  if (!birth) {
    // known-as: 'known as the "Birthplace of Volleyball"' (Holyoke)
    const ka = lead.match(/(?:known as|referred to as|billed as)\s+(?:the\s+)?["']?Birthplace of ([^"'.,;]{3,50})/i);
    if (ka) birth = clean(ka[1]);
  }
  if (!birth) {
    // reverse: 'Lucy Stone was born in West Brookfield' — anchored to this
    // town's name so "born in France"-style sentences can't fire.
    const esc = muni.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
    const rev = lead.match(new RegExp("([A-Z][A-Za-z'.-]+(?:\\s+[A-Z][A-Za-z'.-]+){0,3})[\\s,]+(?:was\\s+|were\\s+)?born in\\s+" + esc + "\\b"));
    if (rev) birth = clean(rev[1]);
  }
  if (birth) add("birthplace", `Is the birthplace of ${birth}.`, birth);
  else {
    // Hand-verified extras the lead regexes don't catch. Pushed directly
    // with review:false — hand-curated, not a regex capture.
    const bx = BIRTHPLACE_EXTRA[rec.page];
    if (bx && bx.text.length <= MAX_CLUE_LEN) {
      clues.push({ type: "birthplace", text: clean(bx.text), value: String(bx.value).toLowerCase(), review: false });
    }
  }

  // Rev 8: curated NRHP landmark (one per town, hand-picked; the rev-6 name
  // filter re-checks the text downstream).
  const lm = LANDMARKS[rec.page];
  if (lm) {
    const ltext = typeof lm === "string" ? `${lm} is listed on the National Register of Historic Places.` : lm.text;
    const lvalue = typeof lm === "string" ? lm : lm.value;
    if (ltext.length <= MAX_CLUE_LEN) {
      clues.push({ type: "landmark", text: clean(ltext), value: String(lvalue).toLowerCase(), review: false });
    }
  }

  // Rev 12: hand-curated essence one-liners for the driest towns. Map-based
  // guard (order-independent): only fire when the town has no notable clue.
  const es = ESSENCES[muni.name];
  if (es && !NOTABLES[muni.name] && es.text.length <= MAX_CLUE_LEN) {
    clues.push({ type: "essence", text: clean(es.text), value: String(es.value).toLowerCase(), review: false });
  }

  // Rev 10: curated notable-people clues (hand-picked from the article's
  // "Notable people" section; the rev-6 name filter re-checks the text
  // downstream).
  const nb = NOTABLES[muni.name];
  if (nb) {
    for (const n of nb) {
      if (n.text.length <= MAX_CLUE_LEN) {
        clues.push({ type: "notable", text: clean(n.text), value: String(n.value).toLowerCase(), review: false });
      }
    }
  }

  // --- rev-3: "firsts" and "site of" claims in the lead (review-flagged).
  // One clue per town, site-of preferred: when both shapes fire, the site
  // claim is the more specific one (and the pair would read redundant).
  const oneOfCap = grabLead(/\bone of the first ([^.!,;]{3,70})/, /\bone of the first ([^!,;]{3,70})/);
  const firstCap = oneOfCap ? null : grabLead(/\bthe first ([^.!,;]{3,70})/, /\bthe first ([^!,;]{3,70})/);
  let firstsText = null;
  let firstsVal = null;
  if (oneOfCap) { firstsText = `Was one of the first ${oneOfCap}.`; firstsVal = oneOfCap; }
  else if (firstCap) { firstsText = `Home to the first ${firstCap}.`; firstsVal = firstCap; }
  const siteCap = grabLead(/\bthe site of ([^.!,;]{3,70})/, /\bthe site of ([^!,;]{3,70})/);
  if (siteCap) add("firsts", `Is the site of ${siteCap}.`, siteCap);
  else if (firstsText) add("firsts", firstsText, firstsVal);

  // --- rev-3: college/university named in the lead (review-flagged) ---
  const colM = lead.match(/\b([A-Z][A-Za-z'.&]*(?:\s+[A-Z][A-Za-z'.&]*){0,2}\s+(?:College|University|Academy))\b/);
  if (colM) {
    const col = clean(colM[1]);
    const homeLc = (home || "").toLowerCase();
    const colLc = col.toLowerCase();
    // Skip when the homeOf capture already covers the same institution
    // (e.g. Williamstown / Williams College).
    const dupOfHome = homeLc && (homeLc.includes(colLc) || colLc.includes(homeLc));
    if (!dupOfHome && col.length <= 50) add("college", `Home to ${col}.`, col);
  }

  // --- rev-3: curated maps (hand-reviewed; see map comments above) ---
  const etym = ETYMOLOGY[rec.page];
  if (etym) add("etymology", etym.text, etym.value);
  const pc = POP_CULTURE[rec.page];
  if (pc) add("popCulture", pc.text, pc.value);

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
      if (typeof fix === "object") {
        c.text = clean(fix.text);
        c.value = String(fix.value != null ? fix.value : fix.text).toLowerCase();
      } else {
        c.value = fix.toLowerCase();
        if (c.type === "demonym") c.text = clean(`People from here are called ${fix}.`);
        else if (c.type === "nickname") c.text = clean(`Locals know it as “${fix}”.`);
        else if (c.type === "motto") c.text = clean(`Its motto is “${fix}”.`);
      }
    }
    out.push(c);
  }
  return out;
}

// --- rev-3: elevation superlatives, computed across the whole corpus ---
// (The infobox "Highest elevation" row exists for only 4 towns, so the
// superlative is derived from the plain Elevation rows instead.)
const elevOf = new Map();
for (const muni of MUNIS) {
  const rec = raw.find((r) => r.page === muni.page);
  if (!rec) continue;
  const m = (infoboxValue(rec.infobox, /^elevation/i) || "").match(/([\d,]+)\s*(?:ft|feet)\b/i);
  if (m) elevOf.set(muni.page, parseInt(m[1].replace(/,/g, ""), 10));
}
const elevVals = [...elevOf.values()];
const maxElev = Math.max(...elevVals);
const minElev = Math.min(...elevVals);
const maxTies = elevVals.filter((v) => v === maxElev).length;
const minTies = elevVals.filter((v) => v === minElev).length;

// ------------------------------------------------------------------ run
const included = [];
const excluded = [];
const typeCounts = {};
const reviewCounts = {};
const nameDrops = [];
let censoredApplied = 0;
let frontLoads = 0;

for (const muni of MUNIS) {
  const rec = raw.find((r) => r.page === muni.page);
  if (!rec) { excluded.push({ name: muni.name, why: "no article fetched" }); continue; }
  let clues = applyReview(buildClues(muni, rec), muni.page);
  // Rev 9: when the town name is incidental to a clue (a place-origin
  // namesake, a landmark named inside its own descriptor), a hand-written
  // rewrite keeps the clue alive; the filter below re-checks it.
  const cen = CENSORS[muni.name];
  if (cen) for (const c of clues) if (cen[c.type]) { c.text = clean(cen[c.type]); c.review = false; censoredApplied++; }
  // Rev 6 (playtest): a clue containing the town's own name gives the
  // answer away for free — drop it. The pattern is word-initial, so it
  // also catches plurals and embedded demonyms ("Bedfordians");
  // conservative over-drops are fine, under-drops leak the answer.
  const nameRe = new RegExp(
    "\\b" + muni.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+") + "\\w*",
    "i"
  );
  const keptClues = [];
  for (const c of clues) {
    if (nameRe.test(c.text)) nameDrops.push(`${muni.name}: [${c.type}] ${c.text}`);
    else keptClues.push(c);
  }
  clues = keptClues;
  // Rev 7: 2024 presidential vote share — universal, interesting, and
  // never contains the town's name ("this town"/"this city" phrasing).
  const pol = POLITICS[muni.page];
  if (pol) {
    const place = /city/i.test(muni.type) ? "city" : "town";
    const tie = Math.abs(pol.d - pol.r) <= 2;
    clues.push({
      type: "politics",
      text: clean(
        tie
          ? `In the 2024 presidential election, this ${place} was essentially tied — roughly ${pol.d}% Democratic and ${pol.r}% Republican.`
          : `In the 2024 presidential election, this ${place} voted roughly ${pol.d}% Democratic and ${pol.r}% Republican.`
      ),
      value: `${pol.d}-${pol.r}`,
      review: false,
    });
  }
  // rev-3 superlatives (computed corpus-wide; not review-flagged).
  const elev = elevOf.get(muni.page);
  let superAdded = false;
  if (maxTies === 1 && elev === maxElev) {
    clues.push({ type: "superlative", text: clean("Sits at the highest elevation of any municipality in Massachusetts."), value: "highest", review: false });
    superAdded = true;
  } else if (minTies === 1 && elev === minElev) {
    clues.push({ type: "superlative", text: clean("Sits at the lowest elevation of any municipality in Massachusetts."), value: "lowest", review: false });
    superAdded = true;
  }
  clues.sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type)); // rev 7: always re-sort — the politics clue is appended after buildClues' internal sort
  // Rev 7: pull the most evocative specific clue up to slot 3 — right after
  // county + politics — so the interesting clue arrives before the dry rungs.
  for (const t of FRONTLOAD_PRIORITY) {
    const i = clues.findIndex((c) => c.type === t);
    if (i > 2) {
      const [c] = clues.splice(i, 1);
      clues.splice(2, 0, c);
      frontLoads++;
      break;
    }
  }
  const articleClues = clues.filter((c) => ARTICLE_TYPES.has(c.type));
  if (clues.length < MIN_CLUES) { excluded.push({ name: muni.name, why: `only ${clues.length} clues` }); continue; }
  if (articleClues.length < MIN_ARTICLE_CLUES) { excluded.push({ name: muni.name, why: `only ${articleClues.length} article-derived clues` }); continue; }
  included.push({
    page: muni.page,
    name: muni.name,
    county: muni.county,
    region: REGION[muni.county],
    // Rev 6: Boston is the only "City (capital)"; the decoy picker pairs
    // same-class, so it could never find a decoy — normalize to "City".
    type: muni.type === "City (capital)" ? "City" : muni.type,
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
report.push(`\nName-in-clue drops (rev 6): ${nameDrops.length}`);
report.push(`Censored rewrites (rev 9): ${censoredApplied} clues applied`);
for (const d of nameDrops) report.push("  " + d);
report.push(`\nPolitics clue (rev 7): ${included.filter((t) => t.clues.some((c) => c.type === "politics")).length} / ${included.length} towns`);
report.push(`Front-loaded best specific clue to slot 3 (rev 7): ${frontLoads} towns`);
report.push(`Age clue (rev 8): ${included.filter((t) => t.clues.some((c) => c.type === "age")).length} / ${included.length} towns`);
report.push(`Income clue (rev 8): ${included.filter((t) => t.clues.some((c) => c.type === "income")).length} / ${included.length} towns`);
report.push(`Landmark clue (rev 8): ${included.filter((t) => t.clues.some((c) => c.type === "landmark")).length} / ${included.length} towns`);
const notableTowns = included.filter((t) => t.clues.some((c) => c.type === "notable"));
report.push(`Notable-people clues (rev 10–11): ${notableTowns.length} / ${included.length} towns`);
report.push("  " + notableTowns.map((t) => t.name).join(", "));
const essenceTowns = included.filter((t) => t.clues.some((c) => c.type === "essence"));
report.push(`Essence one-liners (rev 12): ${essenceTowns.length} / ${included.length} towns`);
report.push("  " + essenceTowns.map((t) => t.name).join(", "));

report.push("\nSample towns:");
const samples = ["Boston", "Worcester", "Lenox", "Nantucket", "Northampton", "Everett"].map((n) => included.find((t) => t.name === n)).filter(Boolean);
for (const t of samples) {
  report.push(`\n--- ${t.name} (${t.county} County, pop ${t.pop2020}) ---`);
  for (const c of t.clues) report.push(`  [${c.type}${c.review ? ",REVIEW" : ""}] ${c.text}`);
}
writeFileSync(new URL("./curate-report.txt", import.meta.url), report.join("\n") + "\n");
console.log(report.join("\n"));