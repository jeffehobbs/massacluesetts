/* Massacluesetts — game logic. Data comes from data.js (window.TOWN_QUIZ_DATA).
   Round construction is a browser port of sample-rounds.mjs (design: PROPOSAL.md
   §4–§5); the rest mirrors the Personal Life engine. */
(() => {
  const ROUNDS = 10;
  const FIRST_DELAY = 1200;   // ms before first clue
  const CLUE_GAP = 4000;      // ms between clues
  const GRACE_MS = 9000;      // after last clue, time left to answer

  const $ = (id) => document.getElementById(id);
  const el = {
    start: $("screen-start"), game: $("screen-game"), end: $("screen-end"),
    round: $("hud-round"), points: $("hud-points"), title: $("article-title"),
    meta: $("roundmeta"),
    clues: $("clues"), answers: $("answers"), feedback: $("feedback"),
    countdown: $("countdown"), startHigh: $("start-highscore"), mapbox: $("mapbox"),
    endLead: $("end-lead"), endScore: $("end-score"), endRank: $("end-rank"),
    endBest: $("end-best"), endHigh: $("end-highscore"),
  };

  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pointsFor = (shown) => Math.max(1, 6 - shown);
  // encodeURI, not encodeURIComponent: page names contain commas
  // ("Lenox,_Massachusetts") that must survive in the URL. Boston's page is
  // plain "Boston" (its article has no ",_Massachusetts" suffix).
  const wikiUrl = (page) => "https://en.wikipedia.org/wiki/" + encodeURI(page.replace(/ /g, "_"));
  const highScore = () => Number(localStorage.getItem("massacluesettsHigh") || 0);
  const setHigh = (v) => localStorage.setItem("massacluesettsHigh", String(v));

  const RANKS = [
    [45, "Excellent"],
    [35, "Very Good"],
    [25, "Good"],
    [15, "Fair"],
    [0, "Needs Work"],
  ];

  /* ---- round construction (port of sample-rounds.mjs) ---- */

  // Early clues should AGREE with the decoys (no free 5-point guesses);
  // late specific clues should DIVERGE (the round resolves on them).
  const EARLY = new Set(["county", "established", "population", "elevation"]);

  const differsOn = (a, b) => {
    const bv = new Map(b.clues.map((c) => [c.type, c.value]));
    return a.clues.length - a.clues.filter((c) => bv.get(c.type) === c.value).length;
  };

  function pickDecoys(answer, pool, used) {
    const av = new Map(answer.clues.map((c) => [c.type, c.value]));
    const candidates = pool
      .filter((t) => t.page !== answer.page && !used.has(t.page))
      // Same city/town class keeps the option set coherent. Invisible
      // plausibility pairing — the city/town clue itself was removed
      // after playtest (it read as arbitrary).
      .filter((t) => t.type === answer.type)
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

  // Build a full 10-round game: ≤3 rounds per county, ≥3 population tiers,
  // ≤4 weak towns (no distinguishing clue). Relaxation levels kick in only
  // if the strict build can't fill the board (never observed on 351 towns).
  function buildGame(towns) {
    const rounds = [];
    const used = new Set();
    const countyCount = {};
    const tiersSeen = new Set();
    let weakCount = 0;
    const MAX_WEAK = 4;
    const pool = shuffle(towns.slice());
    const makeAccept = (relax) => (a) => {
      if (rounds.length >= ROUNDS) return false;
      if (used.has(a.page)) return false;
      if (relax < 2 && (countyCount[a.county] || 0) >= 3) return false;
      if (relax < 1 && a.weak && weakCount >= MAX_WEAK) return false;
      const decoys = pickDecoys(a, towns.filter((t) => !used.has(t.page)), used);
      if (decoys.length < 2) return false;
      used.add(a.page);
      decoys.forEach((d) => used.add(d.page));
      countyCount[a.county] = (countyCount[a.county] || 0) + 1;
      if (a.weak) weakCount++;
      tiersSeen.add(a.popTier);
      rounds.push({ answer: a, options: shuffle([a, ...decoys]) });
      return true;
    };
    for (const relax of [0, 1, 2]) {
      const accept = makeAccept(relax);
      // Pass 1: guarantee >= 3 population tiers while slots allow.
      for (const a of pool) {
        if (rounds.length >= ROUNDS || tiersSeen.size >= 3) break;
        if (!tiersSeen.has(a.popTier)) accept(a);
      }
      // Pass 2: fill remaining slots.
      for (const a of pool) { if (rounds.length >= ROUNDS) break; accept(a); }
      if (rounds.length >= ROUNDS) {
        if (relax > 0) console.warn(`buildGame: filled board with relax=${relax}`);
        break;
      }
    }
    return rounds;
  }

  /* ---- game flow ---- */

  let mode = "timed"; // "timed" or "timerless"
  let rounds = [], roundIdx = 0, score = 0;
  let current = null, options = [], shown = 0, answered = false;
  let timers = [];

  const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); return t; };
  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };

  function showScreen(name) {
    el.start.classList.toggle("hidden", name !== "start");
    el.game.classList.toggle("hidden", name !== "game");
    el.end.classList.toggle("hidden", name !== "end");
  }

  function updateHud(bump) {
    el.round.textContent = roundIdx + 1;
    el.points.textContent = score + " pts";
    if (bump) { el.points.classList.remove("bump"); void el.points.offsetWidth; el.points.classList.add("bump"); }
  }

  function startGame(m) {
    if (m === "timed" || m === "timerless") mode = m;
    const data = (window.TOWN_QUIZ_DATA || []).filter((t) => t.clues && t.clues.length >= 6);
    if (data.length < 30) { alert("Not enough quiz data loaded (check data.js)."); return; }
    rounds = buildGame(data);
    if (rounds.length < ROUNDS) { alert("Could not build a full game from the data (check data.js)."); return; }
    roundIdx = 0; score = 0;
    showScreen("game");
    startRound();
  }

  function addClueNode(text) {
    const node = document.createElement("h3");
    node.className = "clue fadein";
    node.textContent = text;
    el.clues.appendChild(node);
  }

  function startRound() {
    clearTimers();
    play("roundStart");
    answered = false; shown = 0;
    const r = rounds[roundIdx];
    current = r.answer;
    options = r.options;
    updateHud(false);
    el.title.textContent = "???";
    el.clues.innerHTML = "";
    el.mapbox.innerHTML = "";
    el.mapbox.classList.add("hidden");
    el.feedback.innerHTML = "";
    el.countdown.classList.add("hidden");
    if (mode === "timerless") {
      // All clues at once, shuffled — no timers anywhere in this mode.
      shown = current.clues.length;
      for (const c of shuffle(current.clues.slice())) addClueNode(c.text);
      renderOptions();
      updateMeta();
      return;
    }
    renderOptions();
    updateMeta();
    later(revealNextClue, FIRST_DELAY);
  }

  function renderOptions() {
    el.answers.innerHTML = "";
    options.forEach((opt, i) => {
      const b = document.createElement("button");
      b.innerHTML = `<span class="key">${i + 1}</span>${opt.name}`;
      b.disabled = shown === 0;
      b.addEventListener("click", () => choose(i));
      el.answers.appendChild(b);
    });
  }

  function enableOptions() {
    [...el.answers.children].forEach((b) => { b.disabled = false; });
  }

  function updateMeta() {
    const total = current.clues.length;
    if (mode === "timerless") {
      el.meta.innerHTML =
        `All <strong>${total}</strong> clue${total === 1 ? "" : "s"} for this town, scrambled. ` +
        `Every correct answer is worth <strong>5</strong> pts.`;
      return;
    }
    const potential = shown === 0 ? null : pointsFor(shown);
    el.meta.innerHTML =
      `This town has <strong>${total}</strong> clue${total === 1 ? "" : "s"}. ` +
      (potential === null
        ? "The first clue is worth <strong>5</strong> pts."
        : `Answering now is worth <strong>${potential}</strong> pt${potential === 1 ? "" : "s"}.`);
  }

  function revealNextClue() {
    if (answered) return;
    const c = current.clues[shown];
    if (c === undefined) return; // safety
    shown++;
    addClueNode(c.text);
    enableOptions();
    updateMeta();
    if (shown < current.clues.length) {
      later(revealNextClue, CLUE_GAP);
    } else {
      startGrace();
    }
  }

  function startGrace() {
    let left = Math.ceil(GRACE_MS / 1000);
    el.countdown.classList.remove("hidden");
    const tick = () => {
      if (answered) return;
      el.countdown.textContent = `That's the last clue — answer for ${pointsFor(shown)} pt${pointsFor(shown) === 1 ? "" : "s"}: ${left}s`;
      if (left <= 0) { reveal(false, null); return; }
      left--;
      later(tick, 1000);
    };
    tick();
  }

  function choose(i) {
    if (answered || el.answers.children[i].disabled) return;
    reveal(options[i].page === current.page, i);
  }

  function renderMap() {
    const md = window.MAP_DATA;
    const pt = md && md.coords && md.coords[current.page];
    if (!pt) { el.mapbox.classList.add("hidden"); el.mapbox.innerHTML = ""; return; }
    const dots = options
      .filter((o) => o.page !== current.page)
      .map((o) => {
        const p = md.coords[o.page];
        return p ? `<circle class="map-decoy" cx="${p[0]}" cy="${p[1]}" r="7"/>` : "";
      })
      .join("");
    el.mapbox.innerHTML =
      `<svg viewBox="0 0 ${md.w} ${md.h}" role="img" aria-label="Map of Massachusetts showing ${current.name}">` +
      `<path class="map-outline" d="${md.outline}"/>${dots}` +
      `<circle class="map-dot" cx="${pt[0]}" cy="${pt[1]}" r="11"/>` +
      `<text class="map-label" x="${pt[0]}" y="${pt[1] - 18}">${current.name}</text>` +
      `</svg>`;
    el.mapbox.classList.remove("hidden");
  }

  function reveal(correct, picked) {
    if (answered) return;
    answered = true;
    clearTimers();
    el.countdown.classList.add("hidden");
    el.title.textContent = current.name;
    el.title.classList.remove("fadein"); void el.title.offsetWidth; el.title.classList.add("fadein");
    play(correct ? "correct" : "wrong");

    const buttons = [...el.answers.children];
    buttons.forEach((b, i) => {
      b.disabled = true;
      if (options[i].page === current.page) b.classList.add("correct", "reveal");
      else if (i === picked) b.classList.add("wrong");
    });

    const place = `${current.name} (${current.county} County)`;
    const link = `<a href="${wikiUrl(current.page)}" target="_blank" rel="noopener">read the real article</a>`;
    let html;
    if (correct) {
      const pts = mode === "timerless" ? 5 : pointsFor(shown);
      score += pts;
      updateHud(true);
      html = `<span class="verdict good">Correct! +${pts} pt${pts === 1 ? "" : "s"}</span> ` +
             `It's <strong>${place}</strong> — ${link}.`;
    } else {
      html = (picked === null
        ? `<span class="verdict bad">Time's up — 0 pts.</span> `
        : `<span class="verdict bad">Not quite — 0 pts.</span> `) +
        `It was <strong>${place}</strong> — ${link}.`;
    }
    el.feedback.innerHTML = html;
    renderMap();

    const next = document.createElement("button");
    next.className = "nextbtn";
    next.textContent = roundIdx + 1 >= ROUNDS ? "See final score" : "Next round →";
    next.addEventListener("click", nextRound);
    el.feedback.appendChild(document.createElement("br"));
    el.feedback.appendChild(next);
    next.focus();
  }

  function nextRound() {
    roundIdx++;
    if (roundIdx >= ROUNDS) return endGame();
    startRound();
  }

  function endGame() {
    clearTimers();
    play("gameOver");
    showScreen("end");
    const rankText = (RANKS.find(([min]) => score >= min) || RANKS[RANKS.length - 1])[1];
    el.endLead.innerHTML = `You finished all ${ROUNDS} rounds of <em>Massacluesetts</em>.`;
    el.endScore.textContent = `${score} / 50`;
    el.endRank.textContent = rankText;
    const prev = highScore();
    if (score > prev) {
      setHigh(score);
      el.endBest.textContent = String(score);
      el.endHigh.innerHTML = `🏆 <strong>New high score!</strong> Previous best: ${prev}.`;
    } else {
      el.endBest.textContent = String(prev);
      el.endHigh.textContent = "";
    }
  }

  /* ---- Sound effects ----
     Each effect is synthesized at load time into a tiny WAV data-URI and
     played through Audio elements. Two reasons for Audio elements instead
     of Web Audio: iPhone's mute switch mutes Web Audio output, while the
     known iOS workaround (a near-silent "unlock" clip played inside the
     first user gesture) targets the HTML-audio path. Everything is
     generated in code — no audio files, works offline. Kept subtle. */
  let muted = localStorage.getItem("massacluesettsMuted") === "1";

  const SR = 22050;

  // Render a clip from note specs into a WAV data-URI.
  // note: { freq, at, dur, type, vol, glideTo }
  function renderClip(notes, totalDur) {
    const n = Math.ceil(totalDur * SR);
    const buf = new Float32Array(n);
    for (const note of notes) {
      const start = Math.floor(note.at * SR);
      const len = Math.floor(note.dur * SR);
      const type = note.type || "sine";
      const vol = note.vol == null ? 0.1 : note.vol;
      let phase = 0;
      for (let i = 0; i < len; i++) {
        const idx = start + i;
        if (idx >= n) break;
        const t = i / len;
        const f = note.glideTo ? note.freq * Math.pow(note.glideTo / note.freq, t) : note.freq;
        phase += (2 * Math.PI * f) / SR;
        let s;
        if (type === "triangle") s = (2 / Math.PI) * Math.asin(Math.sin(phase));
        else if (type === "sawtooth") s = 2 * ((phase / (2 * Math.PI)) % 1) - 1;
        else s = Math.sin(phase);
        const attack = Math.min(1, i / (0.015 * SR));
        buf[idx] += s * vol * attack * Math.pow(1 - t, 1.6);
      }
    }
    const bytes = 44 + n * 2;
    const v = new DataView(new ArrayBuffer(bytes));
    const str = (off, s) => { for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); };
    str(0, "RIFF"); v.setUint32(4, bytes - 8, true); str(8, "WAVE");
    str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
    v.setUint16(22, 1, true); v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true);
    v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, "data"); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) {
      const s = Math.max(-1, Math.min(1, buf[i]));
      v.setInt16(44 + i * 2, Math.round(s * 32767), true);
    }
    const u8 = new Uint8Array(v.buffer);
    let bin = "";
    for (let i = 0; i < u8.length; i += 8192) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
    return "data:audio/wav;base64," + btoa(bin);
  }

  const clips = {
    roundStart: renderClip([ // "ding-di" bell
      { freq: 784, at: 0, dur: 0.16, vol: 0.09 },
      { freq: 1047, at: 0.13, dur: 0.22, vol: 0.09 },
    ], 0.45),
    correct: renderClip( // rising major arpeggio chime
      [523, 659, 784, 1047].map((f, i) => ({ freq: f, at: i * 0.085, dur: 0.18, type: "triangle", vol: 0.1 })),
      0.6
    ),
    wrong: renderClip([ // descending buzz
      { freq: 196, at: 0, dur: 0.2, type: "sawtooth", vol: 0.05, glideTo: 155 },
      { freq: 155, at: 0.18, dur: 0.3, type: "sawtooth", vol: 0.05, glideTo: 98 },
    ], 0.55),
    gameOver: renderClip([ // short closing fanfare
      { freq: 523, at: 0, dur: 0.2, type: "triangle", vol: 0.1 },
      { freq: 659, at: 0.12, dur: 0.2, type: "triangle", vol: 0.1 },
      { freq: 784, at: 0.24, dur: 0.2, type: "triangle", vol: 0.1 },
      { freq: 1047, at: 0.36, dur: 0.55, type: "triangle", vol: 0.11 },
      { freq: 1568, at: 0.36, dur: 0.55, vol: 0.04 },
    ], 1.0),
    // Near-inaudible clip played once inside the first user gesture; on iOS
    // it nudges the audio session toward "media playback" so effects can
    // sound even with the physical mute switch on.
    unlock: renderClip([{ freq: 440, at: 0, dur: 0.03, vol: 0.001 }], 0.05),
  };

  const keepAlive = []; // iOS can garbage-collect Audio objects mid-playback
  let unlocked = false;

  function play(name) {
    if (muted) return;
    try {
      if (!unlocked) {
        unlocked = true;
        const u = new Audio(clips.unlock);
        keepAlive.push(u);
        u.play().catch(() => {});
      }
      const a = new Audio(clips[name]);
      keepAlive.push(a);
      if (keepAlive.length > 24) keepAlive.shift();
      a.play().catch(() => {});
    } catch (err) { /* audio unavailable — play silently */ }
  }

  // wiring
  $("btn-start").addEventListener("click", () => startGame("timed"));
  $("btn-start-timerless").addEventListener("click", () => startGame("timerless"));
  $("btn-again").addEventListener("click", () => startGame()); // replay same mode
  document.addEventListener("keydown", (e) => {
    if (!el.game.classList.contains("hidden") && !answered && ["1", "2", "3"].includes(e.key)) {
      choose(Number(e.key) - 1);
    } else if (e.key === "Enter" && el.feedback.querySelector(".nextbtn")) {
      el.feedback.querySelector(".nextbtn").click();
    }
  });

  const hs = highScore();
  el.startHigh.textContent = hs > 0 ? `High score to beat: ${hs}` : "";

  const muteBtn = $("btn-mute");
  function renderMute() { muteBtn.textContent = muted ? "🔇" : "🔊"; }
  muteBtn.addEventListener("click", () => {
    muted = !muted;
    localStorage.setItem("massacluesettsMuted", muted ? "1" : "0");
    renderMute();
    if (!muted) play("roundStart"); // confirmation chirp, also unlocks audio
  });
  renderMute();

  // PWA: register the service worker (no-op where unsupported, e.g. file://)
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    });
  }
})();