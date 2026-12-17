/* =========================================================
   Secret Santa core: settings + draw logic shared by
   index.html (script.js) and admin.html (admin.js).
   ========================================================= */
(() => {
  "use strict";

  const KEYS = {
    draft: "ss26.config",          // admin's unpublished settings (this browser only)
    assignment: "ss26.assignment",
    revealed: "ss26.revealed",
    progress: "ss26.progress",
    likes: "ss26.likes",
    adminSession: "ss26.admin",    // sessionStorage
  };

  const CATEGORIES = {
    budget: "Budget Friendly",
    useful: "Useful",
    tech: "Tech",
    fun: "Fun / Sarcastic",
    premium: "Premium",
  };

  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  const store = {
    get(key, fallback) {
      try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
    },
    remove(key) { try { localStorage.removeItem(key); } catch { /* ignore */ } },
  };

  /* ---------- settings ---------- */
  const FILE_CONFIG = window.SANTA_CONFIG || null;

  function hasDraft() { return !!store.get(KEYS.draft, null); }

  /** Draft saved by the admin in this browser wins; otherwise config.js. */
  function getConfig() {
    const draft = store.get(KEYS.draft, null);
    const cfg = draft || FILE_CONFIG;
    if (!cfg || !Array.isArray(cfg.students)) throw new Error("config.js is missing or broken");
    return cfg;
  }
  function saveDraft(cfg) { return store.set(KEYS.draft, { ...cfg, updatedAt: new Date().toISOString() }); }
  function clearDraft() { store.remove(KEYS.draft); }

  /* ---------- hashing / PRNG ---------- */
  // cyrb53: small, fast, non-cryptographic. The admin passcode is only a
  // speed bump: this is a frontend-only site, the draw is in the files.
  function cyrb53(str, seed = 0) {
    let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
    for (let i = 0, ch; i < str.length; i++) {
      ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
  }
  const hashPass = (pass) => cyrb53("ss26::" + pass);

  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Identifies one draw: same names + same seed => same assignment on every device. */
  const drawId = (cfg) => cyrb53(cfg.students.join("|") + "#" + cfg.drawSeed);

  /* ---------- draw ----------
     Sattolo's algorithm: one cycle through every student, so everyone gives
     exactly one gift, receives exactly one, and nobody draws themselves. */
  function buildAssignment(n, seed) {
    const rand = mulberry32(seed);
    const order = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(rand() * i); // j < i, never i
      [order[i], order[j]] = [order[j], order[i]];
    }
    return order; // giver i -> order[i]
  }

  function isValidAssignment(map, n) {
    if (!Array.isArray(map) || map.length !== n) return false;
    const seen = new Set();
    for (let i = 0; i < n; i++) {
      const r = map[i];
      if (!Number.isInteger(r) || r < 0 || r >= n || r === i || seen.has(r)) return false;
      seen.add(r);
    }
    return true;
  }

  /** Generated once per draw and kept in localStorage; a refresh reuses it. */
  function getAssignment(cfg) {
    const n = cfg.students.length;
    const id = drawId(cfg);
    const saved = store.get(KEYS.assignment, null);
    if (saved && saved.draw === id && isValidAssignment(saved.map, n)) return saved.map;
    const map = buildAssignment(n, cfg.drawSeed);
    if (!isValidAssignment(map, n)) throw new Error("Assignment failed validation");
    store.set(KEYS.assignment, { draw: id, createdAt: new Date().toISOString(), map });
    return map;
  }

  /* ---------- reveals (tied to one draw) ---------- */
  function getRevealed(cfg) {
    const saved = store.get(KEYS.revealed, null);
    const n = cfg.students.length;
    if (!saved || Array.isArray(saved) || saved.draw !== drawId(cfg)) return new Set();
    return new Set(saved.ids.filter((i) => Number.isInteger(i) && i >= 0 && i < n));
  }
  function setRevealed(cfg, set) {
    const n = cfg.students.length;
    store.set(KEYS.revealed, { draw: drawId(cfg), ids: [...set] });
    store.set(KEYS.progress, {
      total: n, revealed: set.size, remaining: n - set.size,
      percent: Math.round((set.size / n) * 100), updatedAt: new Date().toISOString(),
    });
  }
  function clearRevealed() { store.remove(KEYS.revealed); store.remove(KEYS.progress); }

  /* ---------- names ---------- */
  /** Comma or newline separated text -> clean list + problems found. */
  function parseNames(text) {
    const raw = text.split(/[,\n\r;]+/).map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
    const seen = new Map();
    const names = [];
    const duplicates = [];
    for (const name of raw) {
      const key = name.toLowerCase();
      if (seen.has(key)) { duplicates.push(name); continue; }
      seen.set(key, true);
      names.push(name);
    }
    return { names, duplicates };
  }

  /* ---------- formatting ---------- */
  // Dates are stored as IST wall-clock strings: "YYYY-MM-DD" or "YYYY-MM-DDTHH:MM".
  function parts(s) {
    const [d, t = "00:00"] = String(s).split("T");
    const [y, m, day] = d.split("-").map(Number);
    const [hh, mm] = t.split(":").map(Number);
    return { y, m, day, hh, mm };
  }
  const eventInstant = (cfg) => new Date(`${cfg.eventDate.length === 10 ? cfg.eventDate + "T00:00" : cfg.eventDate}:00+05:30`);
  const ordinal = (n) => n + (n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th");
  const rupee = (n) => "₹" + Number(n).toLocaleString("en-IN");

  function formats(cfg) {
    const e = parts(cfg.eventDate);
    const l = parts(cfg.launchDate);
    return {
      "launch-short": `${l.day} ${MONTHS[l.m - 1].slice(0, 3)} ${l.y}`,
      "event-short": `${e.day} ${MONTHS[e.m - 1].slice(0, 3)} ${e.y}`,
      "event-long": `${e.day} ${MONTHS[e.m - 1]} ${e.y}`,
      "event-day": `${e.day} ${MONTHS[e.m - 1]}`,
      "event-ordinal": `${ordinal(e.day)} ${MONTHS[e.m - 1].slice(0, 3)}`,
      budget: `${rupee(cfg.budgetMin)}–${rupee(cfg.budgetMax)}`,
    };
  }

  /** Build the text of a config.js file for publishing. */
  function toConfigFile(cfg) {
    const out = { ...cfg, updatedAt: new Date().toISOString() };
    return "/* Secret Santa settings.\n   Generated by admin.html. To publish changes to every device, replace this file\n   with the config.js downloaded from the admin page. */\n"
      + "window.SANTA_CONFIG = " + JSON.stringify(out, null, 2) + ";\n";
  }

  /** Compare the parts of two configs that change what students see. */
  function sameAsFile(cfg) {
    if (!FILE_CONFIG) return false;
    const pick = (c) => JSON.stringify([c.students, c.drawSeed, c.eventDate, c.launchDate, c.budgetMin, c.budgetMax, c.gifts, c.adminPassHash]);
    return pick(cfg) === pick(FILE_CONFIG);
  }

  window.SantaCore = {
    KEYS, CATEGORIES, store,
    FILE_CONFIG, getConfig, saveDraft, clearDraft, hasDraft, sameAsFile, toConfigFile,
    hashPass, drawId, buildAssignment, isValidAssignment, getAssignment,
    getRevealed, setRevealed, clearRevealed,
    parseNames, eventInstant, formats,
  };
})();
