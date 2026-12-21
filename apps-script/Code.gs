/**
 * Secret Santa 2026 · CDAC Mumbai — Google Apps Script server
 *
 * The draw, birthdates and reveals live in this (private) Google Sheet.
 * The public website only ever receives ONE recipient name, and only after
 * the right birthdate for that student. Nothing secret is in the website files.
 *
 * Sheet "Students":
 *   Name | Birthdate (DD-MM-YYYY) | Gives a gift to | Revealed at | Wrong tries | Batch | PRN
 *
 * Login: a student with a PRN unlocks with the PRN; otherwise with the birthdate.
 *
 * Each batch has its own draw: students only get someone from their own batch.
 *
 * Organiser tips:
 *   - Who got whom: column C.
 *   - A student typed their birthdate wrong 5 times: set "Wrong tries" back to 0.
 *   - Let someone reveal again: clear their "Revealed at" cell.
 *   - Menu "🎅 Secret Santa" → Make draws for new batches / Redo one batch's draw / Check the draws.
 */

const SHEET_NAME = 'Students';
const MAX_TRIES = 5;
const HEAD = ['Name', 'Birthdate (DD-MM-YYYY)', 'Gives a gift to', 'Revealed at', 'Wrong tries', 'Batch', 'PRN'];
const COL = { name: 1, dob: 2, recipient: 3, revealedAt: 4, tries: 5, batch: 6, prn: 7 };
const TZ = 'Asia/Kolkata';
const DEFAULT_BATCH = 'PGCP-BDA Aug 2026';   // rows with an empty Batch cell
const AI_BATCH = 'PGCP-AI Aug 2026';

/* Used once by setup() on a brand-new sheet. [name, birthdate DD-MM-YYYY or '']
   This public copy has no birthdates. */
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

/* Added by addAiBatch(): [name, PRN]. AI students log in with their PRN.
   This public copy has no PRNs; the organiser's private copy does. */
const AI_STUDENTS = [
  ["Aditya Atole", ""],
  ["Aditya Ravindranth Sonwane", ""],
  ["Astha Pitambarwale", ""],
  ["Atharva Kasar", ""],
  ["Bhagyashri Nandkishor Chaudhari", ""],
  ["Bhakti Rulhe", ""],
  ["Darshan Subhash Patole", ""],
  ["Devanshie Jitendra Patel", ""],
  ["Divyanshi Singh", ""],
  ["Kajal Gunjal", ""],
  ["Kapil Gajanan Khondkar", ""],
  ["Keyur Ganorkar", ""],
  ["Kunal Manohar Deore", ""],
  ["Mansha Manglani", ""],
  ["Maulik Bipinbhai Savaliya", ""],
  ["Mayuri Shivhari Mandhare", ""],
  ["Mihir Ganpat Patil", ""],
  ["Moumita Basak", ""],
  ["Nirved Shukla", ""],
  ["Nisarga Milindkumar Thakarey", ""],
  ["Om Pankaj Jadhav", ""],
  ["Parag Sudhir Jawle", ""],
  ["Pawan Koli", ""],
  ["Prajakta Shashikant Sawant", ""],
  ["Prajwal Sanjay Wankhede", ""],
  ["Prasad Dattatray Jagdale", ""],
  ["Prathamesh Rajesh Sonar", ""],
  ["Prianshu Agrawal", ""],
  ["Prince Sharma", ""],
  ["Rajat Yogesh Dubey", ""],
  ["Ritik Chauhan", ""],
  ["Riya Kamalkumar Rathod", ""],
  ["Rohit Ganesh Rahatal", ""],
  ["Rutikesh Lalchand Pawar", ""],
  ["Sakshi Mandloi", ""],
  ["Saptarshi Sen", ""],
  ["Satish Achchelal Shakuntaladevi Yadav", ""],
  ["Sayali Sanjay Dudhane", ""],
  ["Shivam Rajendra Jagtap", ""],
  ["Shounak Sunil Kale", ""],
  ["Shreya Jain", ""],
  ["Shriraj Shashikant Mali", ""],
  ["Suyash Mahesh Mejari", ""],
  ["Swayam Ganvir", ""],
  ["Tarun Rathi", ""],
  ["Tejaswini Nitin Shelake", ""],
  ["Udayraj Umesh Chothave", ""],
  ["Uma Shankar", ""],
  ["Utsav Chaturvedi", ""],
  ["Vaishnavi Ravin Bele", ""],
  ["Vedangi Satish Patil", ""],
  ["Vikram Nagnath Shastri", ""],
  ["Vivek Sheshrao Sanap", ""],
  ["Yash Sopan Kangane", ""],
  ["Yash Sunil Kawade", ""],
];

