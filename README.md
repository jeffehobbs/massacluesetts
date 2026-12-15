# Massacluesetts

**[Play it →](https://jeffehobbs.github.io/massacluesetts/)**

A Wikipedia guessing game: three Massachusetts towns, one at a time, and a
stream of clues about the real one. Guess which town it is — the sooner you
guess, the more you score. Ten rounds per game, 50 points max.

Inspired by [Personal Life](https://jeffehobbs.github.io/personal-life/).
The full design proposal — with every number measured against an actual
crawl of all 351 municipality articles — lives in [PROPOSAL.md](PROPOSAL.md).

## How to play

- Each round streams facts about one of the state's 351 municipalities,
  generic → specific: city/town, county, government form (74% of MA towns
  run open town meetings!), settlement and incorporation years, population
  tier, elevation, county seat, demonym, namesake, nickname, motto, and
  "is home to" landmarks.
- Press **1**, **2** or **3** (or click) at any point to lock in an answer.
- Answering after the first clue is worth **5 points**, dropping by one per
  clue shown, floor **1**. Let all clues appear without answering: **0**.
- **Timerless mode** shows all of a town's clues at once, scrambled — no
  timers, every correct answer worth 5.

## PWA / offline

Installable service-worker PWA. The entire clue set ships in `data.js`
(~470 KB), so after the first load the game works fully offline — no API
calls, no tracking, no accounts. High score and mute preference live in
`localStorage`.

## Running locally

Any static server works (a service worker needs `http://`, not `file://`):

```sh
python3 -m http.server 8000
# → http://localhost:8000/
```

## Data pipeline

Everything is reproducible from the repo, no API keys needed:

1. `municipalities.json` — the 351 municipalities (name, type, county,
   government, 2020 population, established year, county-seat flag) parsed
   from Wikipedia's *List of municipalities in Massachusetts*
   (`muni-list.html` via `extract-list.mjs`).
2. `raw-towns.json` — per-town article fetches: infobox rows, lead
   paragraphs, section texts (`fetch-towns.mjs`; 2.5–4 s delays, 429
   backoff, resumable).
3. `data.js` — the curated clue set the game loads (`curate-towns.mjs`).
   Includes the documented human review pass: `REVIEW_DROP` / `REVIEW_FIX`
   tables at the top of the script record every judgment call.
4. `sample-rounds.mjs` — the round/decoy prototype used to validate the
   proposal; `node sample-rounds.mjs --game` prints a sample game.

Regenerate the game data with `node curate-towns.mjs` after any change.

## License & attribution

Town facts are derived from Wikipedia articles by their contributors and
are licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
Code in this repo is MIT. Not affiliated with the Wikimedia Foundation or
the Commonwealth of Massachusetts.