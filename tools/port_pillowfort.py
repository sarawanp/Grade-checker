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


# 4c) ม้าหมุนให้สมดุล: ม้า 6 ตัวรอบวง มีเสาทองจากหลังคาถึงพื้น ม้าอยู่กลางเสาและขึ้นลงเบาๆ
OLD_CAR = """      const horseAngles = [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5];
      const horseList = horseAngles.map((offset, idx) => {
        const a = angle + offset;
        const depth = Math.cos(a); // -1 back, +1 front
        const xPos = cx + Math.sin(a) * rx;
        const bob = Math.sin(a * 2 + idx) * 5;
        const yPos = gy - 26 - depth * ry + bob;
        return { idx, a, depth, xPos, yPos };
      });"""
NEW_CAR = """      const N_HORSE = 6;
      const roofY = gy - fh + 6 + fh * 0.44;   // ใต้ชายคา
      const deckY = gy - fh + 6 + fh * 0.86;   // พื้นม้าหมุน (กึ่งกลางวงรี)
      const horseList = Array.from({ length: N_HORSE }, (_, idx) => {
        const a = angle + idx * (Math.PI * 2 / N_HORSE);
        const depth = Math.cos(a); // -1 back, +1 front
        const xPos = cx + Math.sin(a) * rx;
        const baseY = deckY - depth * ry;
        const topY = roofY - depth * ry * 0.6;
        const bob = Math.sin(gameState.time * 2.2 + idx * 1.7) * 6;
        const yPos = baseY - (baseY - topY) * 0.18 + bob;
        return { idx, a, depth, xPos, yPos, baseY, topY };
      });
      function renderPole(h) {
        const k = 0.75 + 0.25 * ((h.depth + 1) * 0.5);
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#7a4a12'; ctx.lineWidth = 6 * k;
        ctx.beginPath(); ctx.moveTo(h.xPos, h.topY); ctx.lineTo(h.xPos, h.baseY); ctx.stroke();
        ctx.strokeStyle = '#f5c542'; ctx.lineWidth = 3.4 * k;
        ctx.beginPath(); ctx.moveTo(h.xPos, h.topY); ctx.lineTo(h.xPos, h.baseY); ctx.stroke();
        ctx.restore();
      }"""
rep(OLD_CAR, NEW_CAR)
rep("      const rx = 84;\n      const ry = 10;", "      const rx = fw * 0.40;\n      const ry = fh * 0.05;")
rep("        const hw = 64 * (0.86 + 0.14 * ((h.depth + 1) * 0.5));", "        renderPole(h);\n        const hw = 70 * (0.8 + 0.2 * ((h.depth + 1) * 0.5));")
rep("        ctx.drawImage(sprites.carouselHorse, -hw / 2, -hh, hw, hh);\n        ctx.restore();\n\n        // Draw mounted rider",
    "        ctx.globalAlpha = h.depth < 0 ? 0.92 : 1;\n        ctx.drawImage(sprites.carouselHorse, -hw * 0.52, -hh * 0.62, hw, hh);\n        ctx.restore();\n\n        // Draw mounted rider")
rep("drawRider(h.xPos, h.yPos - hh * 0.34);", "drawRider(h.xPos, h.yPos - hh * 0.12);")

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
