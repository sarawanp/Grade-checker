/**
 * GradeChecker ฟิสิกส์ ม.4 (ภาคเรียนที่ 2/2569)
 *
 * ชีตที่ใช้ (สร้างอัตโนมัติด้วย setupSheets):
 *  - scores        : ทะเบียนรายชื่อ (A-D) + คะแนนทุกช่อง <รหัสงาน>_score (และ <รหัสงาน>_status เมื่อมีสถานะพิเศษ)
 *  - assignments   : รายการงาน/คะแนนเต็ม/สัปดาห์
 *  - students      : บัญชีที่นักเรียนลงทะเบียนเอง (รหัสผ่านเข้ารหัส ครูอ่านรหัสจริงไม่ได้)
 *  - attendance    : เช็คชื่อรายสัปดาห์ (w1-w16)
 *  - resetRequests : คำขอรีเซ็ตรหัสผ่านจากนักเรียน
 *
 * หน้าเว็บ:  <URL>        = นักเรียน
 *            <URL>?page=teacher = แดชบอร์ดครู (ต้องใช้รหัสผ่านครู ตั้งจากเมนู GradeChecker)
 */

const CONFIG = {
  SPREADSHEET_ID: '',          // เว้นว่างได้ถ้าสร้างสคริปต์จากเมนู ส่วนขยาย > Apps Script ของชีตนั้น
  SCHOOL: 'โรงเรียนมัธยมสาธิตมหาวิทยาลัยนเรศวร',
  SUBJECT: 'วิทยาศาสตร์กายภาพ 2 (ฟิสิกส์) ม.4',
  SUBJECT_GROUP: 'กลุ่มสาระการเรียนรู้วิทยาศาสตร์และเทคโนโลยี',
  MIN_PASSWORD_LENGTH: 6,
  MAX_NICKNAME_LENGTH: 30,
  WEEKS: 16,
  SESSION_SECONDS: 21600,      // 6 ชั่วโมง (สูงสุดที่ CacheService อนุญาต)
  MAX_FAILED_LOGINS: 8,
  MAX_FAILED_REGISTER: 10,     // ลองเลขประจำตัวผิดเกินนี้ต่อชื่อหนึ่งคน จะถูกล็อกชั่วคราว
  LOCKOUT_SECONDS: 900,        // 15 นาที
  HASH_ROUNDS: 300,
  LATE_PENALTIES: { 'แลป': 0.5, 'แบบฝึกหัด': 1 }   // ส่งช้าหักกี่คะแนน แยกตามประเภทงาน (ประเภทที่ไม่อยู่ในรายการนี้ไม่มีตัวเลือกส่งช้า)
};

const SHEET_STUDENTS = 'students';
const SHEET_ASSIGNMENTS = 'assignments';
const SHEET_SCORES = 'scores';
const SHEET_ATTENDANCE = 'attendance';
const SHEET_RESETS = 'resetRequests';

const STUDENT_HEADERS = ['classRoom', 'studentNo', 'studentId', 'fullName', 'nickName', 'salt', 'passwordHash', 'registeredAt', 'status'];
const ASSIGNMENT_HEADERS = ['assignmentKey', 'chapter', 'section', 'assignmentName', 'type', 'dueDate', 'fullScore', 'sortOrder', 'semester', 'subjectName', 'visible', 'dueWeek'];
const SCORE_BASE_HEADERS = ['classRoom', 'studentNo', 'studentId', 'fullName'];
const RESET_HEADERS = ['requestedAt', 'studentId', 'classRoom', 'fullName', 'status', 'handledAt'];

const MARK_PRESENT = 'มา';
const MARK_ABSENT = 'ไม่มา';
const MARK_LEAVE = 'ลา';
const STATUS_LATE = 'ส่งช้า';
const REQ_PENDING = 'รอดำเนินการ';
const REQ_DONE = 'อนุญาตแล้ว';
const REQ_REJECTED = 'ปฏิเสธ';

/* ====================== Web app ====================== */

function doGet(e) {
  const page = e && e.parameter && e.parameter.page;
  const file = page === 'teacher' ? 'teacher' : 'index';
  const title = page === 'teacher' ? 'GradeChecker - แดชบอร์ดครู' : 'GradeChecker - ตรวจสอบคะแนนฟิสิกส์ ม.4';
  return HtmlService.createHtmlOutputFromFile(file)
    .setTitle(title)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/* ====================== Helpers ====================== */

function getSS_() {
  return CONFIG.SPREADSHEET_ID
    ? SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID)
    : SpreadsheetApp.getActiveSpreadsheet();
}

function getSheet_(name) {
  const sh = getSS_().getSheetByName(name);
  if (!sh) throw new Error('ไม่พบชีตชื่อ: ' + name + ' (ให้รัน setupSheets ก่อน)');
  return sh;
}

function str_(v) {
  return String(v == null ? '' : v).trim();
}

function normId_(v) {
  return str_(v).replace(/\s+/g, '');
}

function normRoom_(v) {
  return str_(v).replace(/\s+/g, '').replace(/\//g, '.');
}

function sameNumber_(a, b) {
  const x = Number(str_(a)), y = Number(str_(b));
  return Number.isFinite(x) && Number.isFinite(y) && x === y;
}

function toNum_(v) {
  const s = str_(v);
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function round2_(n) {
  return Math.round(n * 100) / 100;
}

function isScoreX_(v) {
  return str_(v).toLowerCase() === 'x';
}

/** กันข้อความที่ขึ้นต้นด้วย = + - @ ถูกตีเป็นสูตรเมื่อเขียนลงชีต */
function safeText_(v) {
  const s = str_(v);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function readObjects_(sheet) {
  const data = sheet.getDataRange().getValues();
  if (data.length < 2) return [];
  const headers = data[0].map(h => str_(h));
  const out = [];
  for (let r = 1; r < data.length; r++) {
    const o = { _row: r + 1 };
    headers.forEach((h, i) => { if (h) o[h] = data[r][i]; });
    out.push(o);
  }
  return out;
}

function headerIndex_(sheet) {
  const lastCol = Math.max(1, sheet.getLastColumn());
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(h => str_(h));
  const idx = {};
  headers.forEach((h, i) => { if (h) idx[h] = i + 1; });
  return idx;
}

/** หาแถวของ studentId (เลขแถวในชีต) โดยอ่านเฉพาะคอลัมน์ studentId */
function findRowById_(sheet, idx, studentId) {
  const last = sheet.getLastRow();
  if (last < 2 || !idx.studentId) return 0;
  const vals = sheet.getRange(2, idx.studentId, last - 1, 1).getValues();
  const want = normId_(studentId);
  for (let i = 0; i < vals.length; i++) {
    if (normId_(vals[i][0]) === want) return i + 2;
  }
  return 0;
}

/** คืนเลขคอลัมน์ของหัวตาราง ถ้ายังไม่มีให้สร้างก่อน updatedAt (หรือท้ายตาราง) */
function getOrCreateCol_(sheet, header) {
  let idx = headerIndex_(sheet);
  if (idx[header]) return idx[header];
  let col;
  if (idx.updatedAt) {
    col = idx.updatedAt;
    sheet.insertColumnBefore(col);
  } else {
    col = Math.max(1, sheet.getLastColumn()) + 1;
  }
  sheet.getRange(1, col).setValue(header).setFontWeight('bold');
  return col;
}

function fmtDate_(v) {
  if (!v) return '';
  if (Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v)) {
    return Utilities.formatDate(v, Session.getScriptTimeZone(), 'd/M/yyyy HH:mm');
  }
  return str_(v);
}

function fail_(message, extra) {
  return Object.assign({ success: false, message: message }, extra || {});
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    return fn();
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}

/* ---------- password hashing (SHA-256 + salt, หลายรอบ) ---------- */

function hashPassword_(password, salt) {
  let h = salt + ':' + password;
  for (let i = 0; i < CONFIG.HASH_ROUNDS; i++) {
    const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + salt, Utilities.Charset.UTF_8);
    h = bytes.map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
  }
  return h;
}

function newSalt_() {
  return Utilities.getUuid().replace(/-/g, '');
}

/* ---------- session ---------- */

function newToken_() {
  return Utilities.getUuid() + Utilities.getUuid().replace(/-/g, '');
}

function createSession_(studentId) {
  const token = newToken_();
  CacheService.getScriptCache().put('sess_' + token, studentId, CONFIG.SESSION_SECONDS);
  return token;
}

function sessionStudentId_(token) {
  if (!token) return null;
  return CacheService.getScriptCache().get('sess_' + token) || null;
}

/* ---------- roster / assignments ---------- */

function loadRoster_() {
  return readObjects_(getSheet_(SHEET_SCORES)).filter(r => normId_(r.studentId));
}

function roomsFromRoster_(roster) {
  const rooms = {};
  roster.forEach(r => { const room = str_(r.classRoom); if (room) rooms[room] = true; });
  return Object.keys(rooms).sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));
}

function byStudentNo_(a, b) {
  return Number(a.studentNo) - Number(b.studentNo);
}

const HIDDEN_WORDS = ['false', 'no', 'n', '0', 'ไม่', 'ซ่อน'];

function isHidden_(a) {
  return HIDDEN_WORDS.indexOf(str_(a.visible).toLowerCase()) !== -1;
}

function loadAssignments_(includeHidden) {
  return readObjects_(getSheet_(SHEET_ASSIGNMENTS))
    .filter(a => str_(a.assignmentKey))
    .filter(a => includeHidden || !isHidden_(a))
    .sort((a, b) => Number(a.sortOrder || 9999) - Number(b.sortOrder || 9999));
}

/** สัปดาห์ที่งานนี้ให้ส่ง (คอลัมน์ dueWeek ในชีต assignments) ว่าง = ยังไม่ระบุ */
function weekOf_(a) {
  const w = toNum_(a.dueWeek);
  return w >= 1 && w <= CONFIG.WEEKS ? w : null;
}

function latePenaltyOf_(a) {
  const p = CONFIG.LATE_PENALTIES[str_(a.type)];
  return p > 0 ? p : 0;
}

function allowLate_(a) {
  return latePenaltyOf_(a) > 0;
}

function assignmentInfo_(a) {
  return {
    key: str_(a.assignmentKey),
    chapter: str_(a.chapter) || 'อื่น ๆ',
    section: str_(a.section),
    name: str_(a.assignmentName),
    type: str_(a.type),
    fullScore: Number(a.fullScore) || 0,
    week: weekOf_(a),
    allowLate: allowLate_(a),
    latePenalty: latePenaltyOf_(a),
    visible: !isHidden_(a)
  };
}

/* ====================== API นักเรียน ====================== */

function getPublicConfig() {
  try {
    return {
      success: true,
      school: CONFIG.SCHOOL,
      subject: CONFIG.SUBJECT,
      subjectGroup: CONFIG.SUBJECT_GROUP,
      minPassword: CONFIG.MIN_PASSWORD_LENGTH,
      rooms: roomsFromRoster_(loadRoster_())
    };
  } catch (e) {
    return fail_(e.message);
  }
}

/** รายชื่อในห้องที่ยังไม่ได้ลงทะเบียน (หรือถูกรีเซ็ตรหัสแล้ว) ให้นักเรียนเลือกชื่อตัวเอง */
function getRegisterNames(classRoom) {
  try {
    const room = normRoom_(classRoom);
    if (!room) return { success: true, names: [] };
    const registered = {};
    readObjects_(getSheet_(SHEET_STUDENTS)).forEach(s => {
      if (str_(s.passwordHash)) registered[normId_(s.studentId)] = true;
    });
    const names = loadRoster_()
      .filter(r => normRoom_(r.classRoom) === room && !registered[normId_(r.studentId)])
      .sort(byStudentNo_)
      .map(r => ({ no: Number(r.studentNo), name: str_(r.fullName) }));
    return { success: true, names: names };
  } catch (e) {
    return fail_('เกิดข้อผิดพลาด: ' + e.message);
  }
}

