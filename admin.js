/* =========================================================
   Secret Santa admin panel
   Changes are saved in this browser first (the main site in the
   same browser uses them right away). To publish them to every
   device, download config.js and replace the file in the folder.
   ========================================================= */
(() => {
  "use strict";

  const Core = window.SantaCore;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  let cfg = Core.getConfig();

  /* ---------- helpers ---------- */
  let toastTimer;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 3200);
  }

  function save(changes, msg) {
    cfg = { ...cfg, ...changes };
    if (Core.sameAsFile(cfg)) Core.clearDraft();
    else Core.saveDraft(cfg);
    renderAll();
    toast(msg);
  }

  function download(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = Object.assign(document.createElement("a"), { href: url, download: name });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ---------- login ---------- */
  function unlocked() {
    try { return sessionStorage.getItem(Core.KEYS.adminSession) === cfg.adminPassHash; } catch { return false; }
  }
  function showApp() {
    $("#login").hidden = true;
    $("#app").hidden = false;
    renderAll();
  }
  $("#loginForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const pass = $("#passInput").value;
    if (Core.hashPass(pass) === cfg.adminPassHash) {
      try { sessionStorage.setItem(Core.KEYS.adminSession, cfg.adminPassHash); } catch { /* ignore */ }
      $("#loginError").hidden = true;
      showApp();
    } else {
      $("#loginError").hidden = false;
      $("#passInput").select();
    }
  });
  $("#lockBtn").addEventListener("click", () => {
    try { sessionStorage.removeItem(Core.KEYS.adminSession); } catch { /* ignore */ }
    location.reload();
  });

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
      el.innerHTML = `<p>✅ <b>Published.</b> These settings match <code>config.js</code>, so every device sees the same names, dates, gifts and draw.</p>`;
      return;
    }
    const f = Core.FILE_CONFIG;
    const drawChanged = !f || Core.drawId(f) !== Core.drawId(cfg);
    el.className = "a-status draft";
    el.innerHTML = `<p>✏️ <b>Unpublished changes</b> are saved in this browser only${drawChanged ? ", and they include a <b>new draw</b>" : ""}.
      To publish to every device, download <code>config.js</code> and replace the file in the site folder.</p>
      <button class="btn btn-primary btn-sm" id="publishBtn">Download config.js</button>`;
    $("#publishBtn").addEventListener("click", () => {
      download("config.js", Core.toConfigFile(cfg), "text/javascript");
      toast("📥 config.js downloaded. Replace the old one in the site folder.");
    });
  }

  /* ---------- draw ---------- */
  function renderDraw() {
    const names = cfg.students;
    const map = Core.getAssignment(cfg);
    const revealed = Core.getRevealed(cfg);
    const n = names.length;

    const noSelf = map.every((r, i) => r !== i);
    const unique = new Set(map).size === n;
    let len = 0, i = 0;
    if (n) do { i = map[i]; len++; } while (i !== 0 && len <= n);
    $("#drawChecks").innerHTML = [
      [noSelf, "Nobody has themselves"],
      [unique, "Every recipient is different"],
      [len === n, `One gift chain through all ${n}`],
    ].map(([ok, label]) => `<span class="${ok ? "" : "bad"}">${ok ? "✓" : "✗"} ${label}</span>`).join("");

    $("#drawSummary").textContent = `${n} students · ${revealed.size} revealed in this browser`;

    const q = $("#drawSearch").value.trim().toLowerCase();
    const rows = names.map((giver, idx) => ({ idx, giver, recipient: names[map[idx]], seen: revealed.has(idx) }))
      .filter((r) => !q || r.giver.toLowerCase().includes(q) || ($("#showNames").checked && r.recipient.toLowerCase().includes(q)))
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
  $(".a-panel[data-panel=draw]").classList.add("hide-names");
  $("#drawSearch").addEventListener("input", renderDraw);
  $("#csvBtn").addEventListener("click", () => {
    const map = Core.getAssignment(cfg);
    const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
    const lines = [["Giver", "Gives a gift to"].map(q).join(",")]
      .concat(cfg.students.map((g, i) => [g, cfg.students[map[i]]].map(q).join(",")).sort());
    download("secret-santa-draw.csv", "﻿" + lines.join("\r\n"), "text/csv");
    toast("📥 Draw downloaded as CSV. Keep it private!");
  });

  /* ---------- students ---------- */
  function namesText(list) { return list.join(", "); }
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
  $("#namesSave").addEventListener("click", () => {
    const names = renderNamesPreview();
    if (names.length < 3) { toast("⚠️ Add at least 3 students."); return; }
    if (JSON.stringify(names) === JSON.stringify(cfg.students)) { toast("No changes to save."); return; }
    const revealedCount = Core.getRevealed(cfg).size;
    const ok = confirm(`Save ${names.length} students?\n\nThis makes a NEW draw: everyone's recipient changes${revealedCount ? `, and the ${revealedCount} reveal(s) in this browser are cleared` : ""}.`);
    if (!ok) return;
    save({ students: names }, `✅ Saved ${names.length} students. New draw ready.`);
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
    save({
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
    save({ gifts }, `✅ Saved ${gifts.length} gift ideas.`);
    fillGifts();
  });

  /* ---------- settings ---------- */
  $("#passForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const a = $("#newPass").value, b = $("#newPass2").value;
    if (a !== b) { toast("⚠️ The two passcodes don't match."); return; }
    const hash = Core.hashPass(a);
    try { sessionStorage.setItem(Core.KEYS.adminSession, hash); } catch { /* ignore */ }
    e.target.reset();
    save({ adminPassHash: hash }, "✅ Passcode changed. Publish config.js so it applies everywhere.");
  });
  $("#reshuffleBtn").addEventListener("click", () => {
    if (!confirm("Make a completely new draw?\n\nEveryone's recipient changes. Students who already revealed will have the wrong name.")) return;
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    save({ drawSeed: seed }, "🔀 New draw created.");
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
    if (!confirm("Discard all unpublished changes and go back to config.js?")) return;
    Core.clearDraft();
    cfg = Core.getConfig();
    renderAll();
    toast("↩️ Back to the published settings.");
  });

  /* ---------- boot ---------- */
  function renderAll() {
    renderStatus();
    renderDraw();
    $("#namesInput").value = namesText(cfg.students);
    renderNamesPreview();
    fillDates();
    fillGifts();
  }

  // keep in sync if the site is open in another tab of this browser
  window.addEventListener("storage", (e) => {
    if (e.key === Core.KEYS.revealed) renderDraw();
  });

  if (unlocked()) showApp();
})();
