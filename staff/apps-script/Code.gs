/**
 * Staff Secret Santa · CDAC Mumbai — Google Apps Script server
 *
 * Sheet "Staff" (you type the names in column A; the script does the rest):
 *   Name | Email | Gives a gift to | Wishlist | Code | Code expires | Code tries | Session | Session expires | Last login | Pending email
 *
 * Login: pick your name, type your email, and a 6-digit code is emailed there.
 *   - First login: the email is saved to that name once the code is entered.
 *   - After that, only that email can log in as that name.
 * Someone claimed the wrong name? Clear their Email cell (column B).
 * Columns E–K are internal: leave them alone.
 *
 * Menu "🎁 Staff Santa": Make the draw / Check the draw / Log everyone out.
 */

const SHEET = 'Staff';
const HEAD = ['Name', 'Email', 'Gives a gift to', 'Wishlist', 'Code', 'Code expires', 'Code tries', 'Session', 'Session expires', 'Last login', 'Pending email'];
const C = { name: 1, email: 2, recipient: 3, wish: 4, code: 5, codeExp: 6, tries: 7, session: 8, sessionExp: 9, lastLogin: 10, pending: 11 };
const CODE_MINUTES = 10;
const MAX_CODE_TRIES = 5;
const SESSION_DAYS = 30;
const WISH_MAX = 600;
const EVENT_NAME = 'Staff Secret Santa · CDAC Mumbai';
const ALLOWED_DOMAINS = [];   // e.g. ['cdac.in'] to accept only those emails; empty = any email
const SITE_URL = 'https://sahilkarande.github.io/secretsanta/staff/';
const TZ = 'Asia/Kolkata';

/* ---------- one-time setup + menu ---------- */

/** Run once from the editor: creates the Staff tab with headers. Then type names + emails. */
function setup() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(SHEET);
  if (!sh) sh = ss.insertSheet(SHEET, 0);
  sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold').setBackground('#fde68a');
  sh.setFrozenRows(1);
  sh.getRange('E:K').setFontColor('#9ca3af');
  ss.getSheets().forEach((s) => { if (s.getName() !== SHEET && s.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s); });
  Logger.log('Done. Type the names in column A, then use 🎁 Staff Santa → Make the draw.');
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('🎁 Staff Santa')
    .addItem('Make the draw', 'menuDraw')
    .addItem('Check the draw', 'menuCheck')
    .addItem('Log everyone out', 'menuLogoutAll')
    .addToUi();
}