/**
 * ลงทะเบียนครั้งแรก (ทำได้ครั้งเดียวต่อคน)
 * form = { classRoom, studentNo, studentId, nickName, password, confirm }
 * ห้อง+เลขที่ มาจากชื่อที่เลือกในรายการ ต้องตรงกับเลขประจำตัวในทะเบียน
 */
function registerStudent(form) {
  try {
    return withLock_(() => registerStudentLocked_(form || {}));
  } catch (e) {
    return fail_('ระบบกำลังยุ่ง กรุณาลองใหม่อีกครั้ง');
  }
}

function registerStudentLocked_(form) {
  const classRoom = str_(form.classRoom);
  const studentNo = str_(form.studentNo);
  const studentId = normId_(form.studentId);
  const nickName = safeText_(form.nickName);
  const password = String(form.password == null ? '' : form.password);
  const confirm = String(form.confirm == null ? '' : form.confirm);

  if (!classRoom || !studentNo) return fail_('กรุณาเลือกห้องและเลือกชื่อของตัวเอง');
  if (!studentId) return fail_('กรุณากรอกเลขประจำตัวนักเรียน');
  if (!str_(form.nickName)) return fail_('กรุณากรอกชื่อเล่น');
  if (nickName.length > CONFIG.MAX_NICKNAME_LENGTH) return fail_('ชื่อเล่นยาวเกิน ' + CONFIG.MAX_NICKNAME_LENGTH + ' ตัวอักษร');
  if (password.length < CONFIG.MIN_PASSWORD_LENGTH) return fail_('รหัสผ่านต้องยาวอย่างน้อย ' + CONFIG.MIN_PASSWORD_LENGTH + ' ตัวอักษร');
  if (password !== confirm) return fail_('รหัสผ่านและการยืนยันรหัสผ่านไม่ตรงกัน');
  if (password === studentId) return fail_('ห้ามใช้เลขประจำตัวเป็นรหัสผ่าน');

  const cache = CacheService.getScriptCache();
  const failKey = 'regfail_' + normRoom_(classRoom) + '_' + Number(studentNo);
  const fails = Number(cache.get(failKey) || 0);
  if (fails >= CONFIG.MAX_FAILED_REGISTER) {
    return fail_('กรอกเลขประจำตัวผิดหลายครั้ง ระบบล็อกชั่วคราว 15 นาที หากเลขถูกต้องแล้วให้แจ้งครู');
  }

  const roster = loadRoster_().find(r => normId_(r.studentId) === studentId);
  const ok = roster && normRoom_(roster.classRoom) === normRoom_(classRoom) && sameNumber_(roster.studentNo, studentNo);
  if (!ok) {
    cache.put(failKey, String(fails + 1), CONFIG.LOCKOUT_SECONDS);
    return fail_('เลขประจำตัวไม่ตรงกับชื่อที่เลือก กรุณาตรวจสอบอีกครั้ง');
  }
  cache.remove(failKey);

  const stSheet = getSheet_(SHEET_STUDENTS);
  const existing = readObjects_(stSheet).find(s => normId_(s.studentId) === studentId);
  if (existing && str_(existing.passwordHash)) {
    return fail_('บัญชีนี้ลงทะเบียนไว้แล้ว ให้เข้าสู่ระบบด้วยรหัสผ่านที่ตั้งไว้ หากลืมรหัสผ่านให้กด "ลืมรหัสผ่าน" เพื่อขอให้ครูรีเซ็ต');
  }

  const salt = newSalt_();
  const rowValues = [
    str_(roster.classRoom), str_(roster.studentNo), studentId, str_(roster.fullName),
    nickName, salt, hashPassword_(password, salt), new Date(), 'ปกติ'
  ];
  if (existing) {
    stSheet.getRange(existing._row, 1, 1, rowValues.length).setValues([rowValues]);
  } else {
    stSheet.appendRow(rowValues);
  }
  return { success: true, message: 'ลงทะเบียนสำเร็จ เข้าสู่ระบบได้ทันที' };
}

function loginStudent(studentId, password) {
  try {
    const id = normId_(studentId);
    const pw = String(password == null ? '' : password);
    if (!id || !pw) return fail_('กรุณากรอกเลขประจำตัวและรหัสผ่าน');

    const cache = CacheService.getScriptCache();
    const failKey = 'fail_' + id;
    const fails = Number(cache.get(failKey) || 0);
    if (fails >= CONFIG.MAX_FAILED_LOGINS) {
      return fail_('กรอกรหัสผ่านผิดหลายครั้ง ระบบล็อกชั่วคราว 15 นาที');
    }

    const student = readObjects_(getSheet_(SHEET_STUDENTS)).find(s => normId_(s.studentId) === id);
    const ok = student && str_(student.passwordHash) &&
      hashPassword_(pw, str_(student.salt)) === str_(student.passwordHash);

    if (!ok) {
      cache.put(failKey, String(fails + 1), CONFIG.LOCKOUT_SECONDS);
      return fail_('เลขประจำตัวหรือรหัสผ่านไม่ถูกต้อง (ถ้ายังไม่เคยลงทะเบียน ให้ไปที่แท็บ "ลงทะเบียนครั้งแรก")');
    }
    if (str_(student.status) && str_(student.status) !== 'ปกติ') {
      return fail_('บัญชีนี้ถูกระงับ กรุณาติดต่อครู');
    }

    cache.remove(failKey);
    return { success: true, token: createSession_(id), student: profile_(student) };
  } catch (e) {
    return fail_('เกิดข้อผิดพลาด: ' + e.message);
  }
}

function profile_(s) {
  return {
    studentId: normId_(s.studentId),
    studentNo: str_(s.studentNo),
    fullName: str_(s.fullName),
    nickName: str_(s.nickName),
    classRoom: str_(s.classRoom)
  };
}

function logoutStudent(token) {
  if (token) CacheService.getScriptCache().remove('sess_' + token);
  return { success: true };
}

/** นักเรียนที่ลืมรหัสผ่านส่งคำขอ ครูจะเห็นในแดชบอร์ดและกดอนุญาตรีเซ็ต */
function requestPasswordReset(studentId) {
  try {
    return withLock_(() => {
      const id = normId_(studentId);
      if (!id) return fail_('กรุณากรอกเลขประจำตัวนักเรียน');
      const student = readObjects_(getSheet_(SHEET_STUDENTS)).find(s => normId_(s.studentId) === id && str_(s.passwordHash));
      if (!student) {
        return fail_('ไม่พบบัญชีที่ลงทะเบียนด้วยเลขประจำตัวนี้ ถ้ายังไม่เคยลงทะเบียนให้ไปที่แท็บ "ลงทะเบียนครั้งแรก"');
      }
      const resets = getResetSheet_();
      const pending = readObjects_(resets).some(r => normId_(r.studentId) === id && str_(r.status) === REQ_PENDING);
      if (!pending) {
        resets.appendRow([new Date(), id, str_(student.classRoom), str_(student.fullName), REQ_PENDING, '']);
      }
      return { success: true, message: 'ส่งคำขอให้ครูแล้ว เมื่อครูอนุญาต ให้ไปที่แท็บ "ลงทะเบียนครั้งแรก" เพื่อตั้งรหัสผ่านใหม่' };
    });
  } catch (e) {
    return fail_('ระบบกำลังยุ่ง กรุณาลองใหม่อีกครั้ง');
  }
}

function changePassword(token, oldPassword, newPassword) {
  try {
    const id = sessionStudentId_(token);
    if (!id) return fail_('หมดเวลาการใช้งาน กรุณาเข้าสู่ระบบใหม่', { expired: true });

    const np = String(newPassword == null ? '' : newPassword);
    if (np.length < CONFIG.MIN_PASSWORD_LENGTH) {
      return fail_('รหัสผ่านใหม่ต้องยาวอย่างน้อย ' + CONFIG.MIN_PASSWORD_LENGTH + ' ตัวอักษร');
    }
    if (np === id) return fail_('ห้ามใช้เลขประจำตัวเป็นรหัสผ่าน');

    return withLock_(() => {
      const sh = getSheet_(SHEET_STUDENTS);
      const idx = headerIndex_(sh);
      const s = readObjects_(sh).find(r => normId_(r.studentId) === id);
      if (!s || hashPassword_(String(oldPassword || ''), str_(s.salt)) !== str_(s.passwordHash)) {
        return fail_('รหัสผ่านเดิมไม่ถูกต้อง');
      }
      const salt = newSalt_();
      sh.getRange(s._row, idx.salt).setValue(salt);
      sh.getRange(s._row, idx.passwordHash).setValue(hashPassword_(np, salt));
      return { success: true, message: 'เปลี่ยนรหัสผ่านเรียบร้อย' };
    });
  } catch (e) {
    return fail_('เกิดข้อผิดพลาด: ' + e.message);
  }
}

function getMyScores(token) {
  try {
    const id = sessionStudentId_(token);
    if (!id) return fail_('หมดเวลาการใช้งาน กรุณาเข้าสู่ระบบใหม่', { expired: true });

    const student = readObjects_(getSheet_(SHEET_STUDENTS)).find(s => normId_(s.studentId) === id);
    if (!student) return fail_('ไม่พบบัญชีนักเรียน', { expired: true });

    const assignments = loadAssignments_(false);
    const scoreRow = loadRoster_().find(r => normId_(r.studentId) === id);

    const items = assignments.map(a => {
      const key = str_(a.assignmentKey);
      const rawScore = scoreRow ? scoreRow[key + '_score'] : '';
      const rawStatus = scoreRow ? scoreRow[key + '_status'] : '';
      const full = Number(a.fullScore) || 0;
      const type = str_(a.type);
      return {
        key: key,
        chapter: str_(a.chapter) || 'อื่น ๆ',
        section: str_(a.section),
        name: str_(a.assignmentName),
        type: type,
        dueDate: fmtDate_(a.dueDate),
        fullScore: full,
        score: displayScore_(rawScore),
        status: deriveStatus_(rawScore, full, type, rawStatus)
      };
    });
    try {
      items.forEach(it => {
        if (it.key === EXAM_KEY && EXAM_OPEN && typeof it.score === 'number') { it.hasPaper = true; return; }
        if (!REVIEWS[it.key] || it.score === null) return;
        const r = reviewAnyRow_(scoreRow, reviewCfg_(it.key));
        if (!r) return;
        /* ครูติ๊ก "คำตอบไม่ตรงชุด": ซ่อนคะแนนและกระดาษ ให้นักเรียนมาติดต่อครู */
        if (isFlag_(r.flag)) { it.score = null; it.flag = true; it.flagMsg = REVIEW_FLAG_MSG; it.status = 'ติดต่อครู'; return; }
        if (str_(r.pack) && Number(r.len) > 0) it.hasPaper = true;
      });
    } catch (e) { /* ไม่มีแท็บตรวจทาน ก็ไม่แสดงปุ่ม */ }

    let totalScore = 0, totalFull = 0, recordedScore = 0, recordedFull = 0;
    items.forEach(it => {
      totalFull += it.fullScore;
      if (typeof it.score === 'number') {
        totalScore += it.score;
        recordedScore += it.score;
        recordedFull += it.fullScore;
      }
    });

    return {
      success: true,
      student: profile_(student),
      semester: assignments.length ? str_(assignments[0].semester) : '',
      items: items,
      summary: {
        totalScore: round2_(totalScore),
        totalFull: round2_(totalFull),
        recordedFull: round2_(recordedFull),
        percentOfRecorded: recordedFull > 0 ? Math.round(recordedScore / recordedFull * 100) : 0
      },
      updatedAt: scoreRow ? fmtDate_(scoreRow.updatedAt) : '',
      hasScoreRow: !!scoreRow
    };
  } catch (e) {
    return fail_('เกิดข้อผิดพลาด: ' + e.message);
  }
}

function displayScore_(v) {
  const c = str_(v);
  if (c === '') return null;           // ยังไม่มีคะแนน
  if (isScoreX_(c)) return 'x';        // รหัส "แก้ไข"
  const n = Number(c);
  return Number.isFinite(n) ? n : c;
}

