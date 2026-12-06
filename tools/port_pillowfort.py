#!/usr/bin/env python3
"""ย้ายเกมที่ export จาก Pillowfort มาใช้กับ GradeChecker (public/game2)

ใช้: python3 tools/port_pillowfort.py <โฟลเดอร์ที่แตก zip แล้ว>
- โจทย์เจาะจงรายคน (ห้อง + เลขที่ + รอบ) ผ่าน gen2.js
- เข้าเกมด้วยรายชื่อ GradeChecker, บันทึกผลลงแท็บ gameLog, โหมดครู
- ตอบผิดบอกแค่ทิศทาง ไม่บอกว่าห่างจากคำตอบเท่าไร
- บีบอัดภาพ PNG
"""
import os, re, sys, shutil
from PIL import Image

SRC = sys.argv[1]
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'game2')
HERE = os.path.join(ROOT, 'src', 'game2')

html = open(os.path.join(SRC, 'index.html'), encoding='utf-8').read()

def rep(old, new, count=1):
    global html
    n = html.count(old)
    if n != count:
        sys.exit(f'patch failed ({n} matches): {old[:80]!r}')
    html = html.replace(old, new)

# 1) ไม่ใช้ storage ของ Pillowfort, โหลดตัวเชื่อม GradeChecker
html = re.sub(r'<script src="https://www\.gstatic\.com/pillowfort/storage/v1\.js"[^>]*></script>', '', html)
html = html.replace('<head>', '<head>\n<base href="/game2/">', 1)
rep('</head>', '<script src="/gas-shim.js"></script>\n<script src="gen2.js"></script>\n<script src="gc-bridge.js"></script>\n<link rel="stylesheet" href="gc-bridge.css">\n</head>')

# 2) แยกตัวสร้างโจทย์ออกเป็น gen2.js (ใช้ร่วมกับ dashboard)
lines = html.split('\n')
s = next(i for i, l in enumerate(lines) if 'function pick(arr)' in l)
st = next(i for i, l in enumerate(lines) if 'function generateLevel1Checkpoints' in l)
depth = 0
for e in range(st, len(lines)):
    depth += lines[e].count('{') - lines[e].count('}')
    if depth == 0 and e > st:
        break
block = '\n'.join(lines[s:e + 1])
for n in (1, 2, 3, 4):
    assert f'function generateLevel{n}Checkpoints' in block
wrap = '\n'.join(f'    function generateLevel{n}Checkpoints() {{ return GEN2.make({n}, GC.ctx({n})); }}' for n in (1, 2, 3, 4))
lines[s:e + 1] = [wrap]
html = '\n'.join(lines)
gen_tpl = open(os.path.join(HERE, 'gen2.tpl.js'), encoding='utf-8').read()
OLD_P = """        { r: 4, T: 8, v: 3.14 },
        { r: 5, T: 10, v: 3.14 },
        { r: 5, T: 5, v: 6.28 },
        { r: 6, T: 6, v: 6.28 },
        { r: 6, T: 4, v: 9.42 },
        { r: 9, T: 6, v: 9.42 },
        { r: 10, T: 5, v: 12.56 },
        { r: 12, T: 6, v: 12.56 },
        { r: 10, T: 4, v: 15.7 },
        { r: 15, T: 6, v: 15.7 },"""
NEW_P = """        { r: 3, T: 6, v: 3.14 },
        { r: 4, T: 8, v: 3.14 },
        { r: 5, T: 10, v: 3.14 },
        { r: 6, T: 12, v: 3.14 },
        { r: 8, T: 16, v: 3.14 },
        { r: 3, T: 4, v: 4.71 },
        { r: 6, T: 8, v: 4.71 },
        { r: 4, T: 16, v: 1.57 },
        { r: 5, T: 8, v: 3.925 },
        { r: 8, T: 10, v: 5.024 },"""
assert block.count(OLD_P) == 1, 'carousel presets changed'
block = block.replace(OLD_P, NEW_P)  # ม้าหมุนขนาดจริง รัศมี 3–8 m หมุนรอบละ 4–16 s
gen_js = gen_tpl.replace('/*BLOCK*/', block.replace('return arr[Math.floor(Math.random() * arr.length)];', 'return __pick(arr);'))

# 3) เซฟแยกตามนักเรียน
rep("const STORAGE_KEY = 'physics_runner_save_v1';", "const STORAGE_KEY = 'physics_runner_v2_' + GC.saveId();")

# 4) บันทึกผล
rep("const isCorrect = relErr <= 0.03;",
    "const isCorrect = relErr <= 0.03;\n      GC.answer(gameState.levelId, gameState.cpIndex, val, cp.answer, isCorrect, isCorrect ? gameState.hearts : gameState.hearts - 1, !!(gameState.hintUnlocked && gameState.hintUnlocked[gameState.cpIndex]));")
rep("        if (gameState.hearts <= 0) {\n          gameState.cpPhase = 'result_wait';",
    "        if (gameState.hearts <= 0) {\n          GC.over(gameState.levelId);\n          gameState.cpPhase = 'result_wait';")
