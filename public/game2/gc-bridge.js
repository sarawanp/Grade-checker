/* ตัวเชื่อมเกมฟิสิกส์รันเนอร์ (Pillowfort) กับ GradeChecker
   - เข้าเกมด้วยห้อง/เลขที่/เลขประจำตัว ตรวจกับรายชื่อ (gameIdentify)
   - ส่งผลการเล่นลงแท็บ gameLog (gameLog) แบบคิว ส่งซ้ำอัตโนมัติเมื่อเน็ตหลุด
   - โหมดครู: ทดลองเล่นได้ ไม่บันทึกผล มีปุ่มดูเฉลย */
(function () {
  var UK = 'gc2_u', QK = 'gc2_q';
  function ls(k, v) { try { if (v === undefined) { var r = localStorage.getItem(k); return r ? JSON.parse(r) : null; } localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } }
  var U = ls(UK), Q = ls(QK) || [], flushing = false, ROOMS = ['ม.4.1', 'ม.4.2', 'ม.4.3', 'ม.4.4', 'ม.4.5', 'ม.4.6'];
  function save() { ls(UK, U); }
  function LV(n) { U.lv = U.lv || {}; return U.lv[n] || (U.lv[n] = { att: 0, best: 0, code: '' }); }
  function api(fn, args) { return new Promise(function (ok, bad) { google.script.run.withSuccessHandler(ok).withFailureHandler(bad)[fn].apply(null, args); }); }
  function now() { return new Date().toLocaleString('en-GB', { timeZone: 'Asia/Bangkok' }).replace(',', ''); }
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function code(level, stars, att) { return 'V2-' + level + stars + '-' + (hash(U.room + '|' + U.no + '|' + level + '|' + stars + '|' + att + '|v2') % 46656).toString(36).toUpperCase().padStart(3, '0'); }

  function glog(ev) {
    if (!U || U.demo) return;
    ev.at = now(); Q.push(ev); ls(QK, Q); flush();
  }
  function flush() {
    if (flushing || !Q.length || !U || U.demo) return;
    flushing = true; var batch = Q.slice(0, 20); sync('wait');
    api('gameLog', [{ classRoom: U.room, studentNo: U.no, studentId: U.id }, batch]).then(function (r) {
      flushing = false;
      if (r && r.success) { Q = Q.slice(batch.length); ls(QK, Q); if (Q.length) flush(); else sync('ok'); } else sync('err');
    }).catch(function () { flushing = false; sync('err'); setTimeout(flush, 15000); });
  }
  setInterval(flush, 30000); addEventListener('online', flush);

  function sync(st) {
    var b = document.getElementById('gc-sync'); if (!b) return;
    if (U && U.demo) { b.textContent = '👩‍🏫 โหมดครู · ไม่บันทึกผล'; b.className = 'gc-sync demo'; return; }
    b.textContent = st === 'ok' ? '☁ บันทึกแล้ว' : st === 'wait' ? '☁ กำลังส่ง…' : '☁ รอส่ง ' + Q.length + ' รายการ';
    b.className = 'gc-sync ' + (st === 'ok' ? 'ok' : 'wait');
  }

  window.GC = {
    get user() { return U; },
    saveId: function () { return U ? (U.demo ? 'demo' : U.id) : 'guest'; },
    ctx: function (level) { return U ? { room: U.room, no: U.no, att: LV(level).att } : null; },
    answer: function (level, cp, val, correct, ok, hearts, hint) {
      if (!U) return;
      glog({ event: 'answer', level: level, cp: cp, attempt: LV(level).att, answer: val, correct: correct, ok: ok ? 1 : 0, hearts: Math.max(0, hearts), hint: hint ? 1 : 0, code: 'v2' });
    },
    over: function (level) {
      if (!U) return; var a = LV(level).att;
      glog({ event: 'over', level: level, attempt: a, hearts: 0, code: 'v2' });
      LV(level).att = a + 1; save();
    },
    finish: function (level, stars, coins, hearts) {
      if (!U) return; var s = LV(level), c = code(level, stars, s.att);
      if (stars >= s.best) { s.best = stars; s.code = c; } save();
      glog({ event: 'finish', level: level, attempt: s.att, stars: stars, coins: coins, hearts: hearts, code: c });
    },
    answerNow: function () { try { var G = window.__RUNNER.gameState, cp = G.checkpoints[G.cpIndex]; return cp ? cp.answer : null; } catch (e) { return null; } }
  };

  /* ---------- ความคืบหน้าจากเซิร์ฟเวอร์ ---------- */
  function mergeProgress(p) {
    Object.keys(p || {}).forEach(function (k) { var s = LV(+k), q = p[k]; s.att = Math.max(s.att, q.att || 0); if ((q.best || 0) >= s.best) { s.best = q.best || 0; s.code = q.code || s.code; } });
    save(); applyStars();
  }
  function applyStars() {
    var R = window.__RUNNER; if (!R) return;
    try {
      var saveData = R.saveData, changed = false;
      [1, 2, 3, 4].forEach(function (n) {
        var b = (U.lv && U.lv[n] && U.lv[n].best) || 0;
        if (b > (saveData.stars[n] || 0)) { saveData.stars[n] = b; changed = true; }
        if (b > 0 && n < 4 && saveData.unlocked.indexOf(n + 1) < 0) { saveData.unlocked.push(n + 1); changed = true; }
      });
      if (changed) { R.persistSave(); R.renderMapCards(); R.updateHud(); }
    } catch (e) {}
  }

  /* ---------- หน้าเข้าเกม ---------- */
  function el(h) { var d = document.createElement('div'); d.innerHTML = h; return d.firstElementChild; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function login() {
    var o = el('<div id="gc-login" class="gc-ov"><div class="gc-card">' +
      '<h2>⚡ ฟิสิกส์รันเนอร์</h2><p>กรอกให้ตรงกับรายชื่อในเว็บเช็คคะแนน ผลการเล่นจะถูกส่งให้ครู<br>ตัวเลขโจทย์ของแต่ละคนไม่เหมือนกัน</p>' +
      '<div class="gc-grid"><label>ห้อง<select id="gc-room"></select></label><label>เลขที่<input id="gc-no" type="number" inputmode="numeric" min="1" max="60"></label>' +
      '<label>เลขประจำตัว<input id="gc-id" inputmode="numeric" maxlength="10"></label></div>' +
      '<div id="gc-err" class="gc-err"></div><div id="gc-ok"></div>' +
      '<button id="gc-go" class="gc-btn">ตรวจรายชื่อ ▶</button>' +
      '<a href="#" id="gc-teacher" class="gc-link">👩‍🏫 โหมดครู (ทดลองเล่น ไม่บันทึกผล)</a><div id="gc-tbox"></div></div></div>');
    document.body.appendChild(o);
    var sel = o.querySelector('#gc-room');
    function fill() { sel.innerHTML = ROOMS.map(function (r) { return '<option>' + esc(r) + '</option>'; }).join(''); }
    fill();
    api('getPublicConfig', []).then(function (r) { if (r && r.rooms && r.rooms.length) { ROOMS = r.rooms; fill(); } }).catch(function () {});
    var go = o.querySelector('#gc-go'), err = o.querySelector('#gc-err'), ok = o.querySelector('#gc-ok');
    go.onclick = function () {
      var room = sel.value, no = o.querySelector('#gc-no').value.trim(), id = o.querySelector('#gc-id').value.replace(/\s+/g, '');
      if (!no || !id) { err.textContent = 'กรอกเลขที่และเลขประจำตัวให้ครบ'; return; }
      err.textContent = ''; go.disabled = true; go.textContent = 'กำลังตรวจ…';
      api('gameIdentify', [room, no, id]).then(function (r) {
        go.disabled = false; go.textContent = 'ตรวจรายชื่อ ▶';
        if (!r || !r.success) { err.textContent = (r && r.message) || 'ตรวจไม่ผ่าน'; return; }
        var s = r.student; go.style.display = 'none';
        ok.innerHTML = '<div class="gc-found">พบชื่อ <b>' + esc(s.fullName) + '</b><br>' + esc(s.classRoom) + ' เลขที่ ' + esc(s.studentNo) + '</div>' +
          '<div class="gc-row"><button class="gc-btn" id="gc-yes">ใช่ ฉันเอง ▶</button><button class="gc-btn ghost" id="gc-not">ไม่ใช่</button></div>';
        ok.querySelector('#gc-not').onclick = function () { ok.innerHTML = ''; go.style.display = ''; };
        ok.querySelector('#gc-yes').onclick = function () {
          U = { id: id, name: s.fullName, room: s.classRoom, no: String(s.studentNo), lv: {} }; save();
          Object.keys(r.progress || {}).forEach(function (k) { var q = r.progress[k]; U.lv[k] = { att: q.att || 0, best: q.best || 0, code: q.code || '' }; }); save();
          location.reload();
        };
      }).catch(function () { go.disabled = false; go.textContent = 'ตรวจรายชื่อ ▶'; err.textContent = 'เชื่อมต่อระบบไม่ได้ ลองใหม่อีกครั้ง'; });
    };
    o.querySelector('#gc-teacher').onclick = function (e) {
      e.preventDefault();
      var b = o.querySelector('#gc-tbox');
      b.innerHTML = '<div class="gc-row"><input type="password" id="gc-pw" placeholder="รหัสผ่านครู (เดียวกับหน้าครู)"><button class="gc-btn" id="gc-pwgo">เข้า</button></div><div class="gc-err" id="gc-pwerr"></div>';
      var pw = b.querySelector('#gc-pw'); pw.focus();
      var tgo = function () {
        api('teacherLogin', [pw.value]).then(function (r) {
          if (r && r.success) { api('teacherLogout', [r.token]).catch(function () {}); U = { id: 'DEMO', name: 'ครู (สาธิต)', room: sel.value || 'ม.4.1', no: o.querySelector('#gc-no').value || '1', lv: {}, demo: true }; save(); location.reload(); }
          else b.querySelector('#gc-pwerr').textContent = (r && r.message) || 'รหัสผ่านไม่ถูกต้อง';
        }).catch(function () { b.querySelector('#gc-pwerr').textContent = 'เชื่อมต่อระบบไม่ได้'; });
      };
      b.querySelector('#gc-pwgo').onclick = tgo; pw.onkeydown = function (e) { if (e.key === 'Enter') tgo(); };
    };
  }

  function badge() {
    var map = document.getElementById('map-screen'); if (!map) return;
    var b = el('<div class="gc-who"><span>👤 ' + esc(U.name) + (U.demo ? '' : ' · ' + esc(U.room) + ' เลขที่ ' + esc(U.no)) + '</span><span id="gc-sync" class="gc-sync"></span><a href="#" id="gc-out">เปลี่ยนผู้เล่น</a></div>');
    map.insertBefore(b, map.firstChild);
    b.querySelector('#gc-out').onclick = function (e) { e.preventDefault(); if (Q.length && !U.demo && !confirm('ยังมีผลที่ส่งไม่สำเร็จ ' + Q.length + ' รายการ ออกเลยไหม?')) return; U = null; localStorage.removeItem(UK); location.reload(); };
    sync(Q.length ? 'err' : 'ok');
  }

  function teacherTools() {
    if (!U.demo) return;
    var h = document.getElementById('btn-hint'); if (!h) return;
    var b = el('<button id="gc-sol" class="pill pill-btn btn-sub" type="button" style="color:#d6452d">👁 เฉลย (ครู)</button>');
    h.parentNode.insertBefore(b, h.nextSibling);
    b.onclick = function () { var a = GC.answerNow(), i = document.getElementById('answer-input') || document.querySelector('.question-dock input'); if (a != null && i) { i.value = a; i.focus(); } };
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (!U) { login(); return; }
    badge(); teacherTools(); applyStars(); flush();
    if (!U.demo) api('gameIdentify', [U.room, U.no, U.id]).then(function (r) { if (r && r.success) mergeProgress(r.progress); }).catch(function () {});
  });
})();
