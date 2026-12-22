/* Staff Secret Santa: login by emailed code, see your match + wishlists. */
(() => {
  "use strict";
  const CFG = window.STAFF_SANTA || {};
  const $ = (id) => document.getElementById(id);
  const TOKEN_KEY = "staffSanta.token";
  const ME_KEY = "staffSanta.me";
  const views = ["vLoading", "vLogin", "vCode", "vMe"];
  const show = (v) => views.forEach((x) => ($(x).hidden = x !== v));
  const msg = (id, text, kind = "err") => { const el = $(id); el.textContent = text; el.className = `msg ${text ? kind : ""}`; };
  let pending = { name: "", email: "" };

  // header + facts
  $("title").textContent = CFG.title || "Staff Secret Santa";
  $("org").textContent = CFG.org || "";
  document.title = `${CFG.title || "Staff Secret Santa"} · ${CFG.org || ""}`;
  $("factBudget").textContent = CFG.budget || "—";
  if (CFG.eventDate) {
    const d = new Date(`${CFG.eventDate}T00:00:00+05:30`);
    $("factDate").textContent = d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
    const today = new Date(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) + "T00:00:00+05:30");
    const left = Math.round((d - today) / 86400000);
    $("factLeft").textContent = left > 0 ? left : left === 0 ? "Today!" : "Done";
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // Safe to repeat: viewing, saving, logging out. Login steps are only retried when the server said "busy" (nothing happened).
  const REPEATABLE = new Set(["me", "saveWish", "logout"]);
  async function api(body, tries = 4) {
    let r;
    for (let i = 0; i < tries; i++) {
      try {
        const res = await fetch(CFG.apiUrl, { method: "POST", body: JSON.stringify(body) }); // text/plain: no CORS preflight
        r = await res.json();
      } catch { r = { ok: false, reason: "network" }; }
      const retry = r.reason === "busy" || (REPEATABLE.has(body.action) && (r.reason === "error" || r.reason === "network"));
      if (r.ok || !retry || i === tries - 1) return r;
      await sleep(700 * 2 ** i + Math.random() * 500);
    }
    return r;
  }
  const busy = (btn, on, text) => { btn.disabled = on; if (text) btn.textContent = text; };

  /* ---------- start ---------- */
  async function start() {
    if (!CFG.apiUrl) { $("loadingMsg").textContent = "🎅 Not open yet. The organiser is still setting it up."; return; }
    const token = localStorage.getItem(TOKEN_KEY);
    if (token) {
      const cached = JSON.parse(localStorage.getItem(ME_KEY) || "null");
      if (cached) render(cached);                 // show instantly, refresh in the background
      if (await loadMe(token)) return;
      localStorage.removeItem(ME_KEY);
    }
    try {
      const res = await fetch(`${CFG.apiUrl}?t=${Date.now()}`);
      const data = await res.json();
      if (!data.ok) throw 0;
      const sel = $("name");
      data.names.forEach((n) => sel.add(new Option(n, n)));
      show("vLogin");
    } catch {
      $("loadingMsg").textContent = "⚠️ Couldn't reach the server. Check your internet and reload.";
    }
  }

  /* ---------- step 1: send code ---------- */
  $("vLogin").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = $("name").value, email = $("email").value.trim();
    if (!name) return msg("loginMsg", "Choose your name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return msg("loginMsg", "Enter a valid email.");
    busy($("sendBtn"), true, "Sending…"); msg("loginMsg", "");
    const r = await api({ action: "sendCode", name, email });
    busy($("sendBtn"), false, "Email me a code");
    if (r.ok) {
      pending = { name, email };
      $("codeSub").textContent = `We sent a 6-digit code to ${email}. It works for 10 minutes. Check spam too.`;
      $("code").value = ""; msg("codeMsg", "");
      show("vCode"); $("code").focus();
      return;
    }
    msg("loginMsg", {
      claimed: "This name is already linked to a different email. Use the email you logged in with before. Not you? Ask the organiser.",
      taken: "That email is already linked to another name. Pick your own name, or ask the organiser.",
      bademail: "Enter a valid email.",
      domain: `Use your ${(r.domains || []).map((d) => "@" + d).join(" or ")} email.`,
      wait: "A code was just sent. Check your inbox (and spam), or wait a minute and try again.",
      busy: "Lots of people are logging in right now. Wait a few seconds and try again.",
      unknown: "That name isn't on the list. Ask the organiser.",
      network: "Couldn't reach the server. Check your internet.",
    }[r.reason] || "Something went wrong. Try again in a minute.");
  });

  /* ---------- step 2: verify ---------- */
  $("code").addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 6); });
  $("vCode").addEventListener("submit", async (e) => {
    e.preventDefault();
    const code = $("code").value;
    if (code.length !== 6) return msg("codeMsg", "Enter the 6-digit code from the email.");
    busy($("verifyBtn"), true, "Checking…"); msg("codeMsg", "");
    const r = await api({ action: "verify", name: pending.name, code });
    busy($("verifyBtn"), false, "Log in");
    if (r.ok) {
      localStorage.setItem(TOKEN_KEY, r.token);
      if (!(await loadMe(r.token))) msg("codeMsg", "Logged in, but couldn't load your page. Reload.");
      return;
    }
    if (r.reason === "wrong") msg("codeMsg", `Wrong code. ${r.triesLeft} ${r.triesLeft === 1 ? "try" : "tries"} left.`);
    else if (r.reason === "taken") msg("codeMsg", "That email was just linked to another name. Go back and check, or ask the organiser.");
    else if (r.reason === "expired" || r.reason === "nocode") msg("codeMsg", "That code has expired. Go back and ask for a new one.");
    else if (r.reason === "busy") msg("codeMsg", "Lots of people are logging in right now. Try again in a few seconds.");
    else msg("codeMsg", "Something went wrong. Try again.");
  });
  $("backBtn").addEventListener("click", () => { msg("loginMsg", ""); show("vLogin"); });

  /* ---------- logged in ---------- */
  async function loadMe(token) {
    const r = await api({ action: "me", token });
    if (!r.ok) {
      if (r.reason === "login") { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(ME_KEY); return false; }
      return !$("vMe").hidden;                    // offline/busy: keep showing the saved copy
    }
    localStorage.setItem(ME_KEY, JSON.stringify(r));
    render(r);
    return true;
  }

  function render(r) {
    $("hello").textContent = `Hi, ${r.name.split(" ")[0]} 👋`;
    const first = r.recipient ? r.recipient.name.split(" ")[0] : "";
    $("recipient").textContent = r.recipient ? r.recipient.name : "Draw coming soon";
    $("theirWishTitle").textContent = r.recipient ? `${first}'s wishlist` : "Their wishlist";
    const tw = $("theirWish");
    const has = r.recipient && r.recipient.wishlist.trim();
    tw.textContent = has ? r.recipient.wishlist : r.recipient ? `${first} hasn't added a wishlist yet. Check back later.` : "You'll see it here after the draw.";
    tw.classList.toggle("empty", !has);
    if (document.activeElement !== $("myWish")) $("myWish").value = r.wishlist || "";
    $("wishCount").textContent = $("myWish").value.length;
    show("vMe");
  }

  $("myWish").addEventListener("input", () => { $("wishCount").textContent = $("myWish").value.length; msg("wishMsg", ""); });
  $("wishForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    busy($("saveBtn"), true, "Saving…");
    const r = await api({ action: "saveWish", token: localStorage.getItem(TOKEN_KEY), wishlist: $("myWish").value });
    busy($("saveBtn"), false, "Save wishlist");
    if (r.ok) {
      msg("wishMsg", "Saved ✓", "ok");
      const cached = JSON.parse(localStorage.getItem(ME_KEY) || "null");
      if (cached) { cached.wishlist = $("myWish").value; localStorage.setItem(ME_KEY, JSON.stringify(cached)); }
    }
    else if (r.reason === "login") { localStorage.removeItem(TOKEN_KEY); location.reload(); }
    else msg("wishMsg", "Couldn't save. Try again.");
  });

  $("logoutBtn").addEventListener("click", async () => {
    const token = localStorage.getItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(ME_KEY);
    show("vLoading"); $("loadingMsg").textContent = "Logging out…";
    if (token) await api({ action: "logout", token });
    location.reload();
  });

  start();
})();