rep("      const earnedStars = Math.max(1, gameState.hearts);",
    "      const earnedStars = Math.max(1, gameState.hearts);\n      GC.finish(lvId, earnedStars, saveData.totalCoins, gameState.hearts);")

# 4b) เปิดทางให้ตัวเชื่อมเรียกใช้ (โค้ดเกมอยู่ใน IIFE)
rep("    boot();\n  })();", "    window.__RUNNER = { get saveData() { return saveData; }, get gameState() { return gameState; }, persistSave: persistSave, renderMapCards: renderMapCards, updateHud: updateHud, startLevel: startLevel };\n    boot();\n  })();")


# 4c) ม้าหมุนขนาดจริง + ซูมกล้องออกเมื่อถึงด่านม้าหมุน
#   - 1 m = ความสูงไรเดอร์ / 1.6, รัศมีม้าหมุนตามโจทย์จริง, ม้ายาว ~1.9 m ไรเดอร์ขี่พอดี
#   - หมุนด้วยคาบ T ตามโจทย์, กล้องซูมออกให้เห็นทั้งวง แล้วซูมกลับเมื่อผ่านจุด
rep("""    function getBaseGroundY() {""", """    let ZOOM = 1, REAL_W = 1280, REAL_H = 720;
    function pxPerM() { return Math.max(82, Math.min(126, REAL_H * 0.2)) / 1.6; }
    function zoomTarget() {
      if (gameState.screen !== 'playing' || gameState.levelId !== 2 || gameState.cpIndex !== 0) return 1;
      const cp = gameState.checkpoints[0];
      if (!cp || !cp.rpx || gameState.rider.x < cp.worldEdgeX - 1500) return 1;
      const need = (cp.rideCenterX + cp.rpx * 1.18 + 60) - (cp.worldEdgeX - 260);
      const zw = REAL_W * (gameState.cpPhase === 'running' ? 0.95 : 0.6) / need;
      const zh = REAL_H * 0.58 / (6.6 * pxPerM());
      return Math.max(0.3, Math.min(1, zw, zh));
    }
    function applyZoom(dt) {
      const t = zoomTarget();
      ZOOM += (t - ZOOM) * Math.min(1, dt * 2.6);
      if (Math.abs(t - ZOOM) < 0.002) ZOOM = t;
      viewW = REAL_W / ZOOM; viewH = REAL_H / ZOOM;
    }
    function getBaseGroundY() {""")
rep("""      viewW = window.innerWidth;
      viewH = window.innerHeight;
      canvas.width = Math.round(viewW * dpr);
      canvas.height = Math.round(viewH * dpr);""", """      REAL_W = window.innerWidth;
      REAL_H = window.innerHeight;
      viewW = REAL_W / ZOOM;
      viewH = REAL_H / ZOOM;
      canvas.width = Math.round(REAL_W * dpr);
      canvas.height = Math.round(REAL_H * dpr);""")
rep("      updateGame(dt);\n      render();", "      applyZoom(dt);\n      updateGame(dt);\n      render();")
rep("      ctx.scale(dpr, dpr);", "      ctx.scale(dpr * ZOOM, dpr * ZOOM);")
rep("const targetH = Math.max(82, Math.min(126, viewH * 0.2));", "const targetH = Math.max(82, Math.min(126, REAL_H * 0.2));")
rep("    function drawLabelPill(lx, ly, txt, align = 'center', borderCol = '#fbbf24') {",
    "    function drawLabelPill(lx, ly, txt, align = 'center', borderCol = '#fbbf24') { ctx.save(); ctx.translate(lx, ly); ctx.scale(1 / ZOOM, 1 / ZOOM); drawLabelPill0(0, 0, txt, align, borderCol); ctx.restore(); }\n    function drawLabelPill0(lx, ly, txt, align = 'center', borderCol = '#fbbf24') {")
# โลกด่าน 2: เลื่อนม้าหมุนและช่วงหลังออกไปตามขนาดจริง
rep("      const cp2 = cps[1];\n      // Continuous canal boardwalk",
    """      const cp2 = cps[1];
      const cp1c = cps[0];
      cp1c.rpx = cp1c.r * pxPerM();
      const newC = cp1c.worldEdgeX + cp1c.rpx * 1.12 + 120;
      const L2SHIFT = Math.max(0, Math.round(newC + cp1c.rpx * 1.12 - (cp1c.rideCenterX + 100)));
      cp1c.rideCenterX = Math.round(newC);
      cp2.worldEdgeX += L2SHIFT; cp2.rideCenterX += L2SHIFT;
      // Continuous canal boardwalk""")
rep("      addCrateAndArc(3180, 0);\n      addSpringRampAndHighArc(3560, 0);", "      addCrateAndArc(3180 + L2SHIFT, 0);\n      addSpringRampAndHighArc(3560 + L2SHIFT, 0);")
# กล้อง: ช่วงตอบโจทย์ม้าหมุน ให้เห็นไรเดอร์และม้าหมุนทั้งวง
rep("      gameState.cameraX += (targetCamX - gameState.cameraX) * Math.min(1, dt * 8);",
    """      if (gameState.levelId === 2 && gameState.cpIndex === 0 && gameState.cpPhase !== 'running' && gameState.checkpoints[0] && gameState.checkpoints[0].rpx) {
        targetCamX = gameState.checkpoints[0].worldEdgeX - 260;
        targetCamY = 0;
      }
      gameState.cameraX += (targetCamX - gameState.cameraX) * Math.min(1, dt * 8);""")