function menuDraw() {
  const ui = SpreadsheetApp.getUi();
  ROWS = null;
  const staff = read_();
  if (staff.length < 3) { ui.alert('Add at least 3 names first.'); return; }
  if (staff.some((s) => s.recipient)) {
    if (ui.alert('Redo the draw?', 'Everyone gets a new person. Anyone who already looked will see a different name.', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  }
  const n = staff.length, order = staff.map((_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * i); [order[i], order[j]] = [order[j], order[i]]; } // Sattolo: one chain, nobody gets themselves
  const sh = sheet_();
  sh.getRange(2, C.recipient, last_(staff) - 1, 1).setValues(fillRecipients_(staff, order));
  SpreadsheetApp.flush();
  CacheService.getScriptCache().remove('names');
  ROWS = null;
  ui.alert(check_(read_()));
}

function menuCheck() { ROWS = null; SpreadsheetApp.getUi().alert(check_(read_())); }

const last_ = (staff) => Math.max(...staff.map((s) => s.row));
/** Column C values for rows 2..last (blank rows stay blank). */
function fillRecipients_(staff, order) {
  const col = Array.from({ length: last_(staff) - 1 }, () => ['']);
  staff.forEach((s, i) => { col[s.row - 2] = [staff[order[i]].name]; });
  return col;
}

function menuLogoutAll() {
  const sh = sheet_(), last = sh.getLastRow();
  if (last > 1) sh.getRange(2, C.session, last - 1, 2).clearContent();
  SpreadsheetApp.getUi().alert('Everyone is logged out.');
}

function check_(staff) {
  const names = new Set(staff.map((s) => s.name)), seen = new Set();
  for (const s of staff) {
    if (!s.recipient) return `✗ ${s.name} has no one yet. Use Make the draw.`;
    if (s.recipient === s.name) return `✗ ${s.name} has themselves.`;
    if (!names.has(s.recipient)) return `✗ ${s.name}'s person "${s.recipient}" isn't in the list.`;
    if (seen.has(s.recipient)) return `✗ ${s.recipient} is picked twice.`;
    seen.add(s.recipient);
  }
  const notYet = staff.filter((s) => !s.email).map((s) => s.name);
  return `✓ Draw OK: ${staff.length} people, nobody has themselves, everyone gets exactly one.`
    + (notYet.length ? `\n\nNot logged in yet (${notYet.length}): ${notYet.join(', ')}` : `\n\nEveryone has logged in.`);
}

/* ---------- web app ---------- */

/** Name list for the login page. Cached for 2 minutes so page loads don't hit the sheet. */
function doGet() {
  try {
    const cache = CacheService.getScriptCache();
    const hit = cache.get('names');
    if (hit) return ContentService.createTextOutput(hit).setMimeType(ContentService.MimeType.JSON);
    ROWS = null;
    const staff = read_();
    const out = JSON.stringify({ ok: true, names: staff.map((s) => s.name).sort((a, b) => a.localeCompare(b)), drawn: staff.length > 0 && staff.every((s) => s.recipient) });
    cache.put('names', out, 120);
    return ContentService.createTextOutput(out).setMimeType(ContentService.MimeType.JSON);
  } catch (e) { return json_({ ok: false, reason: 'error' }); }
}

/* Only the two steps that claim or change a login wait in line (one at a time).
   Viewing your page, saving a wishlist and logging out run in parallel. */
const LOCKED = { sendCode: sendCode_, verify: verify_ };
const OPEN = { me: me_, saveWish: saveWish_, logout: logout_ };

function doPost(e) {
  ROWS = null;
  let b;
  try { b = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return json_({ ok: false, reason: 'bad_request' }); }
  try {
    if (OPEN[b.action]) return json_(OPEN[b.action](b));
    if (!LOCKED[b.action]) return json_({ ok: false, reason: 'bad_request' });
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(25000)) return json_({ ok: false, reason: 'busy' });
    try { return json_(LOCKED[b.action](b)); } finally { lock.releaseLock(); }
  } catch (err) {
    return json_({ ok: false, reason: 'error' });
  }
}

function sendCode_(b) {
  const s = byName_(b.name);
  if (!s) return { ok: false, reason: 'unknown' };
  const email = norm_(b.email);
  if (!validEmail_(email)) return { ok: false, reason: 'bademail' };
  if (ALLOWED_DOMAINS.length && !ALLOWED_DOMAINS.includes(email.split('@')[1])) return { ok: false, reason: 'domain', domains: ALLOWED_DOMAINS };
  if (s.email && email !== s.email) return { ok: false, reason: 'claimed' };
  if (!s.email && read_().some((x) => x.email === email)) return { ok: false, reason: 'taken' };
  const now = Date.now();
  if (s.codeExp && s.codeExp - now > (CODE_MINUTES - 1) * 60000) return { ok: false, reason: 'wait' }; // one code per minute
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const sh = sheet_();
  sh.getRange(s.row, C.code, 1, 3).setValues([[code, now + CODE_MINUTES * 60000, 0]]);
  sh.getRange(s.row, C.pending).setValue(email);
  MailApp.sendEmail({
    to: email,
    subject: `${code} is your Staff Secret Santa code`,
    htmlBody: `<div style="font-family:Arial,sans-serif;font-size:15px;color:#222">
      <p>Hi ${esc_(s.name.split(' ')[0])},</p>
      <p>Your login code for <b>${esc_(EVENT_NAME)}</b> is:</p>
      <p style="font-size:30px;letter-spacing:6px;font-weight:bold;margin:12px 0">${code}</p>
      <p>It works for ${CODE_MINUTES} minutes. If you didn't ask for it, ignore this email.</p>
      <p style="color:#888;font-size:13px">${SITE_URL}</p></div>`,
    name: 'Staff Secret Santa',
  });
  return { ok: true };
}

function verify_(b) {
  const s = byName_(b.name);
  if (!s || !s.code) return { ok: false, reason: 'nocode' };
  const sh = sheet_();
  if (Date.now() > s.codeExp) { sh.getRange(s.row, C.code, 1, 3).clearContent(); return { ok: false, reason: 'expired' }; }
  if (String(b.code || '').replace(/\D/g, '') !== s.code) {
    const tries = s.tries + 1;
    if (tries >= MAX_CODE_TRIES) { sh.getRange(s.row, C.code, 1, 3).clearContent(); return { ok: false, reason: 'expired' }; }
    sh.getRange(s.row, C.tries).setValue(tries);
    return { ok: false, reason: 'wrong', triesLeft: MAX_CODE_TRIES - tries };
  }
  if (!s.email) {
    // first login: lock this email to the name (unless someone else just took it)
    if (!s.pending || read_().some((x) => x.email === s.pending)) { sh.getRange(s.row, C.code, 1, 3).clearContent(); return { ok: false, reason: 'taken' }; }
    sh.getRange(s.row, C.email).setValue(s.pending);
  }
  sh.getRange(s.row, C.pending).clearContent();
  const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  sh.getRange(s.row, C.code, 1, 6).setValues([['', '', '', hash_(token), Date.now() + SESSION_DAYS * 86400000,
    Utilities.formatDate(new Date(), TZ, 'dd-MM-yyyy HH:mm')]]);
  return { ok: true, token };
}

function me_(b) {
  const s = bySession_(b.token);
  if (!s) return { ok: false, reason: 'login' };
  const r = s.recipient ? byName_(s.recipient) : null;
  return { ok: true, name: s.name, wishlist: s.wish, recipient: r ? { name: r.name, wishlist: r.wish } : null };
}

function saveWish_(b) {
  const s = bySession_(b.token);
  if (!s) return { ok: false, reason: 'login' };
  const wish = String(b.wishlist || '').slice(0, WISH_MAX);
  sheet_().getRange(s.row, C.wish).setValue(wish.replace(/^[=+\-@]/, "'$&")); // no formulas
  return { ok: true };
}

function logout_(b) {
  const s = bySession_(b.token);
  if (s) sheet_().getRange(s.row, C.session, 1, 2).clearContent();
  return { ok: true };
}

/* ---------- helpers ---------- */

function sheet_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET);
  if (!sh) throw new Error('Run setup() first.');
  return sh;
}

