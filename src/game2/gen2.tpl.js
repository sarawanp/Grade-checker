/* ตัวสร้างโจทย์เกมฟิสิกส์รันเนอร์ (จาก Pillowfort) — โจทย์เจาะจงรายคน
   เลขโจทย์กำหนดจาก ห้อง + เลขที่ + ด่าน + รอบ: เลขที่ติดกันได้โจทย์ต่างกัน
   ใช้ร่วมกันทั้งเกม (public/game2) และ dashboard ครู (เฉลยรายคน) */
(function (root) {
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  var CTX = null, K = 0;
  function __pick(arr) {
    if (!CTX) return arr[Math.floor(Math.random() * arr.length)];
    var r = rng(hash(CTX.room + '|' + CTX.level + '|' + CTX.att + '|' + (K++) + '|' + arr.length));
    var idx = arr.map(function (_, i) { return i; });
    for (var i = idx.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)); var t = idx[i]; idx[i] = idx[j]; idx[j] = t; }
    var no = Math.max(1, parseInt(CTX.no, 10) || 1);
    return arr[idx[(no - 1) % arr.length]];
  }

/*BLOCK*/

  var GEN = { 1: generateLevel1Checkpoints, 2: generateLevel2Checkpoints, 3: generateLevel3Checkpoints, 4: generateLevel4Checkpoints };
  var TITLES = { find_vx: 'ข้ามดาดฟ้า (หา vx)', find_x: 'วางเบาะลม (หา x)', circular_v: 'กระโดดขึ้นม้าหมุน (หา v)', circular_f: 'ชิงช้าหมุน (หา F)',
    pendulum_T: 'โหนเถาวัลย์ (หา T)', pendulum_L: 'โหนลงเรือ (หา L)', spring_T: 'สปริงบอร์ด (หา T)', spring_k: 'ปรับสปริง (หา k)' };
  function make(level, ctx) {
    CTX = ctx ? { room: String(ctx.room || ''), no: ctx.no, att: +ctx.att || 0, level: level } : null; K = 0;
    try { return GEN[level](); } finally { CTX = null; }
  }
  /* สำหรับหน้าครู: โจทย์และเฉลยของนักเรียนคนหนึ่งในรอบหนึ่ง */
  function params(level, room, no, att) {
    return make(level, { room: room, no: no, att: att }).map(function (c) {
      var strip = function (h) { return String(h || '').replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(); };
      return { title: TITLES[c.type] || c.type, type: c.type, q: strip(c.givenHtml) + ' — ' + strip(c.questionHtml), ans: c.answer, unit: c.unit,
        sol: String(c.hintHtml || '').split(/<br\s*\/?>/).map(strip).filter(Boolean) };
    });
  }
  root.GEN2 = { make: make, params: params, TITLES: TITLES };
})(typeof window !== 'undefined' ? window : globalThis);