# จำลอง: รัศมีจริง คาบจริง
rep("        s.rideRadius = 86;", "        s.rideRadius = (cp.rpx || 86) * 0.86;")
rep("""          if (s.elapsed < 0.35) {
            const p = s.elapsed / 0.35;
            r.x = s.startX + (s.rideCenterX - s.startX) * p;
            r.y = -58 * Math.sin(p * Math.PI) - 56 * p;""", """          if (s.elapsed < 0.55) {
            const p = s.elapsed / 0.55;
            r.x = s.startX + (s.rideCenterX - s.startX) * p;
            r.y = -(90 + s.rideRadius * 0.12) * Math.sin(p * Math.PI) - 56 * p;""")
rep("""            const omega = s.passed
              ? 3.2
              : (s.studentVal > cp.answer ? Math.min(7.5, 3.2 * ratio) : Math.max(1.0, 3.2 * ratio));""", """            const W0 = Math.max(1.0, 2 * Math.PI / (cp.T || 6));
            const omega = s.passed
              ? W0
              : (s.studentVal > cp.answer ? Math.min(W0 * 2.4, W0 * ratio) : Math.max(0.4, W0 * ratio));""")
rep("                r.x = s.rideCenterX + 40 + ft * 210;", "                r.x = s.rideCenterX + s.rideRadius + 20 + ft * 260;")
rep("              r.x = s.rideCenterX - Math.min(140, ft * 80);", "              r.x = s.rideCenterX - s.rideRadius - 30 - Math.min(140, ft * 80);")
rep("            if (s.passed) r.x = s.rideCenterX + 145;", "            if (s.passed) r.x = s.rideCenterX + s.rideRadius / 0.86 * 1.12 + 70;")
rep("              r.x = Math.max(r.x, cp.rideCenterX + 145);", "              r.x = Math.max(r.x, cp.rideCenterX + (cp.rpx || 86) * 1.12 + 70);")
# ป้าย r, T บนม้าหมุน
rep("""        const cy = baseGroundY - camY - 62;
        const rPx = 86;""", """        const FS = sprites.carouselFrame ? 6.2 * pxPerM() / sprites.carouselFrame.height : 1;
        const FH = sprites.carouselFrame ? sprites.carouselFrame.height * FS : 120;
        const cy = baseGroundY - camY + 6 - FH * 0.135;
        const rPx = (cp.rpx || 86) * 0.86;""")
rep("        drawLabelPill(cx, cy - 118, `T = ${cp.T} s`, 'center', '#38bdf8');", "        drawLabelPill(cx, cy - FH * 0.9, `T = ${cp.T} s`, 'center', '#38bdf8');")
# วาดม้าหมุนใหม่ทั้งฟังก์ชัน
i0 = html.index("    function drawCarouselRide(cp, camX, camY, baseGroundY) {")
i1 = html.index("    function drawSpinningRide(cp, camX, camY, baseGroundY) {")
html = html[:i0] + open(os.path.join(HERE, 'carousel.js'), encoding='utf-8').read().rstrip() + "\n\n" + html[i1:]

# 5) ตอบผิดไม่บอกว่าห่างเท่าไร (บอกแค่ทิศทาง)
html, n = re.subn(r' \$\{diffAbs\}[^!`]*!', '!', html)
print('feedback amounts removed:', n)
assert '${diffAbs}' not in html, 'diffAbs still shown somewhere'

os.makedirs(OUT, exist_ok=True)
open(os.path.join(OUT, 'index.html'), 'w', encoding='utf-8').write(html)
open(os.path.join(OUT, 'gen2.js'), 'w', encoding='utf-8').write(gen_js)
for f in ('gc-bridge.js', 'gc-bridge.css'):
    shutil.copy(os.path.join(HERE, f), os.path.join(OUT, f))

# 6) ภาพ: บีบอัด PNG
before = after = 0
for dp, _, fs in os.walk(os.path.join(SRC, 'assets')):
    for f in fs:
        sp = os.path.join(dp, f); rel = os.path.relpath(sp, SRC); dst = os.path.join(OUT, rel)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        before += os.path.getsize(sp)
        if f.lower().endswith('.png'):
            im = Image.open(sp).convert('RGBA')
            im.quantize(256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(dst, optimize=True)
            if os.path.getsize(dst) > os.path.getsize(sp):
                shutil.copy(sp, dst)
        else:
            shutil.copy(sp, dst)
        after += os.path.getsize(dst)
shutil.copy(os.path.join(SRC, 'LICENSES.txt'), os.path.join(OUT, 'LICENSES.txt'))
print(f'assets {before/1e6:.1f} MB -> {after/1e6:.1f} MB')
