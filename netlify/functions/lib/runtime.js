/*
 * รัน Code.gs (ตรรกะเดิมที่ทดสอบแล้ว) ใน sandbox ต่อ 1 คำขอ โดยใช้ Google Sheets เป็นฐานข้อมูล
 * google = { getMeta, batchGet, batchUpdate, valuesBatchUpdate, valuesClear, valuesAppend, driveList, driveThumb }
 */
const vm = require('vm');
const crypto = require('crypto');

/* โค้ดถูกฝังเป็นสตริงโดย build.js (ไม่อ่านไฟล์ตอนรัน เพราะ Netlify รวมโค้ดเป็นไฟล์เดียว) */
const { MOCK_SRC, CODE_SRC } = require('./sources');
const MOCK = new vm.Script(MOCK_SRC, { filename: 'gas-mock.js' });
const CODE = new vm.Script(CODE_SRC, { filename: 'Code.gs' });

const CACHE_SHEET = '_cache';
/* ข้อมูลตั้งต้นของการตรวจทาน Quiz 1 (ไฟล์ JSON ในโฟลเดอร์ Drive ส่วนตัวที่แชร์ให้ service account) */
const REVIEW_SHEET = 'quiz1Review';
const REVIEW_FNS = new Set(['teacherGetReview', 'teacherSaveReview', 'teacherPublishReview', 'teacherGetScan', 'teacherSetReviewFlag']);
const REVIEW_SEED_FILE = '1H4C-1HcbOYGOhVOY6Xiqk8MplN7R5I8m';
/* ข้อมูลตั้งต้นผลสอบกลางภาครายข้อ (โฟลเดอร์ Drive ส่วนตัวเดียวกัน) */
const EXAM_FNS = new Set(['teacherGetExam', 'teacherGetExamSheet', 'teacherSaveExamFix', 'getMyExam']);
const EXAM_TABS = ['midtermReview', 'midtermItems'];
const EXAM_SEED_FILE = '1YPJBuKUyfI7C9d6WefhaQGl9mJY7BUh4';
/* หมายเหตุอัตนัยรายคนและตำแหน่งภาพลายมือ: { q:[โจทย์ 5 ข้อ], f:{ห้อง:ไฟล์}, s:{รหัส:[ห้อง, ตำแหน่งเริ่ม, [[ชื่อ,ขนาด]], {e1:ข้อความ}]} } */
const ESSAY_INDEX_FILE = '1yZ24WT6NuR4jBjdgTtesz3cyHfW3P_Tl';
let ESSAY_INDEX = null;
function essayIndex(google, env) {
  if (!ESSAY_INDEX) ESSAY_INDEX = google.driveMedia(env.MIDTERM_ESSAY_INDEX || ESSAY_INDEX_FILE).then((b) => JSON.parse(b.toString('utf8'))).catch((e) => { ESSAY_INDEX = null; throw e; });
  return ESSAY_INDEX;
}
const SCAN_MAX = 3 * 1024 * 1024;
const PROPS_SHEET = '_props';
const KV_HEAD = ['key', 'value', 'expiresAt'];

/* ฟังก์ชันที่เว็บเรียกได้ (ห้ามเรียกฟังก์ชันตั้งค่า/ภายในจากภายนอก) */
const ALLOWED = new Set([
  'getPublicConfig', 'getRegisterNames', 'registerStudent', 'loginStudent', 'logoutStudent',
  'requestPasswordReset', 'changePassword', 'getMyScores', 'getMyPaper', 'getMyExam', 'getMyExamEssay',
  'teacherLogin', 'teacherLogout', 'teacherInit', 'teacherGetAttendance', 'teacherSetAttendance',
  'teacherSetAttendanceBulk', 'teacherGetScores', 'teacherGetScorePair', 'teacherSetScore', 'teacherSetAssignmentWeek', 'teacherGetStudents',
  'teacherResetPassword', 'teacherDismissReset', 'teacherGetPhotos',
  'gameIdentify', 'gameLog', 'teacherGameData',
  'teacherGetReview', 'teacherSaveReview', 'teacherPublishReview', 'teacherGetScan', 'teacherSetReviewFlag',
  'teacherGetExam', 'teacherGetExamSheet', 'teacherSaveExamFix'
]);