let ROWS = null;   // one sheet read per request

function read_() {
  if (ROWS) return ROWS;
  const sh = sheet_(), last = sh.getLastRow();
  if (last < 2) return (ROWS = []);
  return ROWS = sh.getRange(2, 1, last - 1, HEAD.length).getValues().map((r, i) => ({
    row: i + 2,
    name: String(r[0]).trim(),
    email: norm_(r[1]),
    recipient: String(r[2]).trim(),
    wish: String(r[3]).replace(/^'/, ''),
    code: String(r[4]).trim(),
    codeExp: Number(r[5]) || 0,
    tries: Number(r[6]) || 0,
    session: String(r[7]).trim(),
    sessionExp: Number(r[8]) || 0,
    pending: norm_(r[10]),
  })).filter((s) => s.name);
}

const byName_ = (name) => read_().find((s) => s.name === String(name || '').trim());

function bySession_(token) {
  if (!token || String(token).length < 40) return null;
  const h = hash_(String(token));
  return read_().find((s) => s.session === h && s.sessionExp > Date.now()) || null;
}

function hash_(str) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, str).map((b) => ((b + 256) % 256).toString(16).padStart(2, '0')).join('');
}

const norm_ = (v) => String(v || '').trim().toLowerCase();
const validEmail_ = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const esc_ = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const json_ = (o) => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