/* ------------------------------------------------------------------ */
/* Sheet menu + one-time steps                                         */
/* ------------------------------------------------------------------ */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('🎅 Secret Santa')
    .addItem('Make draws for new batches', 'menuDrawNewBatches')
    .addItem('Redo one batch\'s draw…', 'menuRedoBatch')
    .addItem('Check the draws', 'menuCheckDraw')
    .addToUi();
}

/** Run once on a brand-new sheet from the Apps Script editor. */
function setup() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (sh && sh.getLastRow() > 1) { Logger.log('The Students sheet already has data. Nothing changed.'); return; }
  if (!sh) sh = ss.insertSheet(SHEET_NAME, 0);
  sh.clear();
  writeHeader_(sh);
  const rows = SEED.map(([name, dob]) => [name, dob || '', '', '', 0, DEFAULT_BATCH, '']);
  sh.getRange(2, 1, rows.length, HEAD.length).setValues(rows);
  sh.setFrozenRows(1);
  sh.autoResizeColumns(1, HEAD.length);
  makeDraw_(sh, DEFAULT_BATCH);
  Logger.log(`Done: ${rows.length} students and a new draw. Now deploy as a web app.`);
}

/** Run once from the Apps Script editor: adds the PGCP-AI batch and makes its draw. BDA is not touched. */
function addAiBatch() {
  const sh = sheet_();
  writeHeader_(sh);
  // label existing rows that have no batch yet
  const last = sh.getLastRow();
  if (last > 1) {
    const cells = sh.getRange(2, COL.batch, last - 1, 1);
    cells.setValues(cells.getValues().map(([b]) => [String(b).trim() || DEFAULT_BATCH]));
  }
  const existing = new Set(readStudents_(sh).map((s) => s.name.toLowerCase()));
  const rows = AI_STUDENTS.filter(([n]) => !existing.has(n.toLowerCase())).map(([n, prn]) => [n, '', '', '', 0, AI_BATCH, prn || '']);
  if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, HEAD.length).setValues(rows);
  // fill PRNs for AI rows that were added earlier without one
  const prnOf = new Map(AI_STUDENTS.map(([n, prn]) => [n.toLowerCase(), prn]));
  let filled = 0;
  readStudents_(sh).forEach((s) => {
    const prn = prnOf.get(s.name.toLowerCase());
    if (prn && !s.prn) { sh.getRange(s.row, COL.prn).setValue(prn); filled++; }
  });
  const ai = readStudents_(sh).filter((s) => s.batch === AI_BATCH);
  const noPrn = ai.filter((s) => !s.prn).length;
  if (noPrn) Logger.log(`⚠️ ${noPrn} AI student(s) have no PRN yet. Fill column G.`);
  else Logger.log(`PRNs: all ${ai.length} AI students have one (${filled} filled now).`);
  if (ai.some((s) => s.recipient)) {
    Logger.log(`Added ${rows.length} names. ${AI_BATCH} already had a draw, so it was kept.`);
  } else {
    makeDraw_(sh, AI_BATCH);
    Logger.log(`Done: added ${rows.length} ${AI_BATCH} students and made their draw. Now deploy a new version.`);
  }
}

function menuDrawNewBatches() {
  const ui = SpreadsheetApp.getUi();
  const sh = sheet_();
  const fresh = batches_(readStudents_(sh)).filter((b) => b.students.every((s) => !s.recipient));
  if (!fresh.length) { ui.alert('Every batch already has a draw. Nothing changed.'); return; }
  fresh.forEach((b) => makeDraw_(sh, b.name));
  ui.alert(`New draw made for: ${fresh.map((b) => b.name).join(', ')} ✓`);
}