function colLetter(n) { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
const q = (t) => "'" + String(t).replace(/'/g, "''") + "'";
const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');

function newContext(env) {
  const ctx = vm.createContext({ console });
  MOCK.runInContext(ctx);
  ctx.__rand = () => crypto.randomBytes(4).readUInt32BE(0) / 4294967296;
  CODE.runInContext(ctx);
  return ctx;
}

function readKv(values) {
  const rows = [];            // เก็บตำแหน่งแถวไว้ใช้อัปเดต
  const map = {};
  (values || []).slice(1).forEach((r, i) => {
    const k = String(r[0] === undefined ? '' : r[0]);
    if (!k) return;
    rows.push(k);
    map[k] = { row: i + 2, v: r[1] === undefined ? '' : String(r[1]), exp: Number(r[2]) || 0 };
  });
  return map;
}

/* ฟังก์ชันอ่านอย่างเดียวของนักเรียน: ใช้ข้อมูลที่โหลดไว้ในเครื่องเดียวกันได้ไม่เกิน snapshotTtlMs (ลดจำนวนครั้งที่เรียก Google) */
const SNAP_FNS = new Set(['getPublicConfig', 'getRegisterNames', 'getMyScores', 'gameIdentify', 'getMyExam', 'getMyExamEssay']);
/* แยกชุดข้อมูล: 'exam' มีแท็บผลสอบกลางภาค ใช้กับฟังก์ชันใน EXAM_FNS เท่านั้น */
let SNAPS = {};
let SNAP_LOADING = {};
const slotOf = (fn) => (EXAM_FNS.has(fn) ? 'exam' : 'main');

/* แท็บผลสอบกลางภาคมีโจทย์และเฉลย: โหลดเฉพาะฟังก์ชันใน EXAM_FNS (นักเรียนมีแค่ getMyExam ซึ่งไม่ส่งเฉลยออก) */
const tabsFor = (meta, fn) => meta.map((m) => m.title).filter((t) => EXAM_FNS.has(fn) || !EXAM_TABS.includes(t));

async function loadSnap(google, fn) {
  const meta = await google.getMeta();
  const titles = tabsFor(meta, fn);
  let raw;
  try { raw = titles.length ? await google.batchGet(titles) : {}; }
  catch (e) {
    /* รายชื่อชีตในแคชอาจเก่า (มีเครื่องอื่นเพิ่ม/ลบชีต) → ดึงใหม่แล้วลองอีกครั้ง */
    if (!/Google API 400/.test(String(e && e.message))) throw e;
    const m2 = await google.getMeta(true);
    return { t: Date.now(), meta: m2, raw: await google.batchGet(tabsFor(m2, fn)) };
  }
  return { t: Date.now(), meta, raw };
}

async function handleApi(body, deps) {
  const { google } = deps;
  const fn = body && body.fn;
  const args = body && body.args;
  if (typeof fn !== 'string' || !ALLOWED.has(fn)) return { status: 404, json: { success: false, message: 'ไม่พบคำสั่ง' } };
  if (!Array.isArray(args) || args.length > 8) return { status: 400, json: { success: false, message: 'คำขอไม่ถูกต้อง' } };
  const ttl = deps.snapshotTtlMs || 0;
  const slot = slotOf(fn);
  if (ttl > 0 && SNAP_FNS.has(fn) && SNAPS[slot] && Date.now() - SNAPS[slot].t < ttl) {
    const r = await execute(fn, args, deps, SNAPS[slot], true);
    if (r) return r;           /* null = ต้องใช้ข้อมูลล่าสุดจริง ๆ */
  }
  /* คำขออ่านที่มาพร้อมกันรอโหลดชุดเดียวกัน (ไม่ยิง Google คนละครั้ง) */
  const shareable = ttl > 0 && SNAP_FNS.has(fn);
  let snap;
  if (shareable) {
    if (!SNAP_LOADING[slot]) SNAP_LOADING[slot] = loadSnap(google, fn).then((x) => { SNAPS[slot] = x; SNAP_LOADING[slot] = null; return x; }, (e) => { SNAP_LOADING[slot] = null; throw e; });
    snap = await SNAP_LOADING[slot];
    const r = await execute(fn, args, deps, snap, true);
    if (r) return r;
  }
  snap = await loadSnap(google, fn);
  if (shareable) SNAPS[slot] = snap; else SNAPS = {};
  return execute(fn, args, deps, snap, false);
}

async function execute(fn, args, deps, snap, dry) {
  const { google, env } = deps;
  const meta = snap.meta;
  const raw = snap.raw;
  const titles = meta.map((m) => m.title);
  const ctx = newContext(env);

  const sheetsForGas = tabsFor(meta, fn).filter((t) => t !== CACHE_SHEET && t !== PROPS_SHEET).map((t) => ({ name: t, values: raw[t] || [] }));
  ctx.__loadSheetsJson = JSON.stringify(sheetsForGas);
  vm.runInContext('__loadSheets(__loadSheetsJson)', ctx);

  const cacheKv = readKv(raw[CACHE_SHEET]);
  const propsKv = readKv(raw[PROPS_SHEET]);
  const now = Date.now();
  const cacheSeed = {};
  Object.keys(cacheKv).forEach((k) => { if (cacheKv[k].exp > now) cacheSeed[k] = { v: cacheKv[k].v, exp: cacheKv[k].exp }; });
  ctx.__seedJson = JSON.stringify(cacheSeed);
  vm.runInContext('__cacheSeed(__seedJson)', ctx);
  const propSeed = {};
  Object.keys(propsKv).forEach((k) => { propSeed[k] = propsKv[k].v; });
  ctx.__seedJson = JSON.stringify(propSeed);
  vm.runInContext('__propsSeed(__seedJson, true)', ctx);

  /* 2) ค่าจาก environment: รหัสผ่านครู และโฟลเดอร์รูป */
  const tpw = env.TEACHER_PASSWORD || '';
  if (tpw.length >= 8) {
    const marker = sha('tpw|' + tpw);
    if (propSeed.T_SRC !== marker) {
      ctx.__tpw = tpw; ctx.__marker = marker;
      vm.runInContext("setTeacherPassword_(__tpw); PropertiesService.getScriptProperties().setProperty('T_SRC', __marker);", ctx);
    }
  }
  if (env.PHOTO_FOLDER_ID) {
    ctx.__seedJson = JSON.stringify({ PHOTO_FOLDER_ID: env.PHOTO_FOLDER_ID });
    vm.runInContext('__propsSeed(__seedJson, true)', ctx);
  }

  /* 3) สร้างชีตที่ยังไม่มีในครั้งแรกที่มีคนเข้า */
  if (!titles.includes('students') || !titles.includes('assignments')) {
    vm.runInContext('setupSheets()', ctx);
  }

  /* 4) รูปนักเรียน: ดึงจาก Drive ล่วงหน้า (โค้ดฝั่ง GAS เรียก DriveApp แบบ synchronous) */
  if (fn === 'teacherGetPhotos' && env.PHOTO_FOLDER_ID && google.driveList) {
    try {
      ctx.__room = String(args[1] === undefined ? '' : args[1]);
      const ids = JSON.parse(vm.runInContext(
        'JSON.stringify(readObjects_(getSheet_(SHEET_SCORES)).filter(r => normRoom_(r.classRoom) === normRoom_(__room)).map(r => normId_(r.studentId)))', ctx));
      const want = new Set(ids);
      const files = await google.driveList(env.PHOTO_FOLDER_ID);
      const thumbs = {};
      const todo = files.filter((f) => want.has(String(f.name).replace(/\.[A-Za-z0-9]+$/, '').trim()) && f.thumbnailLink);
      let next = 0;
      const worker = async () => {
        while (next < todo.length) {
          const f = todo[next++];
          try { thumbs[f.id] = (await google.driveThumb(f.thumbnailLink)).toString('base64'); } catch (_) { /* ข้ามรูปที่ดึงไม่ได้ */ }
        }
      };
      await Promise.all(Array.from({ length: 8 }, worker));
      ctx.__seedJson = JSON.stringify({ files: files.map((f) => ({ id: f.id, name: f.name })), thumbs });
      vm.runInContext('__driveSeed(__seedJson)', ctx);
    } catch (e) {
      console.error('drive prefetch failed', e.message);
      ctx.__seedJson = JSON.stringify({ files: [], thumbs: {} });
      vm.runInContext('__driveSeed(__seedJson)', ctx);
    }
  }

  /* 4.5) ตรวจทาน Quiz 1: ครั้งแรกที่ยังไม่มีแท็บ ให้ดึงข้อมูลตั้งต้นจาก Drive มาสร้าง */
  if (REVIEW_FNS.has(fn) && !titles.includes(REVIEW_SHEET) && google.driveMedia) {
    try { ctx.__reviewSeed = (await google.driveMedia(env.QUIZ1_REVIEW_SEED || REVIEW_SEED_FILE)).toString('utf8'); }
    catch (e) { console.error('review seed failed', e.message); }
  }

  if (EXAM_FNS.has(fn) && EXAM_TABS.some((t) => !titles.includes(t)) && google.driveMedia && vm.runInContext('(function (t) { try { requireTeacher_(t); return true; } catch (e) { return false; } })(' + JSON.stringify(String(args[0] || '')) + ')', ctx)) {
    try { ctx.__examSeed = (await google.driveMedia(env.MIDTERM_REVIEW_SEED || EXAM_SEED_FILE)).toString('utf8'); }
    catch (e) { console.error('exam seed failed', e.message); }
  }

  /* 5) เรียกฟังก์ชันจริง */
  ctx.__fn = fn;
  ctx.__argsJson = JSON.stringify(args);
  let resultJson;
  try {
    resultJson = vm.runInContext('JSON.stringify(globalThis[__fn].apply(null, JSON.parse(__argsJson)))', ctx, { timeout: 8000 });
  } catch (e) {
    console.error('function error', fn, e && e.stack || e);
    if (dry) return null;
    return { status: 500, json: { success: false, message: 'ระบบขัดข้อง ลองใหม่อีกครั้ง' } };
  }

  /* 6) บันทึกสิ่งที่เปลี่ยนกลับไปที่ Google Sheets */
  const sheetChanges = JSON.parse(vm.runInContext('__sheetExport()', ctx));
  const cacheChanges = JSON.parse(vm.runInContext('__cacheExport()', ctx));
  const propChanges = JSON.parse(vm.runInContext('__propsExport()', ctx));
  const hasChanges = sheetChanges.length || cacheChanges.length || propChanges.length;
  if (dry) {
    let ok = true;
    try { const j = JSON.parse(resultJson === undefined ? 'null' : resultJson); ok = !(j && j.success === false); } catch (_) { ok = false; }
    if (hasChanges || !ok) return null;
  }
  if (hasChanges) SNAPS = {};
  await flush(google, meta, sheetChanges, cacheChanges, propChanges, cacheKv, propsKv, raw);

  const out = resultJson === undefined ? null : JSON.parse(resultJson);
  /* ผลสอบกลางภาคของนักเรียน: เติมหมายเหตุอัตนัย / ภาพลายมือ จากรหัสใน session */
  if ((fn === 'getMyExam' || fn === 'getMyExamEssay') && out && out.success) {
    const sid = out.sid; delete out.sid;
    let ix = null, ent = null;
    try { ix = await essayIndex(google, env); ent = Object.prototype.hasOwnProperty.call(ix.s, sid) ? ix.s[sid] : null; }
    catch (e) { console.error('essay index failed', e.message); }
    if (fn === 'getMyExam') {
      out.es.items.forEach((q, i) => {
        q.q = (ix && ix.q[i]) || '';
        q.im = ent ? ent[2].map((x) => x[0]).filter((k) => k.replace(/[ab]$/, '') === String(q.n)) : [];
        q.p.forEach((p) => { p.m = (ent && ent[3][p.k]) || ''; delete p.k; });
      });
      out.extra = ent ? ent[2].map((x) => x[0]).filter((k) => k[0] === 'x') : [];
    } else {
      if (!ent || !ent[2].length) return { status: 200, json: { success: true, images: {} } };
      try {
        const total = ent[2].reduce((a, x) => a + x[1], 0);
        const buf = await google.driveRange(ix.f[ent[0]], ent[1], total);
        out.images = {}; let p = 0;
        ent[2].forEach((x) => { out.images[x[0]] = 'data:image/jpeg;base64,' + buf.subarray(p, p + x[1]).toString('base64'); p += x[1]; });
      } catch (e) { console.error('essay fetch failed', e.message); return { status: 200, json: { success: false, message: 'โหลดภาพลายมือไม่สำเร็จ ลองใหม่อีกครั้ง' } }; }
      return { status: 200, json: out };
    }
  }
  /* รูปสแกน: ดึงเฉพาะช่วงไบต์ของนักเรียนคนนั้นจากไฟล์รวมใน Drive */
  if ((fn === 'teacherGetScan' || fn === 'getMyPaper' || fn === 'teacherGetExamSheet' || fn === 'getMyExam') && out && out.success && out.scan) {
    const sc = out.scan; delete out.scan;
    if (!/^[A-Za-z0-9_-]{10,}$/.test(String(sc.file)) || !(sc.len > 0 && sc.len <= SCAN_MAX) || !(sc.off >= 0)) {
      return { status: 200, json: { success: false, message: 'ข้อมูลรูปไม่ถูกต้อง' } };
    }
    try { out.image = 'data:image/jpeg;base64,' + (await google.driveRange(sc.file, sc.off, sc.len)).toString('base64'); }
    catch (e) { console.error('scan fetch failed', e.message); if (fn === 'getMyExam') return { status: 200, json: out }; return { status: 200, json: { success: false, message: 'โหลดรูปสแกนไม่สำเร็จ ตรวจว่าแชร์โฟลเดอร์สแกนให้ service account แล้ว' } }; }
  }
  return { status: 200, json: out };
}

async function flush(google, meta, sheetChanges, cacheChanges, propChanges, cacheKv, propsKv, raw) {
  /* meta อาจมาจากแคช: ถ้าจะสร้างชีต/ขยายตาราง ให้ดึงข้อมูลล่าสุดก่อน เพื่อไม่ให้สร้างซ้ำหรือทำตารางเล็กลง */
  {
    const t0 = {}; meta.forEach((m) => { t0[m.title] = m; });
    let need = (cacheChanges.length && !t0[CACHE_SHEET]) || (propChanges.length && !t0[PROPS_SHEET]);
    sheetChanges.forEach((s) => {
      if (s.isNew || s.origName !== s.name) need = true;
      const m = t0[s.name];
      if (m && !s.isNew) s.dirty.forEach((d) => { if (d[0] > m.rows || d[1] > m.cols) need = true; });
    });
    if (need && google.getMeta) meta = await google.getMeta(true);
  }
  const byTitle = {};
  meta.forEach((m) => { byTitle[m.title] = m; });
  const structural = [];
  const gridNeeds = [];
  const newKv = [];
  const hasCache = !!byTitle[CACHE_SHEET];
  const hasProps = !!byTitle[PROPS_SHEET];
  if ((cacheChanges.length && !hasCache)) newKv.push(CACHE_SHEET);
  if ((propChanges.length && !hasProps)) newKv.push(PROPS_SHEET);

  sheetChanges.forEach((s) => {
    if (s.origName !== s.name && byTitle[s.origName]) {
      structural.push({ updateSheetProperties: { properties: { sheetId: byTitle[s.origName].sheetId, title: s.name }, fields: 'title' } });
      byTitle[s.name] = Object.assign({}, byTitle[s.origName], { title: s.name });
      delete byTitle[s.origName];
    }
  });
  sheetChanges.forEach((s) => {
    if (s.isNew && !byTitle[s.name]) {
      structural.push({ addSheet: { properties: { title: s.name, gridProperties: { rowCount: Math.max(s.rows + 20, 100), columnCount: Math.max(s.cols + 2, 10) } } } });
    }
  });
  newKv.forEach((t) => {
    structural.push({ addSheet: { properties: { title: t, gridProperties: { rowCount: 500, columnCount: 4 } } } });
  });
  sheetChanges.forEach((s) => {
    const m = byTitle[s.name];
    if (!m || s.isNew) return;
    let needRows = s.rows, needCols = s.cols;
    s.dirty.forEach((d) => { if (d[0] > needRows) needRows = d[0]; if (d[1] > needCols) needCols = d[1]; });
    if (needRows > m.rows || needCols > m.cols) {
      gridNeeds.push({ updateSheetProperties: { properties: { sheetId: m.sheetId, gridProperties: { rowCount: Math.max(m.rows, needRows), columnCount: Math.max(m.cols, needCols) } }, fields: 'gridProperties(rowCount,columnCount)' } });
    }
  });
  if (structural.length || gridNeeds.length) await google.batchUpdate(structural.concat(gridNeeds));

  /* เขียนค่า */
  const data = [];
  const appends = [];
  for (const s of sheetChanges) {
    if (s.full) {
      if (!s.isNew) await google.valuesClear(s.name);
      if (s.rows && s.cols) data.push({ range: q(s.name) + '!A1:' + colLetter(s.cols) + s.rows, values: s.full });
      continue;
    }
    const byRow = {};
    s.dirty.forEach((d) => { (byRow[d[0]] = byRow[d[0]] || []).push([d[1], d[2]]); });
    Object.keys(byRow).forEach((r) => {
      const cells = byRow[r].sort((a, b) => a[0] - b[0]);
      let i = 0;
      while (i < cells.length) {
        let j = i;
        while (j + 1 < cells.length && cells[j + 1][0] === cells[j][0] + 1) j++;
        const vals = cells.slice(i, j + 1).map((c) => c[1]);
        data.push({ range: q(s.name) + '!' + colLetter(cells[i][0]) + r + (j > i ? ':' + colLetter(cells[j][0]) + r : ''), values: [vals] });
        i = j + 1;
      }
    });
    s.appended.forEach((a) => appends.push({ title: s.name, row: a[1] }));
  }

  /* cache / props: เพิ่มคีย์ใหม่ด้วย append (ปลอดภัยเมื่อมีหลายคำขอพร้อมกัน), คีย์เดิมอัปเดตที่แถวเดิม */
  const kvWrite = (title, changes, kv, isProps) => {
    if (!changes.length) return;
    if (newKv.includes(title)) data.push({ range: q(title) + '!A1:C1', values: [KV_HEAD] });
    changes.forEach((c) => {
      const key = isProps ? c.k : c.h;
      const val = c.v, exp = isProps ? 0 : c.exp;
      if (kv[key]) data.push({ range: q(title) + '!B' + kv[key].row + ':C' + kv[key].row, values: [[val, exp]] });
      else appends.push({ title, row: [key, val, exp] });
    });
  };
  kvWrite(CACHE_SHEET, cacheChanges, cacheKv, false);
  kvWrite(PROPS_SHEET, propChanges, propsKv, true);

  /* ตัดคีย์ที่หมดอายุเมื่อชีต _cache โตเกินไป (ทำนาน ๆ ครั้ง) */
  const cacheRows = Object.keys(cacheKv).length;
  let prune = null;
  if (hasCache && cacheRows > 1500) {
    const now = Date.now();
    const live = Object.keys(cacheKv).filter((k) => cacheKv[k].exp > now).map((k) => [k, cacheKv[k].v, cacheKv[k].exp]);
    prune = [KV_HEAD].concat(live);
  }

  const grouped = {};
  appends.forEach((a) => { (grouped[a.title] = grouped[a.title] || []).push(a.row); });
  const jobs = [];
  if (data.length) jobs.push(google.valuesBatchUpdate(data));
  Object.keys(grouped).forEach((t) => jobs.push(google.valuesAppend(t, grouped[t])));
  await Promise.all(jobs);
  if (prune) { await google.valuesClear(CACHE_SHEET); await google.valuesBatchUpdate([{ range: q(CACHE_SHEET) + '!A1:C' + prune.length, values: prune }]); }
}

module.exports = { handleApi, ALLOWED, colLetter };