/**
 * สถานะที่นักเรียนเห็น คำนวณจากคะแนนและประเภทงาน
 * ถ้ามีค่าในคอลัมน์ <รหัสงาน>_status (เช่น ส่งช้า) จะใช้ค่านั้นแทน ยกเว้นคะแนนเป็น x จะเป็น "แก้ไข" เสมอ
 */
function deriveStatus_(rawScore, full, type, rawStatus) {
  const override = str_(rawStatus);
  const score = str_(rawScore);
  const isExam = type === 'สอบ' || type === 'สอบเก็บ';

  if (isScoreX_(score)) return 'แก้ไข';
  if (override) return override;
  if (score === '') return isExam ? 'ยังไม่ได้สอบ' : 'ยังไม่มีคะแนน';

  const n = Number(score);
  if (!Number.isFinite(n)) return score;
  if (isExam) return 'สอบแล้ว';
  if (n <= 0) return 'ยังไม่ได้ส่ง';
  if (full > 0 && n >= full) return 'ส่งแล้ว';
  return 'ได้บางส่วน';
}

/* ====================== API ครู ====================== */

function teacherPasswordIsSet_() {
  return !!PropertiesService.getScriptProperties().getProperty('T_HASH');
}

function setTeacherPassword_(password) {
  const salt = newSalt_();
  PropertiesService.getScriptProperties().setProperties({ T_SALT: salt, T_HASH: hashPassword_(password, salt) });
}

function teacherLogin(password) {
  try {
    const cache = CacheService.getScriptCache();
    const fails = Number(cache.get('tfail') || 0);
    if (fails >= CONFIG.MAX_FAILED_LOGINS) return fail_('กรอกรหัสผ่านผิดหลายครั้ง ระบบล็อกชั่วคราว 15 นาที');

    const props = PropertiesService.getScriptProperties();
    const hash = props.getProperty('T_HASH');
    if (!hash) return fail_('ยังไม่ได้ตั้งรหัสผ่านครู ให้เปิดชีตแล้วใช้เมนู GradeChecker > ตั้งรหัสผ่านครู');

    if (hashPassword_(String(password == null ? '' : password), props.getProperty('T_SALT')) !== hash) {
      cache.put('tfail', String(fails + 1), CONFIG.LOCKOUT_SECONDS);
      return fail_('รหัสผ่านครูไม่ถูกต้อง');
    }
    cache.remove('tfail');
    const token = newToken_();
    cache.put('tsess_' + token, '1', CONFIG.SESSION_SECONDS);
    return { success: true, token: token };
  } catch (e) {
    return fail_('เกิดข้อผิดพลาด: ' + e.message);
  }
}

function teacherLogout(token) {
  if (token) CacheService.getScriptCache().remove('tsess_' + token);
  return { success: true };
}

function requireTeacher_(token) {
  if (!token || !CacheService.getScriptCache().get('tsess_' + token)) throw new Error('EXPIRED');
}

/** ตรวจสิทธิ์ครูแล้วรันฟังก์ชัน คืนผลเป็น { success, ... } เสมอ */
function teacherGuard_(token, fn) {
  try {
    requireTeacher_(token);
    const out = fn() || {};
    out.success = true;
    return out;
  } catch (e) {
    if (e.message === 'EXPIRED') return fail_('หมดเวลาการใช้งาน กรุณาเข้าสู่ระบบใหม่', { expired: true });
    return fail_('เกิดข้อผิดพลาด: ' + e.message);
  }
}

function teacherInit(token) {
  return teacherGuard_(token, () => ({
    config: { school: CONFIG.SCHOOL, subject: CONFIG.SUBJECT, weeks: CONFIG.WEEKS },
    rooms: roomsFromRoster_(loadRoster_()),
    assignments: loadAssignments_(true).map(assignmentInfo_),
    pendingResets: pendingResets_().length
  }));
}

/* ---------- เช็คชื่อ ---------- */