function menuRedoBatch() {
  const ui = SpreadsheetApp.getUi();
  const sh = sheet_();
  const all = batches_(readStudents_(sh));
  const res = ui.prompt('Redo a draw', `Type the batch name exactly:\n${all.map((b) => b.name).join('\n')}`, ui.ButtonSet.OK_CANCEL);
  if (res.getSelectedButton() !== ui.Button.OK) return;
  const b = all.find((x) => x.name === res.getResponseText().trim());
  if (!b) { ui.alert('No batch with that name.'); return; }
  const revealed = b.students.filter((s) => s.revealedAt).length;
  const warn = revealed ? `\n\n⚠️ ${revealed} student(s) in ${b.name} already revealed. Their names become wrong.` : '';
  if (ui.alert(`Redo ${b.name}?`, `Everyone in ${b.name} gets a new recipient. Other batches are not touched.${warn}`, ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  makeDraw_(sh, b.name);
  ui.alert(`New draw made for ${b.name} ✓`);
}

function menuCheckDraw() {
  SpreadsheetApp.getUi().alert(checkDraw_(readStudents_(sheet_())));
}

/* ------------------------------------------------------------------ */
/* Draw                                                                */
/* ------------------------------------------------------------------ */

/** Sattolo's algorithm within one batch: one gift chain, nobody gets themselves. */
function makeDraw_(sh, batch) {
  const students = readStudents_(sh).filter((s) => s.batch === batch);
  const n = students.length;
  if (n < 3) throw new Error(`${batch} needs at least 3 students.`);
  const order = students.map((_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * i);
    [order[i], order[j]] = [order[j], order[i]];
  }
  students.forEach((s, i) => sh.getRange(s.row, COL.recipient).setValue(students[order[i]].name));
  SpreadsheetApp.flush();
  const msg = checkDraw_(readStudents_(sh).filter((s) => s.batch === batch));
  if (!msg.startsWith('✓')) throw new Error(msg);
}

function batches_(students) {
  const map = new Map();
  students.forEach((s) => { if (!map.has(s.batch)) map.set(s.batch, []); map.get(s.batch).push(s); });
  return [...map].map(([name, list]) => ({ name, students: list }));
}

function checkDraw_(students) {
  const out = [];
  let ok = true;
  for (const b of batches_(students)) {
    const names = new Set(b.students.map((s) => s.name));
    const seen = new Set();
    let err = '';
    for (const s of b.students) {
      if (!s.recipient) { err = `${s.name} has no recipient`; break; }
      if (s.recipient === s.name) { err = `${s.name} has themselves`; break; }
      if (!names.has(s.recipient)) { err = `${s.name}'s recipient "${s.recipient}" is not in ${b.name}`; break; }
      if (seen.has(s.recipient)) { err = `${s.recipient} is assigned twice`; break; }
      seen.add(s.recipient);
    }
    if (err) ok = false;
    const noDob = b.students.filter((s) => !s.dob && !s.prn).map((s) => s.name);
    out.push(`${err ? '✗' : '✓'} ${b.name}: ${err || `${b.students.length} students, all valid`}`
      + (noDob.length ? `\n   No login (birthdate or PRN) (${noDob.length}): ${noDob.join(', ')}` : ''));
  }
  return (ok ? '✓ All draws OK\n\n' : '✗ Problem found\n\n') + out.join('\n\n');
}

/* ------------------------------------------------------------------ */
/* Web app                                                             */
/* ------------------------------------------------------------------ */

/** GET ?action=status → names, batch, who has revealed (no recipients, no birthdates). */
function doGet(e) {
  try {
    const students = readStudents_(sheet_());
    return json_({
      ok: true,
      total: students.length,
      revealed: students.filter((s) => s.revealedAt).length,
      students: students.map((s) => ({ name: s.name, batch: s.batch, auth: s.prn ? 'prn' : 'dob', revealed: !!s.revealedAt, hasDob: !!(s.prn || s.dob) })),
    });
  } catch (err) {
    return json_({ ok: false, reason: 'error' });
  }
}

/** POST {action:"reveal", name, dob, batch?} → the recipient, once, if the birthdate matches. */
function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (body.action !== 'reveal') return json_({ ok: false, reason: 'bad_request' });

    const sh = sheet_();
    const name = String(body.name || '').trim();
    const s = readStudents_(sh).find((x) => x.name === name && (!body.batch || x.batch === body.batch));
    if (!s) return json_({ ok: false, reason: 'unknown' });
    if (s.revealedAt) return json_({ ok: false, reason: 'already' });
    if (!s.dob && !s.prn) return json_({ ok: false, reason: 'nodob' });
    if (s.tries >= MAX_TRIES) return json_({ ok: false, reason: 'locked' });
    if (!s.recipient) return json_({ ok: false, reason: 'nodraw' });

    const ok = s.prn ? String(body.dob || '').replace(/\D/g, '') === s.prn : (normDob_(body.dob) || 'x') === s.dob;
    if (!ok) {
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

function writeHeader_(sh) {
  sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold').setBackground('#fde68a');
  sh.getRange('B:B').setNumberFormat('@');   // keep birthdates as plain text
  sh.getRange('G:G').setNumberFormat('@');   // keep PRNs as plain text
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
      batch: String(r[5]).trim() || DEFAULT_BATCH,
      prn: String(r[6]).replace(/\D/g, ''),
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
