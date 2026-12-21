/* =========================================================
   Secret Santa 2026 · PGCP-BDA · CDAC Mumbai
   Plain JavaScript, no dependencies. Open index.html directly.
   ========================================================= */
(() => {
  "use strict";

  /* ---------------------------------------------------------
     1. SETTINGS + DRAW (from config.js via core.js)
     Names, dates, budget and gift ideas are edited on admin.html.
     --------------------------------------------------------- */
  const Core = window.SantaCore;
  const CFG = Core.getConfig();
  const STUDENTS = [...CFG.students];   // replaced by the server's list in server mode
  const GIFTS = CFG.gifts || [];
  let TOTAL = STUDENTS.length;
  const EVENT_DATE = Core.eventInstant(CFG);
  const STORAGE = Core.KEYS;
  const store = Core.store;
  const SERVER = Core.serverMode(CFG);
  let READY = SERVER ? false : Core.isReady(CFG) && Core.cryptoAvailable(); // server: true after first status
  let revealed = SERVER ? new Set() : Core.getRevealed(CFG);
  let noDob = new Set();                // server mode: students without a birthdate
  const BATCH = [];                     // server mode: batch of each student (parallel to STUDENTS)
  const AUTH = [];                      // server mode: "prn" or "dob" per student
  const isPrn = (id) => AUTH[id] === "prn";
  const secretWord = (id) => (isPrn(id) ? "PRN" : "birthdate");
  const shortBatch = (b) => String(b || "").replace(/^PGCP-/i, "").split(" ")[0];

  function markRevealed(id) {
    revealed.add(id);
    if (!SERVER) Core.setRevealed(CFG, revealed);
  }

  /** Server mode: pull names, who has revealed, and who has a birthdate. */
  let serverOk = null;
  async function syncServer() {
    try {
      const s = await Core.apiStatus(CFG);
      if (!state.busy && state.selected === null) {
        STUDENTS.length = 0; BATCH.length = 0; AUTH.length = 0;
        s.students.forEach((x) => { STUDENTS.push(x.name); BATCH.push(x.batch || ""); AUTH.push(x.auth || "dob"); });
        TOTAL = STUDENTS.length;
      }
      revealed = new Set(); noDob = new Set();
      s.students.forEach((x) => {
        const id = STUDENTS.indexOf(x.name);
        if (id < 0) return;
        if (x.revealed) revealed.add(id);
        if (!x.hasDob) noDob.add(id);
      });
      const first = serverOk !== true;
      serverOk = true;
      READY = true;
      if (first) onServerChange();
      renderProgress();
      refreshBatches();
      refreshList();
    } catch {
      if (serverOk !== false) { serverOk = false; READY = false; onServerChange(); }
    }
  }
  let onServerChange = () => {};
  let refreshBatches = () => {};

  function applyText() {
    const f = Core.formats(CFG);
    document.querySelectorAll("[data-f]").forEach((el) => {
      if (f[el.dataset.f]) el.textContent = f[el.dataset.f];
    });
  }

  /* ---------------------------------------------------------
     4. SMALL UTILITIES
     --------------------------------------------------------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const wait = (ms) => new Promise((r) => setTimeout(r, reduceMotion ? 0 : ms));

  let toastTimer;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 3000);
  }

  /* ---------------------------------------------------------
     5. AMBIENT: snow + lights
     --------------------------------------------------------- */
  function initSnow() {
    const canvas = $("#snow");
    const ctx = canvas.getContext("2d");
    let w, h, flakes = [];
    const resize = () => {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
      const count = Math.min(160, Math.floor((w * h) / 9000));
      flakes = Array.from({ length: count }, () => ({
        x: Math.random() * w, y: Math.random() * h,
        r: Math.random() * 2.4 + 0.6, s: Math.random() * 0.8 + 0.3,
        d: Math.random() * Math.PI * 2, o: Math.random() * 0.6 + 0.3,
      }));
    };
    resize();
    window.addEventListener("resize", resize);
    if (reduceMotion) return;
    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.y += f.s; f.d += 0.01; f.x += Math.sin(f.d) * 0.4;
        if (f.y > h + 5) { f.y = -5; f.x = Math.random() * w; }
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${f.o})`;
        ctx.fill();
      }
      requestAnimationFrame(draw);
    };
    draw();
  }

  function initLights() {
    const wrap = $("#lights");
    const colors = ["#ff4d5e", "#ffcf5c", "#22e39a", "#7df9ff", "#ff9f43"];
    const count = Math.max(12, Math.floor(window.innerWidth / 55));
    wrap.innerHTML = Array.from({ length: count }, (_, i) => {
      const c = colors[i % colors.length];
      const sag = Math.sin((i / (count - 1)) * Math.PI) * 10;
      return `<span class="bulb" style="--c:${c};--d:${(1.2 + Math.random() * 1.6).toFixed(2)}s;--delay:${(Math.random() * 2).toFixed(2)}s;margin-top:${18 + sag}px"></span>`;
    }).join("");
  }

  /* ---------------------------------------------------------
     6. NAV
     --------------------------------------------------------- */
  function initNav() {
    const nav = $("#nav");
    const toggle = $("#navToggle");
    const links = $("#navLinks");
    const onScroll = () => nav.classList.toggle("scrolled", window.scrollY > 30);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    toggle.addEventListener("click", () => {
      const open = links.classList.toggle("open");
      toggle.setAttribute("aria-expanded", String(open));
    });
    links.addEventListener("click", (e) => {
      if (e.target.closest("a")) { links.classList.remove("open"); toggle.setAttribute("aria-expanded", "false"); }
    });

    const anchors = $$("a", links);
    const spy = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) anchors.forEach((a) => a.classList.toggle("active", a.getAttribute("href") === `#${en.target.id}`));
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    $$("main > section").forEach((s) => spy.observe(s));
  }

  function initScrollReveal() {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); } });
    }, { threshold: 0.12 });
    $$(".reveal-up").forEach((el, i) => {
      el.style.transitionDelay = `${(i % 5) * 70}ms`;
      io.observe(el);
    });
  }

  /* ---------------------------------------------------------
     7. PROGRESS DASHBOARD
     --------------------------------------------------------- */
  function animateNumber(el, to, suffix = "") {
    const from = parseInt(el.textContent, 10) || 0;
    if (reduceMotion || from === to) { el.textContent = to + suffix; return; }
    const start = performance.now(), dur = 1200;
    const step = (now) => {
      const p = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(from + (to - from) * eased) + suffix;
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function renderProgress() {
    const done = revealed.size;
    const left = TOTAL - done;
    const pct = Math.round((done / TOTAL) * 100);
    $$("[data-total]").forEach((el) => (el.textContent = TOTAL));
    animateNumber($("#ringRevealed"), done);
    animateNumber($("#statRevealed"), done);
    animateNumber($("#statLeft"), left);
    animateNumber($("#statPct"), pct, "%");
    $("#barPct").textContent = `${pct}%`;

    const C = 2 * Math.PI * 86;
    $("#ringBar").style.strokeDashoffset = String(C * (1 - done / TOTAL));
    $("#barFill").style.width = `${pct}%`;

    let msg = "Let the gifting begin! 🎄";
    if (done === TOTAL) msg = "Everyone has their name! 🎉";
    else if (left <= 5) msg = `Almost there! Only ${left} left ✨`;
    else if (pct >= 50) msg = "Over halfway there! 🎅";
    else if (done > 0) msg = "The elves are busy… 🧝";
    $("#barMsg").textContent = msg;

    // per-batch split (server mode, more than one batch)
    const split = $("#batchSplit");
    const names = [...new Set(BATCH)].filter(Boolean);
    if (split && names.length > 1) {
      split.hidden = false;
      split.innerHTML = names.map((b) => {
        const ids = BATCH.map((x, i) => (x === b ? i : -1)).filter((i) => i >= 0);
        const d = ids.filter((i) => revealed.has(i)).length;
        return `<div class="batch-row"><b>${esc(b)}</b><div class="mini"><span style="width:${Math.round((d / ids.length) * 100)}%"></span></div><span class="num">${d} / ${ids.length}</span></div>`;
      }).join("");
    }
  }

  function initProgress() {
    const ringObs = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { renderProgress(); ringObs.disconnect(); }
    }, { threshold: 0.3 });
    ringObs.observe($("#progress"));
    $$("[data-total]").forEach((el) => (el.textContent = TOTAL));
    $("#statLeft").textContent = TOTAL - revealed.size;

    if (SERVER) {
      $("#progressNoticeText").innerHTML = "<b>Live:</b> this counter comes straight from the organiser's records, so it counts every student on every device. It refreshes every minute.";
      syncServer();
      setInterval(syncServer, 60000);
      document.addEventListener("visibilitychange", () => { if (!document.hidden) syncServer(); });
      return;
    }

    // keep other open tabs of this browser in sync
    window.addEventListener("storage", (e) => {
      if (e.key === STORAGE.revealed) {
        revealed = Core.getRevealed(CFG);
        renderProgress();
        refreshList();
      }
    });
  }

  /* ---------------------------------------------------------
     8. REVEAL FLOW
     --------------------------------------------------------- */
  const state = { selected: null, busy: false, active: -1 };
  let refreshList = () => {};

  function initReveal() {
    const input = $("#nameSearch");
    const list = $("#nameList");
    const code = $("#codeInput");
    const codeHint = $("#codeHint");
    let CODE_HINT = codeHint.textContent;
    const DOB_HINT = CODE_HINT;
    const PRN_HINT = "Your 12-digit PRN, e.g. 2608403280XX.";
    const codeLabel = $("#codeLabel");
    // batch picker (server mode, more than one batch)
    let pickedBatch = null;
    const batchField = $("#batchField"), batchPick = $("#batchPick"), nameLabel = $("#nameLabel");
    const step = (n) => (batchField.hidden ? n : n + 1);
    refreshBatches = () => {
      const names = [...new Set(BATCH)].filter(Boolean);
      const on = names.length > 1;
      const changed = batchField.hidden === on || batchPick.dataset.names !== names.join("|");
      batchField.hidden = !on;
      if (!on) { pickedBatch = null; nameLabel.textContent = "1 · Who are you?"; setMode(state.selected); updateNameLock(); return; }
      if (changed) {
        batchPick.dataset.names = names.join("|");
        batchPick.innerHTML = names.map((b) => {
          const n = BATCH.filter((x) => x === b).length;
          return `<button type="button" role="radio" aria-checked="${b === pickedBatch}" data-b="${esc(b)}"><b>${esc(b.replace(/ Aug 2026$/, ""))}</b><small>${n} students · ${/ai/i.test(b) ? "log in with PRN" : "log in with birthdate"}</small></button>`;
        }).join("");
      }
      nameLabel.textContent = "2 · Who are you?";
      setMode(state.selected);
      updateNameLock();
    };
    function updateNameLock() {
      const need = !batchField.hidden && !pickedBatch;
      if (need) input.disabled = true;
      else if (serverOk !== false && READY) input.disabled = false;
      input.placeholder = need ? "Pick your batch first ↑" : "Start typing your name…";
    }
    batchPick.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-b]");
      if (!b) return;
      pickedBatch = b.dataset.b;
      $$("button", batchPick).forEach((x) => x.setAttribute("aria-checked", String(x === b)));
      if (state.selected !== null && BATCH[state.selected] !== pickedBatch) { input.value = ""; clearSelection(); }
      updateNameLock();
      render(input.value);
      input.focus();
    });

    function setMode(id) {
      const prn = id !== null && isPrn(id);
      codeLabel.textContent = `${step(2)} · Your ${prn ? "PRN" : "birthdate"}`;
      code.placeholder = prn ? "12-digit PRN" : "DD-MM-YYYY";
      code.maxLength = prn ? 12 : 10;
      code.autocomplete = prn ? "off" : "bday";
      CODE_HINT = prn ? PRN_HINT : DOB_HINT;
    }
    const secretOk = () => (state.selected !== null && isPrn(state.selected)
      ? /^\d{12}$/.test(code.value) : !!Core.normalizeDob(code.value));
    const SHOW_SECONDS = 30;
    let hideTimer = null;
    const btn = $("#revealBtn");
    const box = $("#giftbox");
    const flow = $("#flow");
    const already = $("#already");

    function render(query = "") {
      const sorted = STUDENTS.map((name, id) => ({ name, id })).sort((a, b) => a.name.localeCompare(b.name));
      const q = query.trim().toLowerCase();
      const items = sorted.filter((s) => s.name.toLowerCase().includes(q) && (!pickedBatch || BATCH[s.id] === pickedBatch));
      state.active = -1;
      if (!items.length) {
        list.innerHTML = `<li class="empty">No matching name. Check the spelling.</li>`;
        return;
      }
      list.innerHTML = items.map((s) => {
        const locked = revealed.has(s.id);
        let label = esc(s.name);
        const showTag = BATCH[s.id] && !pickedBatch;
        if (q) {
          const i = s.name.toLowerCase().indexOf(q);
          label = esc(s.name.slice(0, i)) + "<mark>" + esc(s.name.slice(i, i + q.length)) + "</mark>" + esc(s.name.slice(i + q.length));
        }
        return `<li role="option" data-id="${s.id}" class="${locked ? "locked" : ""}" aria-disabled="${locked}" aria-selected="false">
                  <span class="who"><span>${label}</span>${showTag ? `<span class="batch-tag ${/bda/i.test(BATCH[s.id]) ? "bda" : ""}">${esc(shortBatch(BATCH[s.id]))}</span>` : ""}</span>${locked ? "<small>🔒 revealed</small>" : ""}</li>`;
      }).join("");
    }
    refreshList = () => render(input.value);

    const openList = () => { render(input.value); list.classList.add("open"); input.setAttribute("aria-expanded", "true"); };
    const closeList = () => { list.classList.remove("open"); input.setAttribute("aria-expanded", "false"); };

    function select(id) {
      if (revealed.has(id)) { toast("🔒 That name has already been revealed."); return; }
      state.selected = id;
      input.value = STUDENTS[id];
      closeList();
      code.value = "";
      setMode(id);
      if (SERVER ? noDob.has(id) : !Core.usesDob(CFG, id)) {
        code.disabled = true;
        setHint(`🎅 ${STUDENTS[id].split(" ")[0]}, your ${secretWord(id)} isn't set up. Ask the organiser for your Secret Santa name.`, true);
        code.classList.remove("bad");
        updateButton();
        return;
      }
      code.disabled = false;
      setHint(CODE_HINT, false);
      updateButton();
      code.focus();
    }

    function clearSelection() {
      state.selected = null;
      setMode(null);
      code.value = "";
      code.disabled = true;
      setHint(CODE_HINT, false);
      updateButton();
    }

    function setHint(text, isError) {
      codeHint.textContent = text;
      codeHint.classList.toggle("error", isError);
      code.classList.toggle("bad", isError);
    }

    function updateButton() {
      const ready = READY && state.selected !== null && secretOk() && !state.busy;
      btn.disabled = !ready;
      box.disabled = !ready;
      box.classList.toggle("ready", ready);
    }

    input.addEventListener("focus", openList);
    input.addEventListener("input", () => {
      if (state.selected !== null && input.value !== STUDENTS[state.selected]) clearSelection();
      openList();
    });
    input.addEventListener("keydown", (e) => {
      const opts = $$("li[data-id]:not(.locked)", list);
      if (!opts.length) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!list.classList.contains("open")) openList();
        state.active = (state.active + (e.key === "ArrowDown" ? 1 : -1) + opts.length) % opts.length;
        opts.forEach((o, i) => o.setAttribute("aria-selected", String(i === state.active)));
        opts[state.active].scrollIntoView({ block: "nearest" });
      } else if (e.key === "Enter") {
        e.preventDefault();
        const pick = opts[state.active] || (opts.length === 1 ? opts[0] : null);
        if (pick) select(Number(pick.dataset.id));
      } else if (e.key === "Escape") {
        closeList();
      }
    });
    list.addEventListener("mousedown", (e) => {
      const li = e.target.closest("li[data-id]");
      if (!li) return;
      e.preventDefault();
      select(Number(li.dataset.id));
    });
    document.addEventListener("click", (e) => { if (!e.target.closest("#combo")) closeList(); });

    code.addEventListener("input", () => {
      // auto-format as DD-MM-YYYY while typing digits
      if (state.selected !== null && isPrn(state.selected)) code.value = code.value.replace(/\D/g, "").slice(0, 12);
      else {
        const digits = code.value.replace(/\D/g, "").slice(0, 8);
        code.value = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join("-");
      }
      if (code.classList.contains("bad")) setHint(CODE_HINT, false);
      updateButton();
    });
    code.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); runReveal(); } });
    btn.addEventListener("click", () => runReveal());
    box.addEventListener("click", () => runReveal());

    $("#anotherBtn").addEventListener("click", resetStage);

    async function runReveal() {
      const id = state.selected;
      if (id === null || state.busy || !READY) return;
      if (!secretOk()) { setHint(isPrn(state.selected) ? "Enter your full 12-digit PRN." : "Enter a real date as DD-MM-YYYY, e.g. 14-03-2003.", true); return; }
      if (revealed.has(id)) { toast("🔒 This name has already been revealed."); clearSelection(); return; }

      state.busy = true;
      updateButton();
      const btnText = btn.textContent;
      btn.textContent = "Checking…";
      let recipient = null;
      if (SERVER) {
        const r = await Core.apiReveal(CFG, STUDENTS[id], isPrn(id) ? code.value : Core.normalizeDob(code.value), BATCH[id]);
        if (r.ok) recipient = r.recipient;
        else {
          btn.textContent = btnText;
          state.busy = false;
          const first = STUDENTS[id].split(" ")[0];
          const msg = {
            wrong: `That ${secretWord(id)} doesn't match ${STUDENTS[id]}. ${r.triesLeft} ${r.triesLeft === 1 ? "try" : "tries"} left.`,
            locked: `Too many wrong tries, so ${first}'s name is locked. Ask the organiser.`,
            already: `${first}'s name has already been revealed. Forgot it? Ask the organiser.`,
            nodob: `${first}, your ${secretWord(id)} isn't set up. Ask the organiser for your Secret Santa name.`,
            nodraw: "The draw isn't ready yet. Check back soon!",
            network: "Couldn't reach the Secret Santa server. Check your internet and try again.",
          }[r.reason] || "Something went wrong. Please try again in a minute.";
          setHint(msg, true);
          if (r.reason === "already" || r.reason === "locked") { revealed.add(id); code.disabled = r.reason === "already"; refreshList(); renderProgress(); }
          updateButton();
          if (!code.disabled) { code.focus(); code.select(); }
          return;
        }
      } else {
        recipient = await Core.openRecipient(CFG, id, code.value);
      }
      btn.textContent = btnText;
      if (!recipient) {
        state.busy = false;
        setHint(`That birthdate doesn't match ${STUDENTS[id]}. Check it and try again.`, true);
        updateButton();
        code.focus();
        code.select();
        return;
      }

      flow.style.pointerEvents = "none";
      // lock FIRST so a refresh mid-animation can't reveal again
      markRevealed(id);

      $("#boxStage").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
      box.classList.remove("ready");
      box.classList.add("shaking");
      $("#panelSub").textContent = "The elves are checking the list… twice 🎅";
      await wait(2200);

      box.classList.remove("shaking");
      box.classList.add("open");
      burst();
      $("#resultName").textContent = recipient;
      $("#result").classList.remove("gone");
      $("#result").classList.add("show");
      $("#panelSub").textContent = `🎉 Ho ho ho! Remember this name: it disappears in ${SHOW_SECONDS} seconds.`;
      startHideTimer();

      flow.hidden = true;
      flow.style.pointerEvents = "";
      $("#alreadyName").textContent = STUDENTS[id].split(" ")[0];
      already.hidden = false;
      renderProgress();
      render("");
    }

    function startHideTimer() {
      const timer = $("#resultTimer");
      const label = $("#resultCountdown");
      timer.style.setProperty("--secs", `${SHOW_SECONDS}s`);
      timer.classList.remove("run"); void timer.offsetWidth; timer.classList.add("run");
      const end = Date.now() + SHOW_SECONDS * 1000;
      clearInterval(hideTimer);
      hideTimer = setInterval(() => {
        const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
        label.textContent = left ? `Disappears in ${left}s. Remember it!` : "";
        if (!left) hideName();
      }, 250);
    }

    function hideName() {
      clearInterval(hideTimer);
      hideTimer = null;
      $("#result").classList.add("gone");
      $("#resultCountdown").textContent = "🔒 Hidden and locked. Forgot it? Ask the organiser.";
      setTimeout(() => { $("#resultName").textContent = ""; }, 900);
      $("#panelSub").textContent = "🔒 Your name is locked. The rest of the site is all yours!";
    }

    // never leave a name on screen when the tab is hidden or closed
    document.addEventListener("visibilitychange", () => { if (document.hidden && hideTimer) hideName(); });

    function resetStage() {
      if (hideTimer) hideName();
      state.busy = false;
      state.selected = null;
      input.value = "";
      clearSelection();
      $("#result").classList.remove("show", "gone");
      $("#resultName").textContent = "";
      $("#resultTimer").classList.remove("run");
      box.classList.remove("open", "shaking", "ready");
      // restart lid/box animations cleanly
      void box.offsetWidth;
      already.hidden = true;
      flow.hidden = false;
      $("#panelSub").textContent = "Pick your name, enter your birthdate, then open the box.";
      input.focus();
    }

    render("");
    const note = document.createElement("p");
    note.className = "closed-note";
    function showClosed(text) {
      note.textContent = text;
      note.hidden = !text;
      input.disabled = !!text;
      if (!note.isConnected) flow.before(note);
    }
    if (SERVER) {
      showClosed("🎅 Connecting to Santa's workshop…");
      onServerChange = () => showClosed(serverOk ? "" : "⚠️ Couldn't reach the Secret Santa server. Check your internet; this page retries every minute.");
    } else if (!READY) {
      showClosed(Core.cryptoAvailable()
        ? "🎅 Reveals aren't open yet. The organiser is still setting things up. Check back soon!"
        : "⚠️ This browser can't open the locked names. Open the site over https (or in a newer browser).");
    }
  }

  function initAmbientParticles() {
    const wrap = $("#particles");
    const colors = ["#ffcf5c", "#ff4d5e", "#22e39a", "#ffffff"];
    wrap.innerHTML = Array.from({ length: 26 }, () => {
      const x = (Math.random() - 0.5) * 360;
      const y = (Math.random() - 0.3) * 260;
      return `<span class="particle" style="--x:${x.toFixed(0)}px;--y:${y.toFixed(0)}px;--s:${(Math.random() * 4 + 2).toFixed(1)}px;--c:${colors[Math.floor(Math.random() * colors.length)]};--t:${(Math.random() * 3 + 3).toFixed(2)}s;--delay:-${(Math.random() * 5).toFixed(2)}s"></span>`;
    }).join("");
  }

  function burst() {
    const stage = $("#boxStage");
    const colors = ["#ffcf5c", "#ff4d5e", "#22e39a", "#7df9ff", "#ffffff"];
    const frag = document.createDocumentFragment();
    for (let i = 0; i < 90; i++) {
      const p = document.createElement("span");
      p.className = "burst";
      const angle = Math.random() * Math.PI * 2;
      const dist = 120 + Math.random() * 260;
      p.style.cssText = `--x:${Math.cos(angle) * dist}px;--y:${Math.sin(angle) * dist - 60}px;--s:${4 + Math.random() * 8}px;--c:${colors[i % colors.length]};--rot:${Math.random() * 720}deg;--r:${Math.random() > 0.5 ? "50%" : "2px"};animation-delay:${Math.random() * 0.15}s`;
      frag.appendChild(p);
    }
    stage.appendChild(frag);
    setTimeout(() => $$(".burst", stage).forEach((b) => b.remove()), 1800);
  }

  /* ---------------------------------------------------------
     9. GIFT IDEAS
     --------------------------------------------------------- */
  function initGifts() {
    const grid = $("#giftGrid");
    const likes = new Set(store.get(STORAGE.likes, []));
    const primaryTag = (g) => {
      if (!g.cat || !g.cat.length) return "";
      const order = ["fun", "premium", "tech", "useful", "budget"];
      const c = order.find((o) => g.cat.includes(o));
      const label = { fun: "Fun", premium: "Premium", tech: "Tech", useful: "Useful", budget: "Budget" }[c];
      return `<span class="tag ${c}">${label}</span>`;
    };
    grid.innerHTML = GIFTS.map((g, i) => `
      <article class="glass gift" data-cat="${esc((g.cat || []).join(" "))}">
        <button class="heart ${likes.has(i) ? "on" : ""}" data-like="${i}" aria-pressed="${likes.has(i)}" aria-label="Save ${esc(g.name)}">
          <svg viewBox="0 0 24 24"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.1 0 3.5 1.2 5.3 3.2 1.8-2 3.2-3.2 5.3-3.2 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21Z"/></svg>
        </button>
        <div class="gift-emoji" aria-hidden="true">${esc(g.emoji || "🎁")}</div>
        <h3>${esc(g.name)}</h3>
        <p>${esc(g.desc || "")}</p>
        <div class="gift-foot-row"><span class="price">${esc(g.price || "")}</span>${primaryTag(g)}</div>
      </article>`).join("");

    $("#filters").addEventListener("click", (e) => {
      const btn = e.target.closest(".filter");
      if (!btn) return;
      $$(".filter").forEach((b) => { b.classList.toggle("active", b === btn); b.setAttribute("aria-selected", String(b === btn)); });
      const f = btn.dataset.filter;
      $$(".gift", grid).forEach((card, i) => {
        const show = f === "all" || card.dataset.cat.split(" ").includes(f);
        card.classList.toggle("hide", !show);
        card.classList.remove("pop");
        if (show) { void card.offsetWidth; card.style.animationDelay = `${(i % 8) * 40}ms`; card.classList.add("pop"); }
      });
    });

    grid.addEventListener("click", (e) => {
      const h = e.target.closest(".heart");
      if (!h) return;
      const i = Number(h.dataset.like);
      const on = !likes.has(i);
      on ? likes.add(i) : likes.delete(i);
      h.classList.toggle("on", on);
      h.setAttribute("aria-pressed", String(on));
      store.set(STORAGE.likes, [...likes]);
      toast(on ? `❤️ Saved "${GIFTS[i].name}" to your ideas` : "Removed from your ideas");
    });

    // spotlight follows cursor
    grid.addEventListener("pointermove", (e) => {
      const card = e.target.closest(".gift");
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${e.clientX - r.left}px`);
      card.style.setProperty("--my", `${e.clientY - r.top}px`);
    });
  }

  /* ---------------------------------------------------------
     10. COUNTDOWN
     --------------------------------------------------------- */
  function initCountdown() {
    const els = { d: $("#cdDays"), h: $("#cdHours"), m: $("#cdMins"), s: $("#cdSecs") };
    const set = (el, v) => {
      const txt = String(v).padStart(2, "0");
      if (el.textContent !== txt) {
        el.textContent = txt;
        el.classList.remove("tick"); void el.offsetWidth; el.classList.add("tick");
      }
    };
    let timer;
    const tick = () => {
      const diff = EVENT_DATE - Date.now();
      if (diff <= 0) {
        Object.values(els).forEach((el) => (el.textContent = "00"));
        $("#countdownDone").hidden = false;
        clearInterval(timer);
        return;
      }
      set(els.d, Math.floor(diff / 86400000));
      set(els.h, Math.floor((diff / 3600000) % 24));
      set(els.m, Math.floor((diff / 60000) % 60));
      set(els.s, Math.floor((diff / 1000) % 60));
    };
    tick();
    timer = setInterval(tick, 1000);
  }

  /* ---------------------------------------------------------
     11. MICRO-INTERACTIONS
     --------------------------------------------------------- */
  function initMagnetic() {
    if (reduceMotion || window.matchMedia("(hover: none)").matches) return;
    $$(".magnetic").forEach((el) => {
      el.addEventListener("pointermove", (e) => {
        const r = el.getBoundingClientRect();
        el.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.15}px, ${(e.clientY - r.top - r.height / 2) * 0.25}px)`;
      });
      el.addEventListener("pointerleave", () => (el.style.transform = ""));
    });
  }

  /* ---------------------------------------------------------
     BOOT
     --------------------------------------------------------- */
  document.addEventListener("DOMContentLoaded", () => {
    applyText();
    initSnow();
    initLights();
    initNav();
    initScrollReveal();
    initProgress();
    initAmbientParticles();
    initReveal();
    initGifts();
    initCountdown();
    initMagnetic();
  });
})();