function getAttendanceSheet_() {
  const ss = getSS_();
  let sh = ss.getSheetByName(SHEET_ATTENDANCE);
  if (!sh) {
    sh = ss.insertSheet(SHEET_ATTENDANCE);
    const head = SCORE_BASE_HEADERS.concat(weekHeaders_());
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function weekHeaders_() {
  const h = [];
  for (let w = 1; w <= CONFIG.WEEKS; w++) h.push('w' + w);
  return h;
}

/** เติมนักเรียนที่ยังไม่มีแถวในชีต attendance (ตามทะเบียนใน scores) */
function syncAttendanceRows_() {
  const sh = getAttendanceSheet_();
  const have = {};
  readObjects_(sh).forEach(r => { have[normId_(r.studentId)] = true; });
  const width = SCORE_BASE_HEADERS.length + CONFIG.WEEKS;
  const add = loadRoster_().filter(r => !have[normId_(r.studentId)]).map(r => {
    const row = [str_(r.classRoom), Number(r.studentNo) || str_(r.studentNo), normId_(r.studentId), str_(r.fullName)];
    while (row.length < width) row.push('');
    return row;
  });
  if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, width).setValues(add);
  return sh;
}

function checkWeek_(week) {
  const w = Number(week);
  if (!Number.isInteger(w) || w < 1 || w > CONFIG.WEEKS) throw new Error('สัปดาห์ไม่ถูกต้อง');
  return w;
}

function summarizeMarks_(list) {
  const s = { present: 0, leave: 0, absent: 0, blank: 0, total: list.length };
  list.forEach(x => {
    if (x.mark === MARK_PRESENT) s.present++;
    else if (x.mark === MARK_LEAVE) s.leave++;
    else if (x.mark === MARK_ABSENT) s.absent++;
    else s.blank++;
  });
  return s;
}

function teacherGetAttendance(token, classRoom, week) {
  return teacherGuard_(token, () => {
    const w = checkWeek_(week);
    const sh = syncAttendanceRows_();
    const col = 'w' + w;
    const nicks = nickMap_();
    const students = readObjects_(sh)
      .filter(r => normRoom_(r.classRoom) === normRoom_(classRoom))
      .sort(byStudentNo_)
      .map(r => ({ studentId: normId_(r.studentId), no: Number(r.studentNo), name: str_(r.fullName), nick: nicks[normId_(r.studentId)] || '', mark: str_(r[col]) }));
    return { room: str_(classRoom), week: w, students: students, summary: summarizeMarks_(students), photosReady: !!photoFolderId_() };
  });
}

/** ชื่อเล่นของนักเรียนที่ลงทะเบียนแล้ว (id -> ชื่อเล่น) */
function nickMap_() {
  const m = {};
  readObjects_(getSheet_(SHEET_STUDENTS)).forEach(s => {
    if (str_(s.passwordHash) && str_(s.nickName)) m[normId_(s.studentId)] = str_(s.nickName).replace(/^'/, '');
  });
  return m;
}

/* ================= รูปนักเรียน (โฟลเดอร์ใน Google Drive ตั้งชื่อไฟล์ = เลขประจำตัว) ================= */
const PHOTO_PROP = 'PHOTO_FOLDER_ID';
const PHOTO_VER_PROP = 'PHOTO_VER';

function photoFolderId_() {
  return PropertiesService.getScriptProperties().getProperty(PHOTO_PROP) || '';
}

/** เลขประจำตัว -> fileId จากไฟล์ในโฟลเดอร์ (ชื่อไฟล์ 69980020.jpg) แคช 1 ชม. */
function photoIndex_() {
  const folderId = photoFolderId_();
  if (!folderId) return null;
  const props = PropertiesService.getScriptProperties();
  const ver = props.getProperty(PHOTO_VER_PROP) || '0';
  const cache = CacheService.getScriptCache();
  const ck = 'phidx_' + ver;
  const hit = cache.get(ck);
  if (hit) return JSON.parse(hit);
  const idx = {};
  const it = DriveApp.getFolderById(folderId).getFiles();
  while (it.hasNext()) {
    const f = it.next();
    const stem = String(f.getName()).replace(/\.[A-Za-z0-9]+$/, '').trim();
    if (/^\d+$/.test(stem)) idx[stem] = f.getId();
  }
  try { cache.put(ck, JSON.stringify(idx), 3600); } catch (_) {}
  return idx;
}

/** รูปย่อ (data URI) ของนักเรียนในห้อง ส่งให้เฉพาะครูที่ล็อกอิน ไม่ต้องแชร์ไฟล์เป็นสาธารณะ */
function teacherGetPhotos(token, classRoom) {
  return teacherGuard_(token, () => {
    let idx;
    try { idx = photoIndex_(); } catch (e) { return { success: true, configured: true, error: 'เปิดโฟลเดอร์รูปไม่ได้ ตรวจสอบสิทธิ์/ลิงก์โฟลเดอร์', photos: {} }; }
    if (!idx) return { success: true, configured: false, photos: {} };
    const ver = PropertiesService.getScriptProperties().getProperty(PHOTO_VER_PROP) || '0';
    const cache = CacheService.getScriptCache();
    const photos = {};
    let missing = 0;
    readObjects_(getSheet_(SHEET_SCORES))
      .filter(r => normRoom_(r.classRoom) === normRoom_(classRoom))
      .forEach(r => {
        const id = normId_(r.studentId);
        const fid = idx[id];
        if (!fid) { missing++; return; }
        const ck = 'ph_' + ver + '_' + id;
        let uri = cache.get(ck);
        if (!uri) {
          try {
            const blob = DriveApp.getFileById(fid).getThumbnail();
            if (blob) {
              uri = 'data:' + (blob.getContentType() || 'image/jpeg') + ';base64,' + Utilities.base64Encode(blob.getBytes());
              if (uri.length < 95000) cache.put(ck, uri, 21600);
            }
          } catch (_) {}
        }
        if (uri) photos[id] = uri; else missing++;
      });
    return { success: true, configured: true, photos: photos, missing: missing };
  });
}

function setPhotoFolderPrompt() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('ตั้งโฟลเดอร์รูปนักเรียน', 'วางลิงก์หรือรหัสของโฟลเดอร์ใน Google Drive ที่เก็บรูป (ไฟล์ตั้งชื่อตามเลขประจำตัว เช่น 69980020.jpg)\nเว้นว่างแล้วกด OK เพื่อปิดการแสดงรูป', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const raw = String(r.getResponseText() || '').trim();
  const props = PropertiesService.getScriptProperties();
  if (!raw) { props.setProperty(PHOTO_PROP, ''); ui.alert('ปิดการแสดงรูปแล้ว'); return; }
  const m = raw.match(/[-\w]{25,}/);
  const id = m ? m[0] : raw;
  let folder;
  try { folder = DriveApp.getFolderById(id); } catch (e) { ui.alert('เปิดโฟลเดอร์ไม่ได้: ตรวจสอบลิงก์ และต้องเป็นโฟลเดอร์ที่บัญชีนี้เข้าถึงได้'); return; }
  props.setProperty(PHOTO_PROP, id);
  props.setProperty(PHOTO_VER_PROP, String(Date.now()));
  const idx = photoIndex_() || {};
  ui.alert('ตั้งโฟลเดอร์ "' + folder.getName() + '" แล้ว พบรูป ' + Object.keys(idx).length + ' ไฟล์');
}

/** ใช้เมื่ออัปโหลดรูปเพิ่ม/เปลี่ยนรูปแล้วอยากให้เห็นทันที */
function refreshPhotos() {
  PropertiesService.getScriptProperties().setProperty(PHOTO_VER_PROP, String(Date.now()));
  try { SpreadsheetApp.getUi().alert('รีเฟรชรูปแล้ว เปิดหน้าเช็คชื่อใหม่ได้เลย'); } catch (_) {}
}

function teacherSetAttendance(token, studentId, week, mark) {
  return teacherGuard_(token, () => {
    const w = checkWeek_(week);
    const m = str_(mark);
    if (m !== '' && m !== MARK_PRESENT && m !== MARK_LEAVE && m !== MARK_ABSENT) throw new Error('ค่าเช็คชื่อไม่ถูกต้อง');
    return withLock_(() => {
      let sh = getAttendanceSheet_();
      let idx = headerIndex_(sh);
      let row = findRowById_(sh, idx, studentId);
      if (!row) {
        sh = syncAttendanceRows_();
        idx = headerIndex_(sh);
        row = findRowById_(sh, idx, studentId);
      }
      if (!row) throw new Error('ไม่พบนักเรียนในทะเบียน');
      sh.getRange(row, idx['w' + w]).setValue(m);
      return { studentId: normId_(studentId), mark: m };
    });
  });
}

/** เช็คทั้งห้องในครั้งเดียว: onlyBlank = true จะเติมเฉพาะคนที่ยังไม่ได้เช็ค */
function teacherSetAttendanceBulk(token, classRoom, week, mark, onlyBlank) {
  return teacherGuard_(token, () => {
    const w = checkWeek_(week);
    const m = str_(mark);
    if (m !== MARK_PRESENT && m !== MARK_ABSENT) throw new Error('ค่าเช็คชื่อไม่ถูกต้อง');
    return withLock_(() => {
      const sh = syncAttendanceRows_();
      const idx = headerIndex_(sh);
      const last = sh.getLastRow();
      const rng = sh.getRange(2, 1, last - 1, idx['w' + w]);
      const data = rng.getValues();
      const room = normRoom_(classRoom);
      let changed = 0;
      const colVals = data.map(r => {
        const cur = str_(r[idx['w' + w] - 1]);
        if (normRoom_(r[idx.classRoom - 1]) === room && (!onlyBlank || cur === '')) {
          if (cur !== m) changed++;
          return [m];
        }
        return [cur];
      });
      sh.getRange(2, idx['w' + w], colVals.length, 1).setValues(colVals);
      return { changed: changed };
    });
  });
}

/* ---------- ลงคะแนน ---------- */

function findAssignment_(key) {
  const a = loadAssignments_(true).find(x => str_(x.assignmentKey) === str_(key));
  if (!a) throw new Error('ไม่พบรายการงาน: ' + key);
  return a;
}

/** ตารางคะแนนของงานหนึ่งช่อง ทั้งห้อง พร้อมข้อมูลการขาดเรียนของสัปดาห์นั้น */
function teacherGetScores(token, classRoom, key) {
  return teacherGuard_(token, () => scoresFor_(classRoom, key));
}

/** หน้าลงคะแนนแบบ 2 แถว: แบบฝึกหัด + แลป (หรือช่องเดี่ยวถ้า keyB ว่าง) ดึงในคำขอเดียว พร้อมชื่อเล่น */
function teacherGetScorePair(token, classRoom, keyA, keyB) {
  return teacherGuard_(token, () => {
    const keys = [keyA, keyB].filter(k => str_(k) !== '');
    if (!keys.length) throw new Error('ไม่พบช่องคะแนน');
    const parts = keys.map(k => scoresFor_(classRoom, k));
    const nicks = nickMap_();
    const students = parts[0].students.map((s, i) => ({
      studentId: s.studentId, no: s.no, name: s.name, nick: nicks[s.studentId] || '',
      absent: parts.some(p => p.students[i].absent), leave: parts.some(p => p.students[i].leave),
      cells: parts.map(p => { const t = p.students[i]; return { score: t.score, raw: t.raw, late: t.late, status: t.status }; })
    }));
    return { room: str_(classRoom), items: parts.map(p => p.assignment), students: students, photosReady: !!photoFolderId_() };
  });
}

function scoresFor_(classRoom, key) {
  {
    const a = findAssignment_(key);
    const info = assignmentInfo_(a);
    const k = info.key;

    const markById = {};
    if (info.week) {
      const att = syncAttendanceRows_();
      readObjects_(att).forEach(r => { markById[normId_(r.studentId)] = str_(r['w' + info.week]); });
    }

    const students = loadRoster_()
      .filter(r => normRoom_(r.classRoom) === normRoom_(classRoom))
      .sort(byStudentNo_)
      .map(r => {
        const rawScore = r[k + '_score'];
        const rawStatus = r[k + '_status'];
        const score = displayScore_(rawScore);
        const late = str_(rawStatus) === STATUS_LATE && typeof score === 'number';
        return {
          studentId: normId_(r.studentId),
          no: Number(r.studentNo),
          name: str_(r.fullName),
          score: score,
          raw: late ? round2_(score + info.latePenalty) : score,
          late: late,
          absent: markById[normId_(r.studentId)] === MARK_ABSENT,
          leave: markById[normId_(r.studentId)] === MARK_LEAVE,
          status: deriveStatus_(rawScore, info.fullScore, info.type, rawStatus)
        };
      });

    return {
      assignment: info,
      room: str_(classRoom),
      students: students,
      pendingAbsent: students.filter(s => s.absent && s.score === null).length,
      pendingLeave: students.filter(s => s.leave && s.score === null).length
    };
  }
}

/**
 * บันทึกคะแนนหนึ่งช่อง
 * value: ตัวเลข | 'x' (แก้ไข) | '' (ล้างคะแนน)
 * late : true = ส่งช้า หักคะแนนตามประเภทงาน (แลป 0.5, แบบฝึกหัด 1; เฉพาะที่ได้คะแนน > 0)
 * currentWeek: สัปดาห์ปัจจุบันที่ครูเลือก ถ้างานนี้ยังไม่ระบุสัปดาห์ส่ง จะบันทึกเป็นสัปดาห์นี้ตอนให้คะแนนคนแรก
 */
function teacherSetScore(token, studentId, key, value, late, currentWeek) {
  return teacherGuard_(token, () => {
    const a = findAssignment_(key);
    const info = assignmentInfo_(a);
    const full = info.fullScore;

    let raw = null;
    let isX = false;
    if (isScoreX_(value)) {
      isX = true;
    } else if (str_(value) !== '') {
      raw = Number(value);
      if (!Number.isFinite(raw) || raw < 0 || raw > full) throw new Error('คะแนนต้องอยู่ระหว่าง 0 ถึง ' + full);
      raw = round2_(raw);
    }
    const isLate = !!late && info.allowLate && raw !== null && raw > 0;
    const finalScore = raw === null ? null : (isLate ? round2_(Math.max(0, raw - info.latePenalty)) : raw);
    const cellScore = isX ? 'x' : (finalScore === null ? '' : finalScore);
    const cellStatus = isLate ? STATUS_LATE : '';

    return withLock_(() => {
      const sh = getSheet_(SHEET_SCORES);
      let idx = headerIndex_(sh);
      const row = findRowById_(sh, idx, studentId);
      if (!row) throw new Error('ไม่พบนักเรียนในชีต scores');

      const scoreCol = getOrCreateCol_(sh, info.key + '_score');
      sh.getRange(row, scoreCol).setValue(cellScore);

      idx = headerIndex_(sh);
      const statusHeader = info.key + '_status';
      if (cellStatus !== '' || idx[statusHeader]) {
        sh.getRange(row, getOrCreateCol_(sh, statusHeader)).setValue(cellStatus);
      }
      idx = headerIndex_(sh);
      if (idx.updatedAt) sh.getRange(row, idx.updatedAt).setValue(new Date());

      let weekSet = null;
      const cw = Number(currentWeek);
      if (!info.week && cellScore !== '' && Number.isInteger(cw) && cw >= 1 && cw <= CONFIG.WEEKS) {
        writeDueWeek_(a._row, cw);
        weekSet = cw;
      }

      return {
        weekSet: weekSet,
        studentId: normId_(studentId),
        score: cellScore === '' ? null : cellScore,
        raw: isX ? 'x' : raw,
        late: isLate,
        status: deriveStatus_(cellScore, full, info.type, cellStatus)
      };
    });
  });
}

function writeDueWeek_(row, week) {
  const sh = getSheet_(SHEET_ASSIGNMENTS);
  const col = getOrCreateCol_(sh, 'dueWeek');
  sh.getRange(row, col).setValue(week === null ? '' : week);
}

/** ครูกำหนด/แก้สัปดาห์ที่งานนี้ให้ส่ง (week ว่าง = ล้างค่า) */
function teacherSetAssignmentWeek(token, key, week) {
  return teacherGuard_(token, () => {
    const a = findAssignment_(key);
    const w = str_(week) === '' ? null : checkWeek_(week);
    withLock_(() => writeDueWeek_(a._row, w));
    return { key: str_(a.assignmentKey), week: w };
  });
}

/* ---------- รายชื่อนักเรียน / รีเซ็ตรหัสผ่าน ---------- */

function getResetSheet_() {
  const ss = getSS_();
  let sh = ss.getSheetByName(SHEET_RESETS);
  if (!sh) {
    sh = ss.insertSheet(SHEET_RESETS);
    sh.getRange(1, 1, 1, RESET_HEADERS.length).setValues([RESET_HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function pendingResets_() {
  return readObjects_(getResetSheet_())
    .filter(r => str_(r.status) === REQ_PENDING)
    .map(r => ({
      row: r._row,
      studentId: normId_(r.studentId),
      classRoom: str_(r.classRoom),
      fullName: str_(r.fullName),
      requestedAt: fmtDate_(r.requestedAt)
    }));
}

function teacherGetStudents(token, classRoom) {
  return teacherGuard_(token, () => {
    const regMap = {};
    readObjects_(getSheet_(SHEET_STUDENTS)).forEach(s => { regMap[normId_(s.studentId)] = s; });
    const pending = {};
    pendingResets_().forEach(p => { pending[p.studentId] = true; });

    const students = loadRoster_()
      .filter(r => normRoom_(r.classRoom) === normRoom_(classRoom))
      .sort(byStudentNo_)
      .map(r => {
        const id = normId_(r.studentId);
        const s = regMap[id];
        const registered = !!(s && str_(s.passwordHash));
        return {
          studentId: id,
          no: Number(r.studentNo),
          name: str_(r.fullName),
          nickName: s ? str_(s.nickName) : '',
          registered: registered,
          registeredAt: registered ? fmtDate_(s.registeredAt) : '',
          resetPending: !!pending[id]
        };
      });
    return {
      room: str_(classRoom),
      students: students,
      registeredCount: students.filter(s => s.registered).length,
      requests: pendingResets_()
    };
  });
}

function teacherResetPassword(token, studentId) {
  return teacherGuard_(token, () => withLock_(() => {
    if (!resetStudentPassword_(studentId)) throw new Error('ไม่พบบัญชีนี้ในชีต students');
    closeResetRequests_(studentId, REQ_DONE);
    return { studentId: normId_(studentId), requests: pendingResets_() };
  }));
}

function teacherDismissReset(token, studentId) {
  return teacherGuard_(token, () => withLock_(() => {
    closeResetRequests_(studentId, REQ_REJECTED);
    return { requests: pendingResets_() };
  }));
}

function closeResetRequests_(studentId, status) {
  const sh = getResetSheet_();
  const idx = headerIndex_(sh);
  readObjects_(sh).forEach(r => {
    if (normId_(r.studentId) === normId_(studentId) && str_(r.status) === REQ_PENDING) {
      sh.getRange(r._row, idx.status).setValue(status);
      sh.getRange(r._row, idx.handledAt).setValue(new Date());
    }
  });
}

/** ล้างรหัสผ่านของนักเรียน (นักเรียนต้องลงทะเบียนตั้งรหัสใหม่) */
function resetStudentPassword_(studentId) {
  const sh = getSheet_(SHEET_STUDENTS);
  const idx = headerIndex_(sh);
  const s = readObjects_(sh).find(r => normId_(r.studentId) === normId_(studentId));
  if (!s) return false;
  sh.getRange(s._row, idx.salt).clearContent();
  sh.getRange(s._row, idx.passwordHash).clearContent();
  CacheService.getScriptCache().remove('fail_' + normId_(studentId));
  return true;
}

/* ====================== เมนูสำหรับครูในชีต ====================== */

function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('GradeChecker')
      .addItem('1) ตั้งค่าชีตครั้งแรก', 'setupSheets')
      .addItem('2) ตั้งรหัสผ่านครู (สำหรับแดชบอร์ดครู)', 'setTeacherPasswordPrompt')
      .addItem('3) ตั้งโฟลเดอร์รูปนักเรียน (แสดงในหน้าเช็คชื่อ)', 'setPhotoFolderPrompt')
      .addItem('รีเฟรชรูปนักเรียน', 'refreshPhotos')
      .addItem('ซิงค์คอลัมน์คะแนนตามชีต assignments', 'syncScoreColumns')
      .addItem('รีเซ็ตรหัสผ่านนักเรียน (กรอกเลขประจำตัว)', 'resetStudentPasswordPrompt')
      .addToUi();
  } catch (_) {}
}

/** สร้างชีตที่ขาดอยู่ ไม่ทับข้อมูลเดิม */
function setupSheets() {
  const ss = getSS_();

  if (!ss.getSheetByName(SHEET_STUDENTS)) {
    const stu = ss.insertSheet(SHEET_STUDENTS);
    stu.getRange(1, 1, 1, STUDENT_HEADERS.length).setValues([STUDENT_HEADERS]).setFontWeight('bold');
    stu.setFrozenRows(1);
  }

  if (!ss.getSheetByName(SHEET_ASSIGNMENTS)) {
    const asg = ss.insertSheet(SHEET_ASSIGNMENTS);
    asg.getRange(1, 1, 1, ASSIGNMENT_HEADERS.length).setValues([ASSIGNMENT_HEADERS]).setFontWeight('bold');
    const rows = seedAssignments_();
    asg.getRange(2, 1, rows.length, ASSIGNMENT_HEADERS.length).setValues(rows);
    asg.setFrozenRows(1);
  }

  let sc = ss.getSheetByName(SHEET_SCORES);
  if (!sc) {
    // ถ้าแท็บแรกเป็นรายชื่อที่นำเข้ามาแล้ว (A1 = classRoom) ให้เปลี่ยนชื่อเป็น scores แทนการสร้างใหม่
    const first = ss.getSheets()[0];
    if (first && str_(first.getRange(1, 1).getValue()) === 'classRoom' &&
        first.getName() !== SHEET_STUDENTS && first.getName() !== SHEET_ASSIGNMENTS) {
      first.setName(SHEET_SCORES);
      sc = first;
    }
  }
  if (!sc) {
    sc = ss.insertSheet(SHEET_SCORES);
    sc.getRange(1, 1, 1, SCORE_BASE_HEADERS.length).setValues([SCORE_BASE_HEADERS]).setFontWeight('bold');
    sc.setFrozenRows(1);
  }

  getResetSheet_();
  getAttendanceSheet_();
  syncScoreColumns();
  syncAttendanceRows_();

  try {
    SpreadsheetApp.getUi().alert(
      'ตั้งค่าชีตเรียบร้อย\n\nขั้นต่อไป:\n1) เมนู GradeChecker > ตั้งรหัสผ่านครู\n2) ทำให้ใช้งานได้ > เว็บแอป\n3) หน้าครูคือลิงก์เว็บแอป ต่อท้ายด้วย ?page=teacher');
  } catch (_) {}
}

/** เพิ่มคอลัมน์ <assignmentKey>_score ที่ยังไม่มีในชีต scores และคง updatedAt ไว้ท้ายสุด */
function syncScoreColumns() {
  const sc = getSheet_(SHEET_SCORES);
  const asg = readObjects_(getSheet_(SHEET_ASSIGNMENTS))
    .filter(a => str_(a.assignmentKey))
    .sort((a, b) => Number(a.sortOrder || 9999) - Number(b.sortOrder || 9999));

  let idx = headerIndex_(sc);
  SCORE_BASE_HEADERS.forEach(h => {
    if (!idx[h]) {
      sc.getRange(1, sc.getLastColumn() + 1).setValue(h).setFontWeight('bold');
      idx = headerIndex_(sc);
    }
  });

  if (idx.updatedAt) sc.deleteColumn(idx.updatedAt);
  asg.forEach(a => {
    const col = str_(a.assignmentKey) + '_score';
    idx = headerIndex_(sc);
    if (!idx[col]) sc.getRange(1, sc.getLastColumn() + 1).setValue(col).setFontWeight('bold');
  });
  sc.getRange(1, sc.getLastColumn() + 1).setValue('updatedAt').setFontWeight('bold');
}

function setTeacherPasswordPrompt() {
  const ui = SpreadsheetApp.getUi();
  const res = ui.prompt('ตั้งรหัสผ่านครู', 'กรอกรหัสผ่านสำหรับเข้าแดชบอร์ดครู (อย่างน้อย 8 ตัวอักษร)', ui.ButtonSet.OK_CANCEL);
  if (res.getSelectedButton() !== ui.Button.OK) return;
  const pw = res.getResponseText();
  if (pw.length < 8) {
    ui.alert('รหัสผ่านสั้นเกินไป ต้องมีอย่างน้อย 8 ตัวอักษร');
    return;
  }
  setTeacherPassword_(pw);
  ui.alert('ตั้งรหัสผ่านครูเรียบร้อย');
}

function resetStudentPasswordPrompt() {
  const ui = SpreadsheetApp.getUi();
  const res = ui.prompt('รีเซ็ตรหัสผ่าน', 'กรอกเลขประจำตัวนักเรียน (นักเรียนจะลงทะเบียนตั้งรหัสผ่านใหม่ได้)', ui.ButtonSet.OK_CANCEL);
  if (res.getSelectedButton() !== ui.Button.OK) return;
  const ok = resetStudentPassword_(res.getResponseText());
  if (ok) closeResetRequests_(res.getResponseText(), REQ_DONE);
  ui.alert(ok ? 'รีเซ็ตเรียบร้อย นักเรียนไปที่แท็บ "ลงทะเบียนครั้งแรก" เพื่อตั้งรหัสผ่านใหม่' : 'ไม่พบเลขประจำตัวนี้ในชีต students');
}

/* ---------- ข้อมูลตั้งต้นของชีต assignments (อิงตารางคะแนนที่ให้มา แก้ได้ในชีต) ---------- */

function seedAssignments_() {
  const chapterOfWeek = w => w <= 7 ? 1 : (w <= 10 ? 2 : (w <= 12 ? 3 : 4));
  const chapterName = {
    1: 'บทที่ 1 การเคลื่อนที่และแรง',
    2: 'บทที่ 2 แรงในธรรมชาติ',
    3: 'บทที่ 3 พลังงาน',
    4: 'บทที่ 4 คลื่นกล'
  };
  const quizWeeks = { 3: [1, 1], 7: [2, 1], 11: [3, 2], 13: [4, 3], 16: [5, 4] }; // สัปดาห์ -> [ลำดับควิซ, บท]
  const sem = 2, subject = CONFIG.SUBJECT;
  const rows = [];
  let order = 0;

  for (let w = 1; w <= 16; w++) {
    if (w <= 15) {
      const ch = chapterName[chapterOfWeek(w)];
      rows.push(['lab' + w, ch, 'แลปปฏิบัติการ', 'แลปที่ ' + w, 'แลป', '', 1, ++order, sem, subject, 'TRUE', '']);
      rows.push(['ws' + w, ch, 'แบบฝึกหัดในชีท', 'ชีทที่ ' + w, 'แบบฝึกหัด', '', 2, ++order, sem, subject, 'TRUE', '']);
    }
    if (quizWeeks[w]) {
      const q = quizWeeks[w];
      rows.push(['quiz' + q[0], chapterName[q[1]], 'ควิซสั้น', 'ควิซที่ ' + q[0] + ' (สัปดาห์ ' + w + ')', 'สอบเก็บ', '', 3, ++order, sem, subject, 'TRUE', '']);
    }
    if (w === 7) {
      rows.push(['midterm', 'สอบกลางภาค', '', 'สอบกลางภาค (บทที่ 1)', 'สอบ', '', 20, ++order, sem, subject, 'TRUE', '']);
    }
  }
  rows.push(['final', 'สอบปลายภาค', '', 'สอบปลายภาค', 'สอบ', '', 20, ++order, sem, subject, 'TRUE', '']);
  return rows;
}

/* ====================== เกมภารกิจนักฟิสิกส์ ====================== */
/*
 * นักเรียนยืนยันตัวตนด้วย ห้อง + เลขที่ + เลขประจำตัว (ต้องตรงกับทะเบียนในชีต scores)
 * ทุกคำตอบในเกมถูกบันทึกเป็น 1 แถวในชีต gameLog (เพิ่มแถวอย่างเดียว ปลอดภัยเมื่อมีคนส่งพร้อมกัน)
 */
const SHEET_GAME = 'gameLog';
const GAME_HEADERS = ['timestamp', 'classRoom', 'studentNo', 'studentId', 'fullName', 'level', 'cp', 'attempt', 'event', 'answer', 'correct', 'ok', 'hearts', 'hint', 'stars', 'coins', 'code'];
const GAME_EVENTS = ['answer', 'finish', 'over'];

function getGameSheet_() {
  const ss = getSS_();
  let sh = ss.getSheetByName(SHEET_GAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_GAME);
    sh.getRange(1, 1, 1, GAME_HEADERS.length).setValues([GAME_HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

/** หาแถวในทะเบียนที่ ห้อง + เลขที่ + เลขประจำตัว ตรงกันทั้งหมด */
function gameMatch_(classRoom, studentNo, studentId) {
  const room = normRoom_(classRoom), id = normId_(studentId);
  if (!room || !id || !str_(studentNo)) return null;
  return loadRoster_().filter(r => normRoom_(r.classRoom) === room && normId_(r.studentId) === id && sameNumber_(r.studentNo, studentNo))[0] || null;
}

function gameProgressOf_(studentId) {
  const sh = getSS_().getSheetByName(SHEET_GAME);
  const prog = {};
  if (!sh) return prog;
  const id = normId_(studentId);
  readObjects_(sh).forEach(r => {
    if (normId_(r.studentId) !== id) return;
    const lv = Number(r.level);
    if (!(lv >= 1 && lv <= 4)) return;
    const p = prog[lv] || (prog[lv] = { att: 0, best: 0, code: '', cp: 0 });
    const att = Number(r.attempt) || 0;
    if (att > p.att) { p.att = att; p.cp = 0; }
    const ev = str_(r.event);
    if (ev === 'over' && att + 1 > p.att) { p.att = att + 1; p.cp = 0; }
    if (ev === 'answer' && str_(r.ok) === '1' && att === p.att) p.cp = Math.max(p.cp, (Number(r.cp) || 0) + 1);
    if (ev === 'finish') { const st = Number(r.stars) || 0; if (st >= p.best) { p.best = st; p.code = str_(r.code); } }
  });
  return prog;
}

/** เข้าเกม: ตรวจว่าตรงกับทะเบียน แล้วคืนชื่อและความคืบหน้าเดิม (เล่นต่อข้ามเครื่องได้) */
function gameIdentify(classRoom, studentNo, studentId) {
  try {
    const r = gameMatch_(classRoom, studentNo, studentId);
    if (!r) return fail_('ข้อมูลไม่ตรงกับรายชื่อ ตรวจห้อง เลขที่ และเลขประจำตัวอีกครั้ง');
    return {
      success: true,
      student: { classRoom: str_(r.classRoom), studentNo: Number(r.studentNo) || str_(r.studentNo), studentId: normId_(r.studentId), fullName: str_(r.fullName) },
      progress: gameProgressOf_(r.studentId)
    };
  } catch (e) {
    return fail_('เกิดข้อผิดพลาด: ' + e.message);
  }
}

function gameNum_(v, lo, hi) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '';
  return Math.max(lo, Math.min(hi, Math.round(n * 1000) / 1000));
}

/** บันทึกเหตุการณ์ในเกม (ส่งมาได้ครั้งละหลายรายการ) */
function gameLog(ident, events) {
  try {
    ident = ident || {};
    const r = gameMatch_(ident.classRoom, ident.studentNo, ident.studentId);
    if (!r) return fail_('ข้อมูลไม่ตรงกับรายชื่อ');
    const list = (Array.isArray(events) ? events : []).slice(0, 30);
    const sh = getGameSheet_();
    const now = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'd/M/yyyy HH:mm:ss');
    let n = 0;
    list.forEach(ev => {
      ev = ev || {};
      const event = str_(ev.event);
      const level = Number(ev.level);
      if (GAME_EVENTS.indexOf(event) === -1 || !(level >= 1 && level <= 4)) return;
      sh.appendRow([
        str_(ev.at) || now, str_(r.classRoom), Number(r.studentNo) || str_(r.studentNo), normId_(r.studentId), str_(r.fullName),
        level, gameNum_(ev.cp, 0, 1), gameNum_(ev.attempt, 0, 999), event,
        gameNum_(ev.answer, -1e6, 1e6), gameNum_(ev.correct, -1e6, 1e6), ev.ok ? 1 : 0,
        gameNum_(ev.hearts, 0, 3), ev.hint ? 1 : 0, gameNum_(ev.stars, 0, 3), gameNum_(ev.coins, 0, 9999),
        safeText_(String(ev.code || '').slice(0, 30))
      ]);
      n++;
    });
    return { success: true, saved: n };
  } catch (e) {
    return fail_('บันทึกผลไม่สำเร็จ: ' + e.message);
  }
}

/** ข้อมูลทั้งหมดสำหรับแดชบอร์ดเกม (ครูเท่านั้น) */
function teacherGameData(token) {
  return teacherGuard_(token, () => {
    const roster = loadRoster_().map(r => [str_(r.classRoom), Number(r.studentNo) || str_(r.studentNo), normId_(r.studentId), str_(r.fullName)]);
    const sh = getSS_().getSheetByName(SHEET_GAME);
    const rows = sh ? readObjects_(sh).map(o => GAME_HEADERS.map(h => h === 'timestamp' ? fmtDate_(o[h]) || str_(o[h]) : (o[h] === undefined ? '' : o[h]))) : [];
    return { headers: GAME_HEADERS, roster: roster, rows: rows };
  });
}

/* ---------- ตรวจทานกระดาษคำตอบ Quiz (ครูเท่านั้น) ----------
 * แท็บ <quiz>Review: 1 แถว = กระดาษ 1 คน (classRoom, studentNo, set, i1..iN, orig, note, adj, reviewed, reviewedAt, pack, off, len)
 * รูปสแกน (ทุกหน้าของคนหนึ่งต่อกันเป็นรูปเดียว) เก็บใน Google Drive (โฟลเดอร์ส่วนตัวที่แชร์ให้ service account) ไม่อยู่ใน repo
 */
const REVIEWS = {
  quiz1: { title: 'Quiz 1', pages: 2, max: 3, full: [1, 1, 1, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    names: ['1(ก) t', '1(ก) Δt', '1(ก) Δx', '1(ก) v', '1(ข)', '1(ค)', '1(ง)', '2(ก)', '2(ข)', '2(ค)', '2(ง)', '2(จ)', '3(ก)', '3(ข)', '3(ค)', '3(ง)'] },
  quiz2: { title: 'Quiz 2', pages: 3, max: 3, full: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 1, 1, 1, 1, 1],
    names: ['1(ก) t', '1(ก) Δt', '1(ก) Δx', '1(ก) v', '1(ข)', '1(ค)', '1(ง)', '2(ก)', '2(ข)', '2(ค)', '3(ก)', '3(ข)', '3(ค)', '3(ง)', '4(ก)', '4(ข)', '4(ค)', '4(ง)'],
    /* เหตุผลเริ่มต้นเมื่อได้ไม่เต็ม: [ได้บางส่วน, ได้ 0] — ครูแก้รายคนได้ (คอลัมน์ why) */
    whyDef: [
      ['', 'เวลาต้องนับสะสมจากจุด 0: จุด 10, 20, 30 ห่างกันทีละ 10 ช่วงจุด ช่วงละ 0.02 s ดังนั้น t = 0, 0.2, 0.4, 0.6 s'],
      ['Δt ถูกเพียงบางช่วง', 'Δt ของแต่ละช่วง (10 ช่วงจุด) = 10 × 0.02 = 0.2 s'],
      ['Δx ถูกเพียงบางช่วง', 'Δx = ตำแหน่งปลาย − ตำแหน่งต้นของแต่ละช่วง (ไม่ใช่ตำแหน่งสะสม)'],
      ['หาร Δx ÷ Δt ถูกวิธี แต่ใช้ค่าที่ผิดมาจากช่องก่อนหน้า หรือผิดบางช่วง', 'v = Δx ÷ Δt ของแต่ละช่วง'],
      ['วิธีหา a ถูก แต่คำตอบไม่ถูก (เช่น ไม่แปลง cm/s² เป็น m/s² หรือใช้ค่าที่ผิดมาจากตาราง)', 'a = (v₂ − v₁) ÷ Δt จากความเร็ว 2 ช่วงที่ติดกัน (Δt = 0.2 s) แล้วแปลง cm/s² เป็น m/s² (÷ 100)'],
      ['ใช้ ΣF = ma ถูก แต่ใช้ค่า a ที่ผิดมาจากข้อ (ข) หรือตอบไม่ครบ (ΣF และจำนวนนอต)', 'ΣF = ma (มวลเป็น kg, a เป็น m/s²) แล้วจำนวนนอต = ΣF ÷ 1 N'],
      ['ตอบถูกว่าความเร่งเพิ่มหรือลด แต่ไม่ได้บอกว่าเป็นกี่เท่า หรือไม่ได้ให้เหตุผล', 'ต้องบอกว่า a เปลี่ยนเป็นกี่เท่า พร้อมเหตุผลจาก a = ΣF ÷ m'],
      ['ค่าที่ใช้ต่อในข้อ (ข) ถูก แต่ไม่ได้เขียนแรงลัพธ์ให้ชัดเจน', 'ΣF = F − f เพราะแรงเสียดทานมีทิศตรงข้ามกับแรงผลัก'],
      ['วิธีถูก (a = ΣF ÷ m) แต่ใช้ ΣF ที่ผิดมาจากข้อ (ก) หรือคำนวณผิด', 'a = ΣF ÷ m'],
      ['ขนาดถูก แต่เครื่องหมายผิด หรือไม่ได้อธิบายความหมายของเครื่องหมาย', 'เหลือแรงเสียดทานแรงเดียว a = −f ÷ m เป็นลบ หมายถึงความเร่งมีทิศตรงข้ามการเคลื่อนที่ กล่องจึงช้าลง'],
      ['ขนาดถูก แต่ไม่ได้ระบุเครื่องหมายลบ (แรงที่ B ทำต่อ A มีทิศไปทางซ้าย)', 'ตามกฎข้อที่ 3 แรงที่ B ทำต่อ A มีขนาดเท่ากับแรงที่ A ผลัก B แต่ทิศตรงข้าม จึงเป็นลบ'],
      ['ถูกเพียงค่าเดียว — a ของแต่ละคน = แรงที่กระทำต่อคนนั้น ÷ มวลของคนนั้น', 'a_A = F_A ÷ m_A และ a_B = F_B ÷ m_B'],
      ['ถูกเพียงค่าเดียว — เริ่มจากหยุดนิ่ง v = a × t ของแต่ละคน', 'จาก a = (v₂ − v₁) ÷ t เมื่อ v₁ = 0 จะได้ v₂ = a × t ของแต่ละคน'],
      ['ตอบได้เพียงส่วนเดียว — ต้องบอกทั้งว่าไม่หักล้างเพราะกระทำต่อวัตถุคนละก้อน และ a ต่างกันเพราะมวลต่างกัน', 'ไม่หักล้างเพราะแรงคู่นี้กระทำต่อวัตถุคนละก้อน และ a ต่างกันเพราะมวลต่างกัน (a = F ÷ m)'],
      ['คำตอบถูก แต่ไม่ได้ให้เหตุผล หรือเหตุผลไม่ครบ', 'คำตอบหรือเหตุผลยังไม่ถูกต้อง หรือไม่ได้ตอบ'],
      ['คำตอบถูก แต่ไม่ได้ให้เหตุผล หรือเหตุผลไม่ครบ', 'คำตอบหรือเหตุผลยังไม่ถูกต้อง หรือไม่ได้ตอบ'],
      ['คำตอบถูก แต่ไม่ได้ให้เหตุผล หรือเหตุผลไม่ครบ', 'คำตอบหรือเหตุผลยังไม่ถูกต้อง หรือไม่ได้ตอบ'],
      ['คำตอบถูก แต่ไม่ได้ให้เหตุผล หรือเหตุผลไม่ครบ', 'คำตอบหรือเหตุผลยังไม่ถูกต้อง หรือไม่ได้ตอบ']] }
};

/** เหตุผลที่นักเรียนเห็น: ของครูรายคนก่อน ไม่มีก็ใช้ค่าเริ่มต้นตามระดับคะแนน */
function finalWhy_(items, why, cfg) {
  const out = {}, def = cfg.whyDef || [];
  items.forEach((g, i) => {
    if (!(g < cfg.full[i])) return;   /* ได้เต็มไม่ต้องมีเหตุผล */
    const own = why[i] || why[String(i)];
    if (own) out[i] = own;
    else if (def[i]) { const t = def[i][g > 0 ? 0 : 1]; if (t) out[i] = t; }
  });
  return out;
}
const REVIEW_KEY = 'quiz1';   /* ค่าเริ่มต้นเมื่อหน้าเว็บไม่ได้ระบุ */

function reviewCfg_(quiz) {
  const k = str_(quiz) || REVIEW_KEY;
  const c = REVIEWS[k];
  if (!c) throw new Error('ไม่รู้จักควิซ: ' + k);
  return Object.assign({ key: k, sheet: k + 'Review', total: c.full.reduce((a, b) => a + b, 0) }, c);
}

function reviewSheet_(cfg) {
  const ss = getSS_();
  let sh = ss.getSheetByName(cfg.sheet);
  if (!sh && cfg.key === 'quiz1' && typeof __reviewSeed !== 'undefined' && __reviewSeed) {
    const rows = JSON.parse(__reviewSeed);
    sh = ss.insertSheet(cfg.sheet);
    sh.getRange(1, 1, rows.length, rows[0].length).setValues(rows.map(r => r.map(v => v == null ? '' : v)));
  }
  return sh || null;
}

function reviewItems_(r, cfg) {
  const a = [];
  for (let i = 1; i <= cfg.full.length; i++) a.push(toNum_(r['i' + i]) || 0);
  return a;
}

function reviewScore3_(items, cfg) {
  const t = items.reduce((s, x) => s + x, 0);
  return Math.round(t * cfg.max / cfg.total * 10 + 1e-9) / 10;
}

function reviewRoster_(room, cfg) {
  const out = {};
  readObjects_(getSheet_(SHEET_SCORES)).forEach(s => {
    if (normRoom_(s.classRoom) !== normRoom_(room)) return;
    out[String(Number(s.studentNo))] = { id: normId_(s.studentId), name: str_(s.fullName), published: s[cfg.key + '_score'] };
  });
  return out;
}

function reviewInfo_(cfg) {
  return { quiz: cfg.key, title: cfg.title, pages: cfg.pages, max: cfg.max, total: cfg.total, full: cfg.full, names: cfg.names, whyDef: cfg.whyDef || [],
    quizzes: Object.keys(REVIEWS).map(k => ({ key: k, title: REVIEWS[k].title })) };
}

function teacherGetReview(token, classRoom, quiz) {
  return teacherGuard_(token, () => {
    const cfg = reviewCfg_(quiz);
    const sh = reviewSheet_(cfg);
    const all = sh ? readObjects_(sh) : [];
    const rooms = [];
    all.forEach(r => { const x = str_(r.classRoom); if (rooms.indexOf(x) < 0) rooms.push(x); });
    rooms.sort();
    const room = (str_(classRoom) && rooms.indexOf(str_(classRoom)) >= 0) ? str_(classRoom) : (rooms[0] || '');
    const roster = room ? reviewRoster_(room, cfg) : {};
    const seen = {};
    const papers = all.filter(r => normRoom_(r.classRoom) === normRoom_(room)).map(r => {
      const no = String(Number(r.studentNo));
      seen[no] = true;
      const st = roster[no] || {};
      const items = reviewItems_(r, cfg);
      let orig = items;
      try { orig = JSON.parse(str_(r.orig) || 'null') || items; } catch (e) { /* ใช้ค่าปัจจุบัน */ }
      let adj = null;
      try { adj = str_(r.adj) ? JSON.parse(str_(r.adj)) : null; } catch (e) { adj = null; }
      const pub = st.published;
      return {
        no: Number(no), name: st.name || '', set: toNum_(r.set), items: items, orig: orig,
        note: str_(r.note), fb: str_(r.fb), why: parseWhy_(r.why), flag: isFlag_(r.flag), adj: adj, reviewed: str_(r.reviewed) !== '' && str_(r.reviewed).toUpperCase() !== 'FALSE',
        reviewedAt: fmtDate_(r.reviewedAt), score: reviewScore3_(items, cfg), hasScan: !!(str_(r.pack) && Number(r.len) > 0),
        published: (pub === '' || pub == null) ? null : (isScoreX_(pub) ? 'x' : toNum_(pub))
      };
    }).sort((a, b) => a.no - b.no);
    const absent = Object.keys(roster).filter(no => !seen[no]).map(no => ({ no: Number(no), name: roster[no].name }))
      .sort((a, b) => a.no - b.no);
    return Object.assign(reviewInfo_(cfg), { rooms: rooms, room: room, papers: papers, absent: absent });
  });
}

function findReviewRow_(sh, room, no) {
  return readObjects_(sh).find(r => normRoom_(r.classRoom) === normRoom_(room) && sameNumber_(r.studentNo, no));
}

/** เหตุผลรายข้อ: JSON {"<index>": "ข้อความ"} */
function parseWhy_(v) {
  try { const o = JSON.parse(str_(v) || '{}'); return (o && typeof o === 'object' && !Array.isArray(o)) ? o : {}; } catch (e) { return {}; }
}

function teacherSaveReview(token, classRoom, studentNo, items, adjJson, reviewed, quiz, whyJson) {
  return teacherGuard_(token, () => {
    const cfg = reviewCfg_(quiz);
    if (!Array.isArray(items) || items.length !== cfg.full.length) throw new Error('ข้อมูลคะแนนไม่ครบ');
    const clean = items.map((v, i) => {
      const n = Number(v), f = cfg.full[i];
      if (!(n >= 0 && n <= f && Math.round(n * 2) === n * 2)) throw new Error('คะแนนข้อที่ ' + (i + 1) + ' ไม่ถูกต้อง');
      return n;
    });
    let adj = '';
    if (adjJson) {
      adj = String(adjJson);
      if (adj.length > 4000) throw new Error('ข้อมูลตำแหน่งกรอบยาวเกินไป');
      JSON.parse(adj);
    }
    return withLock_(() => {
      const sh = reviewSheet_(cfg);
      const r = sh && findReviewRow_(sh, classRoom, studentNo);
      if (!r) throw new Error('ไม่พบกระดาษของเลขที่นี้');
      const idx = headerIndex_(sh);
      sh.getRange(r._row, idx.i1, 1, cfg.full.length).setValues([clean]);
      sh.getRange(r._row, idx.adj).setValue(adj);
      if (whyJson !== undefined && whyJson !== null && idx.why) {
        const w = parseWhy_(whyJson), wout = {};
        Object.keys(w).forEach(k => { const t = String(w[k] || '').trim(); if (t && Number(k) >= 0 && Number(k) < cfg.full.length) wout[k] = t.slice(0, 500); });
        sh.getRange(r._row, idx.why).setValue(Object.keys(wout).length ? JSON.stringify(wout) : '');
      }
      if (reviewed !== null && reviewed !== undefined) {
        sh.getRange(r._row, idx.reviewed).setValue(reviewed ? 'TRUE' : '');
        sh.getRange(r._row, idx.reviewedAt).setValue(reviewed ? new Date() : '');
      }
      /* ถ้าคนนี้มีคะแนนบนเว็บแล้ว แก้ที่นี่ = อัปเดตคะแนนบนเว็บด้วย */
      const score = reviewScore3_(clean, cfg);
      let published = null;
      const st = reviewRoster_(classRoom, cfg)[String(Number(studentNo))];
      if (st && str_(st.published) !== '' && !isScoreX_(st.published)) {
        const ssh = getSheet_(SHEET_SCORES), sidx = headerIndex_(ssh), row = findRowById_(ssh, sidx, st.id);
        if (row && sidx[cfg.key + '_score']) {
          ssh.getRange(row, sidx[cfg.key + '_score']).setValue(score);
          if (sidx.updatedAt) ssh.getRange(row, sidx.updatedAt).setValue(new Date());
          published = score;
        }
      }
      return { score: score, published: published };
    });
  });
}

/** ส่งคะแนนทั้งห้องขึ้นเว็บนักเรียน (เขียน <quiz>_score) ส่งได้ทุกเมื่อ แม้ยังไม่ได้กดยืนยันว่าตรวจทานแล้ว */
function teacherPublishReview(token, classRoom, quiz) {
  return teacherGuard_(token, () => withLock_(() => {
    const cfg = reviewCfg_(quiz);
    const sh0 = reviewSheet_(cfg);
    const rows = sh0 ? readObjects_(sh0).filter(r => normRoom_(r.classRoom) === normRoom_(classRoom)) : [];
    if (!rows.length) throw new Error('ไม่พบข้อมูลห้องนี้');
    const roster = reviewRoster_(classRoom, cfg);
    const sh = getSheet_(SHEET_SCORES);
    const col = getOrCreateCol_(sh, cfg.key + '_score');
    const idx = headerIndex_(sh);
    let n = 0;
    rows.forEach(r => {
      const st = roster[String(Number(r.studentNo))];
      if (!st) return;
      const row = findRowById_(sh, idx, st.id);
      if (!row) return;
      sh.getRange(row, col).setValue(reviewScore3_(reviewItems_(r, cfg), cfg));
      if (idx.updatedAt) sh.getRange(row, idx.updatedAt).setValue(new Date());
      n++;
    });
    return { published: n };
  }));
}

/** นักเรียนดูกระดาษคำตอบของตัวเอง (เห็นได้เมื่อครูส่งคะแนนขึ้นเว็บแล้ว) */
const REVIEW_FLAG_MSG = 'ตรวจพบคำตอบที่ตรงกับข้อสอบชุดที่ไม่ใช่ของตนเอง กรุณาติดต่ออาจารย์';
function isFlag_(v) { const t = str_(v).toUpperCase(); return t !== '' && t !== 'FALSE' && t !== '0'; }

function reviewAnyRow_(roster, cfg) {
  if (!roster) return null;
  const sh = getSS_().getSheetByName(cfg.sheet);
  return sh ? (findReviewRow_(sh, roster.classRoom, roster.studentNo) || null) : null;
}

/** ครูติ๊ก/เอาติ๊กออก "คำตอบไม่ตรงชุด" (คอลัมน์ flag ในแท็บตรวจทาน) */
function teacherSetReviewFlag(token, classRoom, studentNo, quiz, on) {
  return teacherGuard_(token, () => withLock_(() => {
    const cfg = reviewCfg_(quiz);
    const sh = reviewSheet_(cfg);
    const r = sh && findReviewRow_(sh, classRoom, studentNo);
    if (!r) throw new Error('ไม่พบกระดาษของเลขที่นี้');
    const col = getOrCreateCol_(sh, 'flag');
    sh.getRange(r._row, col).setValue(on ? 'TRUE' : '');
    return { flag: !!on };
  }));
}

function reviewRowFor_(roster, cfg) {
  if (!roster) return null;
  const sh = getSS_().getSheetByName(cfg.sheet);
  if (!sh) return null;
  const r = findReviewRow_(sh, roster.classRoom, roster.studentNo);
  return r && str_(r.pack) && Number(r.len) > 0 ? r : null;
}

function getMyPaper(token, key) {
  try {
    const id = sessionStudentId_(token);
    if (!id) return fail_('หมดเวลาการใช้งาน กรุณาเข้าสู่ระบบใหม่', { expired: true });
    if (!REVIEWS[str_(key)]) return fail_('ยังไม่มีกระดาษคำตอบของงานนี้');
    const cfg = reviewCfg_(key);
    const me = loadRoster_().find(r => normId_(r.studentId) === id);
    if (!me || str_(me[cfg.key + '_score']) === '') return fail_('ยังไม่มีกระดาษคำตอบของงานนี้');
    const any = reviewAnyRow_(me, cfg);
    if (any && isFlag_(any.flag)) return fail_(REVIEW_FLAG_MSG, { flag: true });
    const r = reviewRowFor_(me, cfg);
    if (!r) return fail_('ยังไม่มีรูปกระดาษคำตอบของคุณในระบบ');
    return { success: true, items: reviewItems_(r, cfg), full: cfg.full, names: cfg.names, pages: cfg.pages, set: toNum_(r.set), fb: str_(r.fb), why: finalWhy_(reviewItems_(r, cfg), parseWhy_(r.why), cfg),
      scan: { file: str_(r.pack), off: Number(r.off), len: Number(r.len) } };
  } catch (e) {
    return fail_('เกิดข้อผิดพลาด: ' + e.message);
  }
}

/** คืนตำแหน่งรูปสแกนใน Drive (ฝั่งเซิร์ฟเวอร์ดึงรูปต่อให้) */
function teacherGetScan(token, classRoom, studentNo, quiz) {
  return teacherGuard_(token, () => {
    const cfg = reviewCfg_(quiz);
    const sh = reviewSheet_(cfg);
    const r = sh && findReviewRow_(sh, classRoom, studentNo);
    if (!r) throw new Error('ไม่พบกระดาษของเลขที่นี้');
    if (!(str_(r.pack) && Number(r.len) > 0)) throw new Error('ยังไม่มีรูปสแกนของคนนี้');
    return { scan: { file: str_(r.pack), off: Number(r.off), len: Number(r.len) } };
  });
}

/* ---------- ผลสอบกลางภาครายข้อ ----------
 * แท็บ midtermReview: 1 แถว = นักเรียน 1 คน (คำตอบปรนัย 30 ตัว, คะแนนอัตนัย e1..e10 ส่วนละ 0.5, หมายเหตุ, ตำแหน่งรูป)
 * แท็บ midtermItems : โจทย์ ตัวเลือก เฉลย แนวคำตอบ — อยู่ในชีตส่วนตัวเท่านั้น ห้ามใส่ใน repo และห้ามส่งเฉลย (key, miss*) ให้นักเรียน
 * สร้างทั้งสองแท็บครั้งแรกจากไฟล์ตั้งต้นใน Drive ส่วนตัว
 */
const EXAM_KEY = 'midterm';
const EXAM_SHEET = 'midtermReview';
const EXAM_ITEMS = 'midtermItems';
const EXAM_ESSAY = 10;
const EXAM_OPEN = true; /* เปิดให้นักเรียนดูคำตอบของตัวเอง (false = ปิดปุ่มและปิดข้อมูลฝั่งนักเรียน) */
const EXAM_PASS = 12;   /* เกณฑ์ผ่าน และเพดานคะแนนหลังแก้สอบ */

function examMcKeys_(sh) {
  return readObjects_(sh).filter(o => /^\d+$/.test(str_(o.no))).map(o => str_(o.key));
}

/** คะแนนที่หายไปของแต่ละข้อ: {'1':0.5,'e3':0.25} เฉพาะข้อที่ยังไม่ได้เต็ม */
function examLost_(r, keys) {
  const lost = {}, ans = str_(r.answers);
  keys.forEach((k, i) => { if (ans[i] !== k) lost[i + 1] = 0.5; });
  examEssay_(r).forEach((v, i) => { if (v < 0.5) lost['e' + (i + 1)] = 0.5 - v; });
  return lost;
}

function examFix_(r) {
  try { return JSON.parse(str_(r.fix) || '{}') || {}; } catch (e) { return {}; }
}

/** คะแนนเดิม + ข้อที่แก้ถูก แต่ไม่เกินเกณฑ์ผ่าน (คนที่ได้เกินอยู่แล้วคงคะแนนเดิม) */
function examScore_(lost, fix) {
  let base = 20, add = 0;
  Object.keys(lost).forEach(k => { base -= lost[k]; if (fix[k] === 'ok') add += lost[k]; });
  return { base: base, score: Math.max(base, Math.min(EXAM_PASS, base + add)) };
}

/** ครูติ๊กผลแก้สอบ: changes = {'3':'ok','e2':'lock','7':''} แล้วปรับคะแนนบนเว็บตาม
 *  ถ้าคะแนนบนเว็บถูกแก้ด้วยมือจนไม่ตรงกับระบบ จะไม่เขียนทับจนกว่าครูยืนยัน (force) */
function teacherSaveExamFix(token, classRoom, studentNo, changes, force) {
  return teacherGuard_(token, () => {
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new Error('ข้อมูลไม่ถูกต้อง');
    return withLock_(() => {
      const sh = examSheets_();
      const st = reviewRoster_(classRoom, { key: EXAM_KEY })[String(Number(studentNo))];
      const r = st && readObjects_(sh.review).find(x => normId_(x.studentId) === st.id);
      if (!r) throw new Error('ไม่พบข้อมูลสอบของเลขที่นี้');
      const lost = examLost_(r, examMcKeys_(sh.items)), fix = examFix_(r);
      const before = examScore_(lost, fix).score;
      Object.keys(changes).forEach(k => {
        const v = str_(changes[k]);
        if (!Object.prototype.hasOwnProperty.call(lost, k)) throw new Error('ข้อ ' + k + ' ได้คะแนนเต็มอยู่แล้ว');
        if (v === '') delete fix[k];
        else if (v === 'ok' || v === 'lock') fix[k] = v;
        else throw new Error('สถานะไม่ถูกต้อง');
      });
      const col = getOrCreateCol_(sh.review, 'fix'), at = getOrCreateCol_(sh.review, 'fixAt');
      sh.review.getRange(r._row, col).setValue(Object.keys(fix).length ? JSON.stringify(fix) : '');
      sh.review.getRange(r._row, at).setValue(new Date());
      const score = examScore_(lost, fix).score;
      let web = (str_(st.published) === '' || isScoreX_(st.published)) ? null : toNum_(st.published);
      let conflict = false;
      if (web !== null && web !== score) {
        if (force === true || Math.abs(web - before) < 0.001) {
          const ssh = getSheet_(SHEET_SCORES), sidx = headerIndex_(ssh), row = findRowById_(ssh, sidx, st.id);
          ssh.getRange(row, sidx[EXAM_KEY + '_score']).setValue(score);
          if (sidx.updatedAt) ssh.getRange(row, sidx.updatedAt).setValue(new Date());
          web = score;
        } else conflict = true;
      }
      return { fix: fix, score: score, web: web, conflict: conflict };
    });
  });
}

function examSheets_() {
  const ss = getSS_();
  if ((!ss.getSheetByName(EXAM_SHEET) || !ss.getSheetByName(EXAM_ITEMS)) && typeof __examSeed !== 'undefined' && __examSeed) {
    const seed = JSON.parse(__examSeed);
    [[EXAM_SHEET, seed.review], [EXAM_ITEMS, seed.items]].forEach(p => {
      if (ss.getSheetByName(p[0])) return;
      const rows = p[1], sh = ss.insertSheet(p[0]);
      sh.getRange(1, 1, rows.length, rows[0].length).setValues(rows.map(r => r.map(v => v == null ? '' : v)));
    });
  }
  const a = ss.getSheetByName(EXAM_SHEET), b = ss.getSheetByName(EXAM_ITEMS);
  if (!a || !b) throw new Error('ยังไม่มีข้อมูลผลสอบกลางภาค (โหลดไฟล์ตั้งต้นจาก Drive ไม่สำเร็จ)');
  return { review: a, items: b };
}

function examEssay_(r) {
  const out = [];
  for (let i = 1; i <= EXAM_ESSAY; i++) out.push(toNum_(r['e' + i]) || 0);
  return out;
}

/** นักเรียนดูผลสอบกลางภาคของตัวเอง: เฉพาะข้อที่ผิด ไม่ส่งเฉลยและไม่บอกว่าตัวเลือกใดถูก
 *  รหัสนักเรียนมาจาก session เท่านั้น · sid ใช้ภายในเซิร์ฟเวอร์เพื่อเติมหมายเหตุอัตนัยและรูป แล้วถูกลบก่อนส่งออก */
function getMyExam(token) {
  try {
    const id = sessionStudentId_(token);
    if (!id) return fail_('หมดเวลาการใช้งาน กรุณาเข้าสู่ระบบใหม่', { expired: true });
    if (!EXAM_OPEN) return fail_('ยังไม่เปิดให้ดูคำตอบ');
    const me = loadRoster_().find(r => normId_(r.studentId) === id);
    const r = me && str_(me[EXAM_KEY + '_score']) !== '' && readObjects_(examSheets_().review).find(x => normId_(x.studentId) === id);
    if (!r) return fail_('ยังไม่มีผลสอบรายข้อของคุณในระบบ');
    const ans = str_(r.answers), fix = examFix_(r), e = examEssay_(r), mc = [], es = [];
    let full = 0;
    readObjects_(examSheets_().items).forEach(o => {
      const no = str_(o.no);
      if (/^\d+$/.test(no)) {
        full++;
        const a = ans[Number(no) - 1];
        if (a === str_(o.key)) return;
        const k = Number(a);
        mc.push({ n: Number(no), g: str_(o.group), t: str_(o.topic), q: str_(o.question), c: [1, 2, 3, 4].map(i => str_(o['c' + i])), me: k >= 1 && k <= 4 ? k : 0,
          m: k >= 1 && k <= 4 ? str_(o['smiss' + k]) : k === 5 ? 'ฝนช่อง 5 ซึ่งไม่มีในข้อสอบ' : a === '*' ? 'ฝนมากกว่า 1 ตัวเลือก' : 'ไม่ได้ฝนคำตอบ', h: str_(o.guide), fix: fix[no] || '' });
        return;
      }
      const i = Number(no.slice(1)) - 1, q = Math.floor(i / 2);
      if (!es[q]) es[q] = { n: q + 1, t: str_(o.group).replace(/^ข้อ \d+\s*/, ''), s: 0, p: [] };
      es[q].s += e[i];
      if (e[i] < 0.5) es[q].p.push({ k: no, t: str_(o.topic), s: e[i], h: str_(o.question), fix: fix[no] || '' });
    });
    const got = full - mc.length, eg = e.reduce((a, b) => a + b, 0);
    return { success: true, sid: id, base: round2_(got / 2 + eg), sim: /กระดาษจำลอง/.test(str_(r.note)), mc: { got: got, full: full, items: mc }, es: { got: eg, full: EXAM_ESSAY / 2, items: es },
      scan: str_(r.pack) && Number(r.len) > 0 ? { file: str_(r.pack), off: Number(r.off), len: Number(r.len) } : null };
  } catch (e) {
    return fail_('เกิดข้อผิดพลาด: ' + e.message);
  }
}

/** ภาพลายมืออัตนัยของตัวเอง (เซิร์ฟเวอร์เติมรูปจากรหัสใน session) */
function getMyExamEssay(token) {
  const id = sessionStudentId_(token);
  if (!id) return fail_('หมดเวลาการใช้งาน กรุณาเข้าสู่ระบบใหม่', { expired: true });
  if (!EXAM_OPEN) return fail_('ยังไม่เปิดให้ดูคำตอบ');
  const me = loadRoster_().find(r => normId_(r.studentId) === id);
  if (!me || str_(me[EXAM_KEY + '_score']) === '') return fail_('ยังไม่มีผลสอบรายข้อของคุณในระบบ');
  return { success: true, sid: id };
}

function teacherGetExam(token, classRoom) {
  return teacherGuard_(token, () => {
    const sh = examSheets_();
    const mc = [], essay = [];
    readObjects_(sh.items).forEach(o => {
      const no = str_(o.no);
      if (/^e\d+$/.test(no)) { essay.push({ group: str_(o.group), topic: str_(o.topic), want: str_(o.question), miss: str_(o.miss1 || o.guide) }); return; }
      mc.push({ no: Number(no), group: str_(o.group), topic: str_(o.topic), q: str_(o.question), c: [1, 2, 3, 4].map(k => str_(o['c' + k])),
        key: Number(o.key), guide: str_(o.guide), miss: [1, 2, 3, 4].map(k => str_(o['miss' + k])) });
    });
    const all = readObjects_(sh.review);
    const rooms = [], stats = {};
    all.forEach(r => {
      const x = str_(r.classRoom);
      if (!stats[x]) { rooms.push(x); stats[x] = { n: 0, mc: mc.map(() => [0, 0, 0, 0]), es: essay.map(() => [0, 0, 0]) }; }
      const s = stats[x], ans = str_(r.answers);
      s.n++;
      mc.forEach((q, i) => { const k = Number(ans[i]); if (k >= 1 && k <= 4) s.mc[i][k - 1]++; });
      examEssay_(r).forEach((v, i) => { if (s.es[i]) s.es[i][v >= 0.5 ? 0 : v > 0 ? 1 : 2]++; });
    });
    rooms.sort();
    const room = rooms.indexOf(str_(classRoom)) >= 0 ? str_(classRoom) : (rooms[0] || '');
    const roster = room ? reviewRoster_(room, { key: EXAM_KEY }) : {};
    const byId = {}, nicks = nickMap_();
    Object.keys(roster).forEach(no => { byId[roster[no].id] = { nick: nicks[roster[no].id] || '', no: Number(no), name: roster[no].name, web: roster[no].published }; });
    const seen = {};
    const students = all.filter(r => normRoom_(r.classRoom) === normRoom_(room)).map(r => {
      const id = normId_(r.studentId), st = byId[id] || {};
      seen[id] = true;
      return { no: st.no || Number(r.studentNo), name: st.name || '', nick: st.nick || '', answers: str_(r.answers), essay: examEssay_(r), check: str_(r.check), note: str_(r.note), fix: examFix_(r),
        hasScan: !!(str_(r.pack) && Number(r.len) > 0), web: (st.web === '' || st.web == null) ? null : toNum_(st.web) };
    }).sort((a, b) => a.no - b.no);
    const absent = Object.keys(byId).filter(id => !seen[id]).map(id => ({ no: byId[id].no, name: byId[id].name, nick: byId[id].nick })).sort((a, b) => a.no - b.no);
    return { rooms: rooms, room: room, mc: mc, essay: essay, stats: stats, students: students, absent: absent, pass: EXAM_PASS };
  });
}

/** ตำแหน่งรูปกระดาษคำตอบปรนัย (ตัดชื่อและรหัสออกแล้ว) ฝั่งเซิร์ฟเวอร์ดึงรูปต่อให้ */
function teacherGetExamSheet(token, classRoom, studentNo) {
  return teacherGuard_(token, () => {
    const st = reviewRoster_(classRoom, { key: EXAM_KEY })[String(Number(studentNo))];
    const r = st && readObjects_(examSheets_().review).find(x => normId_(x.studentId) === st.id);
    if (!r) throw new Error('ไม่พบกระดาษของเลขที่นี้');
    if (!(str_(r.pack) && Number(r.len) > 0)) throw new Error('ยังไม่มีรูปกระดาษคำตอบของคนนี้');
    return { scan: { file: str_(r.pack), off: Number(r.off), len: Number(r.len) } };
  });
}
