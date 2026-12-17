/**
 * Secret Santa 2026 · PGCP-BDA — Google Apps Script server
 *
 * The draw, birthdates and reveals live in this (private) Google Sheet.
 * The public website only ever receives ONE recipient name, and only after
 * the right birthdate for that student. Nothing secret is in the website files.
 *
 * Sheet "Students":
 *   Name | Birthdate (DD-MM-YYYY) | Gives a gift to | Revealed at | Wrong tries
 *
 * Organiser tips:
 *   - Who got whom: column C.
 *   - A student typed their birthdate wrong 5 times: set "Wrong tries" back to 0.
 *   - Let someone reveal again: clear their "Revealed at" cell.
 *   - Menu "🎅 Secret Santa" → Make a new draw / Check the draw.
 */

const SHEET_NAME = 'Students';
const MAX_TRIES = 5;
const HEAD = ['Name', 'Birthdate (DD-MM-YYYY)', 'Gives a gift to', 'Revealed at', 'Wrong tries'];
const COL = { name: 1, dob: 2, recipient: 3, revealedAt: 4, tries: 5 };
const TZ = 'Asia/Kolkata';

/* Used once by setup(). [name, birthdate DD-MM-YYYY or '']
   This public copy has no birthdates; the organiser's private copy does. */
const SEED = [
  ["Aayush Chaudhary", ""],
  ["Abhay Lahane", ""],
  ["Ankita Hiwale", ""],
  ["Anoop Mishra", ""],
  ["Ansh Pathak", ""],
  ["Anuj Ghogare", ""],
  ["Aryan Yadav", ""],
  ["Asmita Kiran Jadhav", ""],
  ["Atharv Jadhav", ""],
  ["Barun Das", ""],
  ["Chirag Chawade", ""],
  ["Durgesh Borole", ""],
  ["Garima Sahu", ""],
  ["Hansal Tamrakar", ""],
  ["Harsh Jadhav", ""],
  ["Harshavardhan Dhole", ""],
  ["Ishan Srivastav", ""],
  ["Khushi Joshi", ""],
  ["Komal Londhe", ""],
  ["Krunal Sahare", ""],
  ["Kshitij Jaiswal", ""],
  ["Mann Kothari", ""],
  ["Mayur Kakade", ""],
  ["Nandini Ahire", ""],
  ["Neha Gupta", ""],
  ["Nikita Ghatol", ""],
  ["Nirbhay Rane", ""],
  ["Nitin Jain", ""],
  ["Nitin Kolhe", ""],
  ["Om Barde", ""],
  ["Poorva Verma", ""],
  ["Prachi Sangale", ""],
  ["Pranav Kailas Shinde", ""],
  ["Pranav Todkari", ""],
  ["Prathamesh Gawande", ""],
  ["Prathamesh Ingle", ""],
  ["Pratik Ghadge", ""],
  ["Pratik Hadwale", ""],
  ["Priya Jadhav", ""],
  ["Rajiv Ranjan", ""],
  ["Rajveer Kumar Sarraf", ""],
  ["Rishika Deshmukh", ""],
  ["Rohit Salunkhe", ""],
  ["Rugved Zade", ""],
  ["Rutik Dhere", ""],
  ["Sakshi Rokade", ""],
  ["Samiksha Bhashte", ""],
  ["Sanskruti Shinde", ""],
  ["Santosh Kumbhar", ""],
  ["Sarang Sawant", ""],
  ["Sarvesh Danke", ""],
  ["Sameena Shaik", ""],
  ["Shambhuraditya Pawar", ""],
  ["Sharat Mohakud", ""],
  ["Shraddha Kadam", ""],
  ["Shravani Mhatre", ""],
  ["Shriyash Joshi", ""],
  ["Shruja Mhatre", ""],
  ["Shruti Hulke", ""],
  ["Siddhant Waghmare", ""],
  ["Siddharth Desai", ""],
  ["Siddhi Patil", ""],
  ["Siddhika Jadhav", ""],
  ["Somya Patil", ""],
  ["Sourabh Patil", ""],
  ["Sujay Nevase", ""],
  ["Sumit Sahni", ""],
  ["Sumit Borade", ""],
  ["Surabhi Pilane", ""],
  ["Sushilkumar Pawar", ""],
  ["Suyash Garje", ""],
  ["Tanashree Done", ""],
  ["Tanishq Chand", ""],
  ["Tanmay Navhade", ""],
  ["Tejas Jadhav", ""],
  ["Udit Singh", ""],
  ["Umang Kumar", ""],
  ["Utkarsh Tiwari", ""],
  ["Uttkarsh Chavan", ""],
  ["Vaishnavi Gade", ""],
  ["Vaishnav Dhanwate", ""],
  ["Vaishnavi Paygude", ""],
  ["Vidhi Bopche", ""],
  ["Vikas Gaikwad", ""],
  ["Vinayak Rajendra Gund", ""],
  ["Yuvraj Bidarkote", ""],
  ["Niket Anavkar", ""],
];

/* ------------------------------------------------------------------ */
/* Sheet menu + setup                                                  */
/* ------------------------------------------------------------------ */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('🎅 Secret Santa')
    .addItem('Make a new draw', 'menuMakeDraw')
    .addItem('Check the draw', 'menuCheckDraw')
    .addToUi();
}

