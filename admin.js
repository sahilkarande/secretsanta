/* =========================================================
   Secret Santa admin panel
   - The full draw and all codes are locked inside config.js with
     the organiser passcode; they are only unlocked in memory here.
   - Changes are saved (still locked) in this browser first. To
     publish them, download config.js and replace the file.
   ========================================================= */
(() => {
  "use strict";

  const Core = window.SantaCore;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const TEMPLATE_KEY = "ss26.msgTemplate";

  let cfg = Core.getConfig();
  let secrets = null;               // { map, codes, pass } — memory only, never stored
  const sentThisSession = new Set();

  /* ---------- helpers ---------- */
  let toastTimer;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 3200);
  }

  function busy(text) {
    $("#busy").hidden = !text;
    if (text) $("#busyText").textContent = text;
  }

  function persist(next) {
    cfg = next;
    if (Core.sameAsFile(cfg)) Core.clearDraft();
    else Core.saveDraft(cfg);
  }

  /** Save public-only fields (dates, gifts); nothing to re-lock. */
  function savePublic(changes, msg) {
    persist({ ...cfg, ...changes });
    renderAll();
    toast(msg);
  }

  /** Re-lock after the draw, codes, names or passcode changed. */
  async function relock(nextCfg, nextSecrets, opts, msg) {
    try {
      busy("Locking…");
      const locked = await Core.lockDraw(nextCfg, nextSecrets, {
        ...opts,
        onProgress: (d, n) => busy(`Locking codes… ${d} / ${n}`),
      });
      secrets = nextSecrets;
      persist(locked);
      renderAll();
      toast(msg);
    } catch (err) {
      console.error(err);
      toast("⚠️ Something went wrong while locking. Nothing was changed.");
    } finally {
      busy(null);
    }
  }

  function download(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = Object.assign(document.createElement("a"), { href: url, download: name });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch {
      const ta = Object.assign(document.createElement("textarea"), { value: text });
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    }
  }

  /* ---------- login / setup ---------- */
  function showApp() {
    $("#login").hidden = true;
    $("#app").hidden = false;
    renderAll();
  }

  if (!Core.cryptoAvailable()) {
    $("#loginForm").innerHTML = `<div class="login-ico">⚠️</div><h1>Can't open here</h1>
      <p class="muted">This browser blocks the encryption the admin page needs. Open the site over https, e.g. the GitHub Pages link.</p>`;
  } else if (!Core.isReady(cfg)) {
    $("#loginForm").hidden = true;
    $("#setupForm").hidden = false;
  }

  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const pass = $("#passInput").value;
    $("#loginBtn").disabled = true;
    $("#loginBtn").textContent = "Unlocking…";
    const s = await Core.openAdmin(cfg, pass);
    $("#loginBtn").disabled = false;
    $("#loginBtn").textContent = "Unlock";
    if (!s) {
      $("#loginError").hidden = false;
      $("#passInput").select();
      return;
    }
    secrets = { map: s.map, codes: s.codes, pass };
    $("#passInput").value = "";
    showApp();
  });

  $("#setupForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const a = $("#setupPass").value, b = $("#setupPass2").value;
    const err = $("#setupError");
    if (a !== b) { err.textContent = "The two passcodes don't match."; err.hidden = false; return; }
    if (cfg.students.length < 3) { err.textContent = "config.js needs at least 3 students."; err.hidden = false; return; }
    err.hidden = true;
    const n = cfg.students.length;
    const next = { map: Core.newDraw(n), codes: cfg.students.map(() => Core.randomCode()), pass: a };
    await relock(cfg, next, { newDraw: true }, `🎉 Draw and ${n} codes created.`);
    if (secrets) { e.target.reset(); showApp(); }
  });

  $("#lockBtn").addEventListener("click", () => { secrets = null; location.reload(); });

  /* ---------- tabs ---------- */
  $("#tabs").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-tab]");
    if (!btn) return;
    $$("#tabs button").forEach((b) => b.setAttribute("aria-selected", String(b === btn)));
    $$(".a-panel").forEach((p) => (p.hidden = p.dataset.panel !== btn.dataset.tab));
  });

  /* ---------- status banner ---------- */
  function renderStatus() {
    const el = $("#status");
    if (Core.sameAsFile(cfg)) {
      el.className = "a-status ok";
      el.innerHTML = `<p>✅ <b>Published.</b> These settings match <code>config.js</code>. Every device uses the same draw and codes.</p>`;
      return;
    }
    const f = Core.FILE_CONFIG;
    const drawChanged = !f || f.drawId !== cfg.drawId;
    el.className = "a-status draft";
    el.innerHTML = `<p>✏️ <b>Unpublished changes</b> are saved in this browser only${drawChanged ? ", including a <b>new draw</b>" : ""}.
      Download <code>config.js</code>, replace the file in your GitHub repo and push. The file is safe to publish: the draw and codes inside are locked.</p>
      <button class="btn btn-primary btn-sm" id="publishBtn">Download config.js</button>`;
    $("#publishBtn").addEventListener("click", () => {
      download("config.js", Core.toConfigFile(cfg), "text/javascript");
      toast("📥 config.js downloaded. Replace the old one in the repo and push.");
    });
  }

  /* ---------- draw ---------- */
  function renderDraw() {
    const names = cfg.students;
    const { map } = secrets;
    const revealed = Core.getRevealed(cfg);
    const n = names.length;

    const noSelf = map.every((r, i) => r !== i);
    const unique = new Set(map).size === n;
    let len = 0, i = 0;
    do { i = map[i]; len++; } while (i !== 0 && len <= n);
    $("#drawChecks").innerHTML = [
      [noSelf, "Nobody has themselves"],
      [unique, "Every recipient is different"],
      [len === n, `One gift chain through all ${n}`],
    ].map(([ok, label]) => `<span class="${ok ? "" : "bad"}">${ok ? "✓" : "✗"} ${label}</span>`).join("");
    $("#drawSummary").textContent = `${n} students · ${revealed.size} revealed in this browser`;

    const showing = $("#showNames").checked;
    const q = $("#drawSearch").value.trim().toLowerCase();
    const rows = names.map((giver, idx) => ({ giver, recipient: names[map[idx]], seen: revealed.has(idx) }))
      .filter((r) => !q || r.giver.toLowerCase().includes(q) || (showing && r.recipient.toLowerCase().includes(q)))
      .sort((a, b) => a.giver.localeCompare(b.giver));
    $("#drawTable tbody").innerHTML = rows.length
      ? rows.map((r, k) => `<tr>
          <td>${k + 1}</td><td>${esc(r.giver)}</td><td class="arrow">→</td>
          <td class="recipient">${esc(r.recipient)}</td>
          <td><span class="pill ${r.seen ? "yes" : "no"}">${r.seen ? "Revealed" : "Not yet"}</span></td></tr>`).join("")
      : `<tr><td colspan="5" class="muted">No student matches "${esc(q)}".</td></tr>`;
  }
  $("#showNames").addEventListener("change", (e) => {
    $(".a-panel[data-panel=draw]").classList.toggle("hide-names", !e.target.checked);
    renderDraw();
  });
  $("#drawSearch").addEventListener("input", renderDraw);
  const csvLine = (cells) => cells.map((s) => `"${String(s).replace(/"/g, '""')}"`).join(",");
  $("#csvBtn").addEventListener("click", () => {
    const lines = [csvLine(["Giver", "Gives a gift to"])]
      .concat(cfg.students.map((g, i) => csvLine([g, cfg.students[secrets.map[i]]])).sort());
    download("secret-santa-draw.csv", "﻿" + lines.join("\r\n"), "text/csv");
    toast("📥 Draw downloaded. Keep it private!");
  });

  /* ---------- codes ---------- */
  const siteLink = () => new URL("./", location.href).href;
  function defaultTemplate() {
    const day = Core.formats(cfg)["event-day"];
    return `Hi {name}! 🎅 Your Secret Santa code is {code}\nOpen {link}, pick your name and enter this code to see who you're gifting. Keep it secret until ${day}! 🤫`;
  }
  function message(i) {
    const tpl = $("#msgTemplate").value || defaultTemplate();
    return tpl.replaceAll("{name}", cfg.students[i].split(" ")[0])
      .replaceAll("{code}", secrets.codes[i])
      .replaceAll("{link}", siteLink());
  }
  function renderCodes() {
    const q = $("#codesSearch").value.trim().toLowerCase();
    const rows = cfg.students.map((name, i) => ({ name, i }))
      .filter((r) => !q || r.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
    $("#codesTable tbody").innerHTML = rows.length ? rows.map((r, k) => `<tr>
        <td>${k + 1}</td>
        <td>${esc(r.name)}</td>
        <td class="code-cell">${esc(secrets.codes[r.i])}</td>
        <td class="actions">
          <button class="btn-xs ${sentThisSession.has(r.i) ? "done" : ""}" data-copy="${r.i}">${sentThisSession.has(r.i) ? "✓ Copied" : "Copy message"}</button>
          <a class="btn-xs wa" data-wa="${r.i}" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(message(r.i))}">WhatsApp</a>
        </td>
        <td><button class="btn-xs" data-regen="${r.i}" title="Give ${esc(r.name)} a new code">New code</button></td>
      </tr>`).join("")
      : `<tr><td colspan="5" class="muted">No student matches "${esc(q)}".</td></tr>`;
  }
  $("#codesSearch").addEventListener("input", renderCodes);
  $("#showCodes").addEventListener("change", (e) => $(".a-panel[data-panel=codes]").classList.toggle("hide-names", !e.target.checked));
  $("#msgTemplate").addEventListener("input", (e) => {
    Core.store.set(TEMPLATE_KEY, e.target.value);
    renderCodes();
  });
  $("#codesTable").addEventListener("click", async (e) => {
    const c = e.target.closest("[data-copy]");
    const w = e.target.closest("[data-wa]");
    const r = e.target.closest("[data-regen]");
    if (c) {
      const i = Number(c.dataset.copy);
      if (await copy(message(i))) { sentThisSession.add(i); renderCodes(); toast(`📋 Message for ${cfg.students[i]} copied.`); }
      else toast("⚠️ Couldn't copy. Select the code and copy it by hand.");
    } else if (w) {
      sentThisSession.add(Number(w.dataset.wa));
      setTimeout(renderCodes, 300);
    } else if (r) {
      const i = Number(r.dataset.regen);
      if (!confirm(`Give ${cfg.students[i]} a new code?\n\nTheir old code stops working once you publish. Their recipient stays the same.`)) return;
      const codes = [...secrets.codes];
      codes[i] = Core.randomCode();
      await relock(cfg, { ...secrets, codes }, { reseal: [i] }, `🔑 New code for ${cfg.students[i]}: send it to them.`);
    }
  });
  $("#codesCsvBtn").addEventListener("click", () => {
    const lines = [csvLine(["Student", "Code", "Message"])]
      .concat(cfg.students.map((nm, i) => ({ nm, i })).sort((a, b) => a.nm.localeCompare(b.nm))
        .map(({ nm, i }) => csvLine([nm, secrets.codes[i], message(i)])));
    download("secret-santa-codes.csv", "﻿" + lines.join("\r\n"), "text/csv");
    toast("📥 Codes downloaded. Keep this file private!");
  });

  /* ---------- students ---------- */
  const namesText = (list) => list.join(", ");
  function renderNamesPreview() {
    const { names, duplicates } = Core.parseNames($("#namesInput").value);
    const old = new Set(cfg.students.map((s) => s.toLowerCase()));
    const removed = cfg.students.filter((s) => !names.some((x) => x.toLowerCase() === s.toLowerCase()));
    $("#namesCount").innerHTML = `${names.length} students <span>(currently ${cfg.students.length})</span>`;
    const warns = [];
    if (duplicates.length) warns.push(`Duplicates removed: ${duplicates.map(esc).join(", ")}`);
    if (removed.length) warns.push(`Will be removed: ${removed.map(esc).join(", ")}`);
    if (names.length < 3) warns.push("You need at least 3 students for a Secret Santa.");
    $("#namesWarn").hidden = !warns.length;
    $("#namesWarn").innerHTML = warns.join("<br>");
    $("#namesPreview").innerHTML = names.map((nm) => `<span class="${old.has(nm.toLowerCase()) ? "" : "new"}">${esc(nm)}</span>`).join("");
    return names;
  }
  $("#namesInput").addEventListener("input", renderNamesPreview);
  $("#namesSort").addEventListener("click", () => {
    const { names } = Core.parseNames($("#namesInput").value);
    $("#namesInput").value = namesText(names.sort((a, b) => a.localeCompare(b)));
    renderNamesPreview();
  });
  $("#namesReset").addEventListener("click", () => { $("#namesInput").value = namesText(cfg.students); renderNamesPreview(); });
  $("#namesSave").addEventListener("click", async () => {
    const names = renderNamesPreview();
    if (names.length < 3) { toast("⚠️ Add at least 3 students."); return; }
    if (JSON.stringify(names) === JSON.stringify(cfg.students)) { toast("No changes to save."); return; }
    const byName = new Map(cfg.students.map((s, i) => [s.toLowerCase(), secrets.codes[i]]));
    const codes = names.map((nm) => byName.get(nm.toLowerCase()) || Core.randomCode());
    const fresh = names.filter((nm) => !byName.has(nm.toLowerCase())).length;
    const ok = confirm(`Save ${names.length} students?\n\nThis makes a NEW draw: everyone's recipient changes.`
      + (fresh ? `\n${fresh} new student(s) get a new code. Everyone else keeps theirs.` : "\nEveryone keeps their code."));
    if (!ok) return;
    await relock({ ...cfg, students: names, sealed: null }, { ...secrets, map: Core.newDraw(names.length), codes },
      { newDraw: true }, `✅ Saved ${names.length} students. New draw ready.`);
  });

  /* ---------- dates ---------- */
  function fillDates() {
    const [day, time = "00:00"] = cfg.eventDate.split("T");
    $("#launchDate").value = cfg.launchDate;
    $("#eventDay").value = day;
    $("#eventTime").value = time;
    $("#budgetMin").value = cfg.budgetMin;
    $("#budgetMax").value = cfg.budgetMax;
    previewDates();
  }
  function previewDates() {
    const f = Core.formats({
      ...cfg,
      launchDate: $("#launchDate").value || cfg.launchDate,
      eventDate: `${$("#eventDay").value || cfg.eventDate.slice(0, 10)}T${$("#eventTime").value || "00:00"}`,
      budgetMin: $("#budgetMin").value || 0,
      budgetMax: $("#budgetMax").value || 0,
    });
    $("#datesPreview").innerHTML = `Site will show: launched <b>${esc(f["launch-short"])}</b> · celebration <b>${esc(f["event-long"])}</b> at <b>${esc($("#eventTime").value || "00:00")} IST</b> · budget <b>${esc(f.budget)}</b>`;
  }
  $("#datesForm").addEventListener("input", previewDates);
  $("#datesForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const min = Number($("#budgetMin").value), max = Number($("#budgetMax").value);
    if (min > max) { toast("⚠️ Budget 'from' must be lower than 'up to'."); return; }
    if ($("#launchDate").value > $("#eventDay").value) { toast("⚠️ Launch date must be before the celebration."); return; }
    savePublic({
      launchDate: $("#launchDate").value,
      eventDate: `${$("#eventDay").value}T${$("#eventTime").value}`,
      budgetMin: min, budgetMax: max,
    }, "✅ Dates & budget saved.");
  });

  /* ---------- gifts ---------- */
  function giftRow(g = {}) {
    const cats = Object.entries(Core.CATEGORIES).map(([key, label]) =>
      `<label><input type="checkbox" value="${key}" ${(g.cat || []).includes(key) ? "checked" : ""}/> ${esc(label)}</label>`).join("");
    const row = document.createElement("div");
    row.className = "a-gift";
    row.innerHTML = `
      <input class="a-input g-emoji" maxlength="4" value="${esc(g.emoji || "🎁")}" aria-label="Emoji" />
      <input class="a-input g-name" placeholder="Gift name" value="${esc(g.name)}" aria-label="Gift name" />
      <input class="a-input g-price" placeholder="₹200 – ₹400" value="${esc(g.price)}" aria-label="Price" />
      <button class="g-del" type="button" title="Remove this gift" aria-label="Remove ${esc(g.name || "gift")}">✕</button>
      <input class="a-input g-desc" placeholder="Short description" value="${esc(g.desc)}" aria-label="Description" />
      <div class="g-cats">${cats}</div>`;
    return row;
  }
  function fillGifts() {
    const list = $("#giftList");
    list.innerHTML = "";
    (cfg.gifts || []).forEach((g) => list.appendChild(giftRow(g)));
  }
  $("#giftAdd").addEventListener("click", () => {
    const row = giftRow();
    $("#giftList").prepend(row);
    $(".g-name", row).focus();
  });
  $("#giftList").addEventListener("click", (e) => {
    const del = e.target.closest(".g-del");
    if (!del) return;
    const row = del.closest(".a-gift");
    const name = $(".g-name", row).value || "this gift";
    if (confirm(`Remove "${name}"? (It's only gone once you press Save gift ideas.)`)) row.remove();
  });
  $("#giftSave").addEventListener("click", () => {
    const gifts = $$(".a-gift").map((row) => ({
      name: $(".g-name", row).value.trim(),
      emoji: $(".g-emoji", row).value.trim() || "🎁",
      price: $(".g-price", row).value.trim(),
      cat: $$(".g-cats input:checked", row).map((c) => c.value),
      desc: $(".g-desc", row).value.trim(),
    })).filter((g) => g.name);
    savePublic({ gifts }, `✅ Saved ${gifts.length} gift ideas.`);
  });

  /* ---------- settings ---------- */
  $("#passForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const a = $("#newPass").value, b = $("#newPass2").value;
    if (a !== b) { toast("⚠️ The two passcodes don't match."); return; }
    e.target.reset();
    await relock(cfg, { ...secrets, pass: a }, { reseal: [] }, "✅ Passcode changed. Publish config.js so it applies everywhere.");
  });
  $("#reshuffleBtn").addEventListener("click", async () => {
    if (!confirm("Make a completely new draw?\n\nEveryone's recipient changes. Codes stay the same. Students who already revealed will have the wrong name.")) return;
    await relock(cfg, { ...secrets, map: Core.newDraw(cfg.students.length) }, { newDraw: true }, "🔀 New draw created.");
  });
  $("#regenAllBtn").addEventListener("click", async () => {
    if (!confirm("Replace EVERY student's code?\n\nAll old codes stop working once you publish, and you'll need to send everyone their new code.")) return;
    sentThisSession.clear();
    await relock(cfg, { ...secrets, codes: cfg.students.map(() => Core.randomCode()) }, {}, "🔑 All codes replaced. Send everyone their new code.");
  });
  $("#resetRevealsBtn").addEventListener("click", () => {
    const n = Core.getRevealed(cfg).size;
    if (!confirm(`Reset ${n} reveal(s) in this browser? Every name unlocks again here. The draw stays the same.`)) return;
    Core.clearRevealed();
    renderAll();
    toast("↩️ Reveals reset in this browser.");
  });
  $("#discardBtn").addEventListener("click", () => {
    if (Core.sameAsFile(cfg)) { toast("Nothing to discard — you're already on config.js."); return; }
    if (!confirm("Discard all unpublished changes and go back to config.js?\n\nYou'll need to unlock again with the passcode stored in config.js.")) return;
    Core.clearDraft();
    location.reload();
  });

  /* ---------- boot ---------- */
  function renderAll() {
    if (!secrets) return;
    renderStatus();
    renderDraw();
    if (!$("#msgTemplate").value) $("#msgTemplate").value = Core.store.get(TEMPLATE_KEY, "") || defaultTemplate();
    renderCodes();
    $("#namesInput").value = namesText(cfg.students);
    renderNamesPreview();
    fillDates();
    fillGifts();
  }

  window.addEventListener("storage", (e) => {
    if (e.key === Core.KEYS.revealed && secrets) renderDraw();
  });
})();
