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

    function pick(arr) {
      return __pick(arr);
    }

    function generateLevel4Checkpoints() {
      // Mass on a Spring: T = 2π√(m/k) with π = 3.14
      // m/k is always a clean perfect square (0.25, 1, 2.25, 4) -> clean T & integer k!
      const cp1Presets = [
        { m: 1, k: 4, T: 3.14 },
        { m: 2, k: 8, T: 3.14 },
        { m: 4, k: 16, T: 3.14 },
        { m: 4, k: 4, T: 6.28 },
        { m: 10, k: 10, T: 6.28 },
        { m: 25, k: 25, T: 6.28 },
        { m: 9, k: 4, T: 9.42 },
        { m: 18, k: 8, T: 9.42 },
        { m: 16, k: 4, T: 12.56 },
        { m: 20, k: 5, T: 12.56 },
        { m: 40, k: 10, T: 12.56 },
      ];
      const p1 = pick(cp1Presets);

      const cp2Presets = [
        { m: 2, T: 3.14, k: 8 },
        { m: 4, T: 3.14, k: 16 },
        { m: 5, T: 3.14, k: 20 },
        { m: 10, T: 6.28, k: 10 },
        { m: 25, T: 6.28, k: 25 },
        { m: 40, T: 6.28, k: 40 },
        { m: 9, T: 9.42, k: 4 },
        { m: 18, T: 9.42, k: 8 },
        { m: 36, T: 9.42, k: 16 },
        { m: 16, T: 12.56, k: 4 },
        { m: 20, T: 12.56, k: 5 },
        { m: 40, T: 12.56, k: 10 },
      ];
      const cp2Pool = cp2Presets.filter((p) => p.T !== p1.T);
      const p2 = pick(cp2Pool);

      return [
        {
          id: 1,
          type: 'spring_T',
          m: p1.m,
          k: p1.k,
          T: p1.T,
          answer: p1.T,
          unit: 's',
          givenHtml:
            `• มวลของไรเดอร์รวมกล่องพัสดุ (m) = <strong>${p1.m} kg</strong><br/>` +
            `• ค่านิจสปริงของแท่นเด้ง (k) = <strong>${p1.k} N/m</strong><br/>` +
            `• กำหนดให้ <strong>π = 3.14</strong>`,
          questionHtml: `แท่นสปริงยักษ์จะสั่นด้วยคาบการสั่น (<strong>T</strong>) กี่ s จึงจะส่งไรเดอร์ข้ามช่องสายพานได้พอดี?`,
          hintHtml:
            `<strong>💡 วิธีคิด:</strong><br/>` +
            `1) ใช้สูตรคาบการสั่นของมวลติดสปริง <strong>T = 2π√(m / k)</strong><br/>` +
            `2) นำมวล <strong>m</strong> หารด้วยค่านิจสปริง <strong>k</strong> แล้วถอดรากที่สอง<br/>` +
            `3) นำค่าที่ถอดรากแล้วไปคูณด้วย <strong>2π</strong> (โดย <strong>2 × 3.14 = 6.28</strong>)`,
          worldEdgeX: 2300,
          pitWidth: 360,
          springCenterX: 2470,
        },
        {
          id: 2,
          type: 'spring_k',
          m: p2.m,
          k: p2.k,
          T: p2.T,
          answer: p2.k,
          unit: 'N/m',
          givenHtml:
            `• มวลของไรเดอร์รวมกล่องพัสดุ (m) = <strong>${p2.m} kg</strong><br/>` +
            `• คาบการสั่นที่ต้องการ (T) = <strong>${p2.T} s</strong><br/>` +
            `• กำหนดให้ <strong>π = 3.14</strong>`,
          questionHtml: `ต้องปรับตั้งค่านิจสปริง (<strong>k</strong>) กี่ N/m เพื่อให้แท่นสปริงสั่นได้คาบ <strong>${p2.T} s</strong> พอดี?`,
          hintHtml:
            `<strong>💡 วิธีคิด:</strong><br/>` +
            `1) จากสูตร <strong>T = 2π√(m / k)</strong> ย้ายข้างเพื่อหา <strong>k</strong><br/>` +
            `2) นำคาบ <strong>T</strong> หารด้วย <strong>2π</strong> (<strong>6.28</strong>) แล้วนำไปยกกำลังสอง<br/>` +
            `3) นำมวล <strong>m</strong> หารด้วยผลลัพธ์ที่ได้: <strong>k = m / (T / 2π)²</strong>`,
          worldEdgeX: 4460,
          pitWidth: 380,
          springCenterX: 4640,
        },
      ];
    }

    function generateLevel3Checkpoints() {
      // Pendulum: T = 2π√(L/g) with g = 10 m/s², π = 3.14
      // k = √(L/g) in {0.5, 1, 1.5, 2, 2.5, 3} -> clean L = 10*k^2, T = 6.28*k
      const presets = [
        { L: 2.5, T: 3.14 },
        { L: 10, T: 6.28 },
        { L: 22.5, T: 9.42 },
        { L: 40, T: 12.56 },
        { L: 62.5, T: 15.7 },
        { L: 90, T: 18.84 },
      ];
      const p1 = pick(presets);
      const cp2Pool = presets.filter((p) => p.L !== p1.L && p.L <= 62.5);
      const p2 = pick(cp2Pool);

      return [
        {
          id: 1,
          type: 'pendulum_T',
          L: p1.L,
          T: p1.T,
          answer: p1.T,
          unit: 's',
          givenHtml:
            `• ความยาวของเถาวัลย์ (L) = <strong>${p1.L} m</strong><br/>` +
            `• ความเร่งโน้มถ่วง (g) = <strong>10 m/s²</strong><br/>` +
            `• กำหนดให้ <strong>π = 3.14</strong>`,
          questionHtml: `เมื่อไรเดอร์โหนเถาวัลย์ข้ามเหว คาบการแกว่งครบรอบ (<strong>T</strong>) จะมีค่ากี่ s?`,
          hintHtml:
            `<strong>💡 วิธีคิด:</strong><br/>` +
            `1) ใช้สูตรคาบการแกว่งของลูกตุ้มอย่างง่าย <strong>T = 2π√(L / g)</strong><br/>` +
            `2) นำ <strong>L</strong> หารด้วย <strong>g = 10</strong> แล้วถอดรากที่สอง<br/>` +
            `3) คูณด้วย <strong>2π</strong> (โดย <strong>2 × 3.14 = 6.28</strong>)`,
          worldEdgeX: 2300,
          ravineWidth: 360,
          pivotX: 2480,
          ropeLenPx: 205,
        },
        {
          id: 2,
          type: 'pendulum_L',
          L: p2.L,
          T: p2.T,
          answer: p2.L,
          unit: 'm',
          givenHtml:
            `• คาบการแกว่งเพื่อข้ามแม่น้ำป่า (T) = <strong>${p2.T}&nbsp;s</strong><br/>` +
            `• ความเร่งโน้มถ่วง (g) = <strong>10&nbsp;m/s²</strong><br/>` +
            `• กำหนดให้ <strong>π = 3.14</strong>`,
          questionHtml: `ต้องใช้เถาวัลย์ความยาว <strong>L</strong> กี่ m จึงจะแกว่งได้คาบ <strong>${p2.T} s</strong> พอดีเพื่อข้ามฝั่ง?`,
          hintHtml:
            `<strong>💡 วิธีคิด:</strong><br/>` +
            `1) จากสูตร <strong>T = 2π√(L / g)</strong> ย้ายข้างเพื่อหา <strong>L</strong><br/>` +
            `2) นำ <strong>T</strong> หารด้วย <strong>2π</strong> (<strong>6.28</strong>) ก่อน แล้วยกกำลังสอง<br/>` +
            `3) นำผลลัพธ์ไปคูณกับ <strong>g = 10</strong> เพื่อหาค่า <strong>L = g · (T / 2π)²</strong>`,
          worldEdgeX: 4460,
          ravineWidth: 380,
          pivotX: 4650,
          ropeLenPx: 215,
        },
      ];
    }

    function generateLevel2Checkpoints() {
      // Checkpoint 1: Carousel (ม้าหมุน) -> given r (m) and T (s), find v = 2πr / T (clean answer with π = 3.14)
      const cp1Presets = [
        { r: 4, T: 8, v: 3.14 },
        { r: 5, T: 10, v: 3.14 },
        { r: 5, T: 5, v: 6.28 },
        { r: 6, T: 6, v: 6.28 },
        { r: 6, T: 4, v: 9.42 },
        { r: 9, T: 6, v: 9.42 },
        { r: 10, T: 5, v: 12.56 },
        { r: 12, T: 6, v: 12.56 },
        { r: 10, T: 4, v: 15.7 },
        { r: 15, T: 6, v: 15.7 },
      ];
      const p1 = pick(cp1Presets);

      // Checkpoint 2: Spinning Ride (ชิงช้าหมุน / เครื่องเล่นเหวี่ยง) -> given m (kg), v (m/s), r (m), find F = mv² / r (clean integer N)
      const cp2Presets = [
        { m: 40, v: 6, r: 4, F: 360 },
        { m: 45, v: 8, r: 4, F: 720 },
        { m: 50, v: 6, r: 5, F: 360 },
        { m: 50, v: 10, r: 5, F: 1000 },
        { m: 50, v: 12, r: 6, F: 1200 },
        { m: 60, v: 10, r: 5, F: 1200 },
        { m: 60, v: 8, r: 8, F: 480 },
        { m: 40, v: 9, r: 6, F: 540 },
        { m: 55, v: 6, r: 3, F: 660 },
        { m: 48, v: 10, r: 8, F: 600 },
      ];
      const p2 = pick(cp2Presets);

      return [
        {
          id: 1,
          type: 'circular_v',
          r: p1.r,
          T: p1.T,
          answer: p1.v,
          unit: 'm/s',
          givenHtml:
            `• รัศมีของม้าหมุน (r) = <strong>${p1.r} m</strong><br/>` +
            `• คาบการหมุนครบ 1 รอบ (T) = <strong>${p1.T} s</strong><br/>` +
            `• กำหนดให้ <strong>π = 3.14</strong>`,
          questionHtml: `ม้าหมุนตัวนอกสุดเคลื่อนที่ด้วยอัตราเร็วเชิงเส้น <strong>v</strong> กี่ m/s ไรเดอร์จึงจะกระโดดขึ้นขี่ได้พอดี?`,
          hintHtml:
            `<strong>💡 วิธีคิด:</strong><br/>` +
            `1) การเคลื่อนที่ครบ 1 รอบมีระยะทางเท่ากับเส้นรอบวง <strong>2πr</strong><br/>` +
            `2) หาอัตราเร็วเชิงเส้นจาก <strong>v = 2πr / T</strong><br/>` +
            `3) แทนค่า <strong>π = 3.14</strong>, <strong>r</strong> และ <strong>T</strong> เพื่อคำนวณหา <strong>v</strong>`,
          worldEdgeX: 2340,
          rideCenterX: 2560,
        },
        {
          id: 2,
          type: 'circular_f',
          m: p2.m,
          v: p2.v,
          r: p2.r,
          answer: p2.F,
          unit: 'N',
          givenHtml:
            `• มวลของไรเดอร์รวมที่นั่ง (m) = <strong>${p2.m} kg</strong><br/>` +
            `• อัตราเร็วขณะหมุน (v) = <strong>${p2.v} m/s</strong><br/>` +
            `• รัศมีวงโคจรของชิงช้าหมุน (r) = <strong>${p2.r} m</strong>`,
          questionHtml: `ต้องใช้แรงสู่ศูนย์กลาง <strong>F</strong> กี่ N เพื่อดึงให้ไรเดอร์หมุนเป็นวงกลมได้อย่างปลอดภัย?`,
          hintHtml:
            `<strong>💡 วิธีคิด:</strong><br/>` +
            `1) ใช้สูตรแรงสู่ศูนย์กลาง <strong>F = mv² / r</strong><br/>` +
            `2) นำอัตราเร็ว <strong>v</strong> มายกกำลังสองก่อน (<strong>v²</strong>)<br/>` +
            `3) คูณด้วยมวล <strong>m</strong> แล้วหารด้วยรัศมี <strong>r</strong>`,
          worldEdgeX: 4380,
          rideCenterX: 4620,
        },
      ];
    }

    function generateLevel1Checkpoints() {
      // Checkpoint 1: given h1, h2, x -> find vx (clean integers!)
      // t in {1, 2, 3} -> y = 0.5 * 10 * t^2 = 5 * t^2
      const t1 = pick([2, 2, 3]); // 2s (y=20m) or 3s (y=45m) for rich dramatic drop
      const y1 = 5 * t1 * t1;
      const h2 = pick([10, 12, 15, 18, 20]);
      const h1 = h2 + y1;
      const vx1 = t1 === 2 ? pick([5, 6, 7, 8, 9, 10]) : pick([4, 5, 6, 7, 8]);
      const x1 = vx1 * t1;

      // Checkpoint 2: given y, vx -> find x to place airbag
      const t2 = pick([2, 3]);
      const y2 = 5 * t2 * t2; // 20m or 45m
      const vx2 = t2 === 2 ? pick([6, 7, 8, 9, 10, 11]) : pick([5, 6, 7, 8]);
      const x2 = vx2 * t2;

      return [
        {
          id: 1,
          type: 'find_vx',
          h1,
          h2,
          y: y1,
          x: x1,
          t: t1,
          answer: vx1,
          unit: 'm/s',
          givenHtml:
            `• ความสูงดาดฟ้าตึกต้นทาง (h<sub>1</sub>) = <strong>${h1} m</strong><br/>` +
            `• ความสูงดาดฟ้าตึกปลายทาง (h<sub>2</sub>) = <strong>${h2} m</strong><br/>` +
            `• ระยะห่างแนวราบถึงแผ่นรองจอด (x) = <strong>${x1} m</strong><br/>` +
            `• ความเร็วต้นแนวดิ่ง v<sub>y1</sub> = <strong>0 m/s</strong>`,
          questionHtml: `ไรเดอร์ต้องพุ่งออกไปด้วยความเร็วแนวราบ <strong>v<sub>x</sub></strong> กี่ m/s จึงจะลงตรงแผ่นรองจอดพอดี?`,
          hintHtml:
            `<strong>💡 วิธีคิด:</strong><br/>` +
            `1) หาระยะตกแนวดิ่งจาก <strong>y = h<sub>1</sub> - h<sub>2</sub></strong><br/>` +
            `2) หาเวลาที่ใช้ตกจาก <strong>y = ½gt²</strong> (เพราะ v<sub>y1</sub> = 0)<br/>` +
            `3) นำเวลา <strong>t</strong> ไปแทนใน <strong>x = v<sub>x</sub>t</strong> เพื่อหา <strong>v<sub>x</sub></strong>`,
          worldEdgeX: 1950,
          targetMetersX: x1,
          dropMetersY: y1,
        },
        {
          id: 2,
          type: 'find_x',
          y: y2,
          vx: vx2,
          t: t2,
          answer: x2,
          unit: 'm',
          givenHtml:
            `• ความสูงจากดาดฟ้าถึงพื้นเบาะลม (y) = <strong>${y2} m</strong><br/>` +
            `• ความเร็วแนวราบของไรเดอร์ (v<sub>x</sub>) = <strong>${vx2} m/s</strong><br/>` +
            `• ความเร็วต้นแนวดิ่ง v<sub>y1</sub> = <strong>0 m/s</strong>`,
          questionHtml: `ต้องวางเบาะลมห่างจากขอบตึกในแนวราบ <strong>x</strong> กี่ m ไรเดอร์จึงจะตกลงกลางเบาะลมพอดี?`,
          hintHtml:
            `<strong>💡 วิธีคิด:</strong><br/>` +
            `1) หาเวลา <strong>t</strong> ที่ไรเดอร์ใช้ตกถึงพื้นจาก <strong>y = ½gt²</strong><br/>` +
            `2) นำเวลา <strong>t</strong> ที่ได้ไปคูณกับ <strong>v<sub>x</sub></strong> ในสูตร <strong>x = v<sub>x</sub>t</strong> เพื่อหาระยะ <strong>x</strong>`,
          worldEdgeX: 3900,
          targetMetersX: x2,
          dropMetersY: y2,
        },
      ];
    }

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