/** Run once from the Apps Script editor: builds the sheet and makes the draw. */
function setup() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (sh && sh.getLastRow() > 1) {
    Logger.log('The Students sheet already has data. Nothing changed.');
    return;
  }
  if (!sh) sh = ss.insertSheet(SHEET_NAME, 0);
  sh.clear();
  sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold').setBackground('#fde68a');
  sh.getRange('B:B').setNumberFormat('@');           // keep birthdates as plain text
  const rows = SEED.map(([name, dob]) => [name, dob || '', '', '', 0]);
  sh.getRange(2, 1, rows.length, HEAD.length).setValues(rows);
  sh.setFrozenRows(1);
  sh.autoResizeColumns(1, HEAD.length);
  const others = ss.getSheets().filter((s) => s.getName() !== SHEET_NAME && s.getLastRow() === 0);
  others.forEach((s) => ss.deleteSheet(s));
  makeDraw_(sh);
  Logger.log(`Done: ${rows.length} students and a new draw. Now deploy as a web app.`);
}

function menuMakeDraw() {
  const ui = SpreadsheetApp.getUi();
  const sh = sheet_();
  const revealed = readStudents_(sh).filter((s) => s.revealedAt).length;
  const warn = revealed ? `\n\n⚠️ ${revealed} student(s) already revealed. Their names become wrong.` : '';
  const ok = ui.alert('Make a new draw?', `Everyone's recipient changes.${warn}`, ui.ButtonSet.YES_NO);
  if (ok !== ui.Button.YES) return;
  makeDraw_(sh);
  ui.alert('New draw made ✓');
}

function menuCheckDraw() {
  SpreadsheetApp.getUi().alert(checkDraw_(readStudents_(sheet_())));
}

/* ------------------------------------------------------------------ */
/* Draw                                                                */
/* ------------------------------------------------------------------ */

/** Sattolo's algorithm: one gift chain through everyone, nobody gets themselves. */
function makeDraw_(sh) {
  const students = readStudents_(sh);
  const n = students.length;
  if (n < 3) throw new Error('Need at least 3 students.');
  const order = students.map((_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * i);
    [order[i], order[j]] = [order[j], order[i]];
  }
  students.forEach((s, i) => sh.getRange(s.row, COL.recipient).setValue(students[order[i]].name));
  SpreadsheetApp.flush();
  const msg = checkDraw_(readStudents_(sh));
  if (!msg.startsWith('✓')) throw new Error(msg);
}

function checkDraw_(students) {
  const names = new Set(students.map((s) => s.name));
  const seen = new Set();
  for (const s of students) {
    if (!s.recipient) return `✗ ${s.name} has no recipient.`;
    if (s.recipient === s.name) return `✗ ${s.name} has themselves.`;
    if (!names.has(s.recipient)) return `✗ ${s.name}'s recipient "${s.recipient}" is not a student.`;
    if (seen.has(s.recipient)) return `✗ ${s.recipient} is assigned twice.`;
    seen.add(s.recipient);
  }
  const noDob = students.filter((s) => !s.dob).map((s) => s.name);
  return `✓ Draw OK: ${students.length} students, nobody has themselves, everyone gets exactly one person.`
    + (noDob.length ? `\n\nNo birthdate (they can't reveal online, tell them yourself):\n${noDob.join(', ')}` : '');
}

/* ------------------------------------------------------------------ */
/* Web app                                                             */
/* ------------------------------------------------------------------ */

/** GET ?action=status → names + who has revealed (no recipients, no birthdates). */
function doGet(e) {
  try {
    const students = readStudents_(sheet_());
    return json_({
      ok: true,
      total: students.length,
      revealed: students.filter((s) => s.revealedAt).length,
      students: students.map((s) => ({ name: s.name, revealed: !!s.revealedAt, hasDob: !!s.dob })),
    });
  } catch (err) {
    return json_({ ok: false, reason: 'error' });
  }
}

/** POST {action:"reveal", name, dob} → the recipient, once, if the birthdate matches. */
function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (body.action !== 'reveal') return json_({ ok: false, reason: 'bad_request' });

    const sh = sheet_();
    const name = String(body.name || '').trim();
    const s = readStudents_(sh).find((x) => x.name === name);
    if (!s) return json_({ ok: false, reason: 'unknown' });
    if (s.revealedAt) return json_({ ok: false, reason: 'already' });
    if (!s.dob) return json_({ ok: false, reason: 'nodob' });
    if (s.tries >= MAX_TRIES) return json_({ ok: false, reason: 'locked' });
    if (!s.recipient) return json_({ ok: false, reason: 'nodraw' });

    const given = normDob_(body.dob);
    if (!given || given !== s.dob) {
      const tries = s.tries + 1;
      sh.getRange(s.row, COL.tries).setValue(tries);
      return json_({ ok: false, reason: tries >= MAX_TRIES ? 'locked' : 'wrong', triesLeft: Math.max(0, MAX_TRIES - tries) });
    }

    sh.getRange(s.row, COL.revealedAt).setValue(Utilities.formatDate(new Date(), TZ, 'dd-MM-yyyy HH:mm'));
    return json_({ ok: true, recipient: s.recipient });
  } catch (err) {
    return json_({ ok: false, reason: 'error' });
  } finally {
    lock.releaseLock();
  }
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function sheet_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_NAME);
  if (!sh) throw new Error('Run setup() first.');
  return sh;
}

function readStudents_(sh) {
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, HEAD.length).getValues()
    .map((r, i) => ({
      row: i + 2,
      name: String(r[0]).trim(),
      dob: normDob_(r[1]),
      recipient: String(r[2]).trim(),
      revealedAt: r[3],
      tries: Number(r[4]) || 0,
    }))
    .filter((s) => s.name);
}

/** Date cell, "DD-MM-YYYY", "D/M/YYYY", "YYYY-MM-DD" → "YYYY-MM-DD" (day first). */
function normDob_(v) {
  if (v instanceof Date && !isNaN(v)) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  const str = String(v || '').trim();
  let m = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  let y, mo, d;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else if ((m = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/))) { d = +m[1]; mo = +m[2]; y = +m[3]; }
  else return '';
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return '';
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
