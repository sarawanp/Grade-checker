/* ทดสอบผลสอบกลางภาครายข้อกับ Google จำลอง (โจทย์และเฉลยในไฟล์นี้เป็นข้อมูลสมมติ) */
const { handleApi } = require('../netlify/functions/lib/runtime');
const { FakeGoogle } = require('./fake-google');
let passed = 0, failed = 0;
const ok = (c, m) => { if (c) passed++; else { failed++; console.log('FAIL:', m); } };
(async () => {
  const g = new FakeGoogle();
  g.addSheet('scores', [['classRoom', 'studentNo', 'studentId', 'fullName', 'midterm_score', 'updatedAt'],
    ['ม.4.1', 1, '111', 'นาย ก', 1.5, ''], ['ม.4.1', 2, '222', 'นาย ข', '', ''], ['ม.4.2', 1, '333', 'นาย ค', 0, '']]);
  const E10 = Array.from({ length: 10 }, (_, i) => 'e' + (i + 1));
  const review = [['classRoom', 'studentNo', 'studentId', 'answers'].concat(E10, ['check', 'note', 'pack', 'off', 'len']),
    ['ม.4.1', 9, '111', '12'].concat([0.5, 0, 0, 0, 0, 0, 0, 0, 0, 0], ['', 'โน้ต', 'FILE_AAAAAAAAAA', 1, 2]),
    ['ม.4.2', 1, '333', '-4'].concat(Array(10).fill(0), ['', '', '', '', ''])];
  const items = [['no', 'group', 'topic', 'question', 'c1', 'c2', 'c3', 'c4', 'key', 'guide', 'miss1', 'miss2', 'miss3', 'miss4', 'smiss1', 'smiss2', 'smiss3', 'smiss4'],
    [1, 'A', 't1', 'SECRETQ', 'a', 'b', 'c', 'd', 1, 'g', '', 'x', 'y', 'z'], [2, 'A', 't2', 'q2', 'a', 'b', 'c', 'd', 2, 'g', 'x', '', 'y', 'z'],
    ['e1', 'B', 'te', 'want', '', '', '', '', '', 'miss', '', '', '', '']];
  let seeds = 0;
  const essay = { q: ['โจทย์อัตนัย'], f: { 1: 'PACK_ESSAY_1' }, s: { 111: ['1', 0, [['1', 2], ['x0', 1]], { e1: 'หมายเหตุของฉัน' }], 333: ['2', 2, [], { e1: 'หมายเหตุคนอื่น' }] } };
  const isIndex = (id) => /^1yZ24/.test(id);
  g.driveMedia = async (id) => { if (isIndex(id)) return Buffer.from(JSON.stringify(essay)); seeds++; return Buffer.from(JSON.stringify({ review, items })); };
  g.driveRange = async (id, off, len) => Buffer.from([1, 2, 3, 4]).subarray(off, off + len);
  const env = { TEACHER_PASSWORD: 'teacherpass1' };
  const api = async (fn, ...args) => { const r = await handleApi({ fn, args }, { google: g, env }); if (r.status !== 200) throw new Error(fn + ' ' + r.status); return r.json; };
  ok(!(await api('teacherGetExam', 'bad', '')).success && seeds === 0 && !g.get('midtermItems'), 'needs teacher, no seed for strangers');
  ok(!(await api('teacherGetExamSheet', 'bad', 'ม.4.1', 1)).success, 'sheet needs teacher');
  const tok = (await api('teacherLogin', 'teacherpass1')).token;
  let r = await api('teacherGetExam', tok, 'ม.4.1');
  ok(r.success && g.get('midtermReview') && g.get('midtermItems'), 'seeded ' + r.message);
  ok(r.students.length === 1 && r.students[0].no === 1 && r.students[0].name === 'นาย ก' && r.students[0].web === 1.5 && r.students[0].hasScan, 'joined by id');
  ok(r.absent.length === 1 && r.absent[0].no === 2, 'absent');
  ok(r.mc.length === 2 && r.mc[0].key === 1 && r.essay.length === 1 && r.essay[0].miss === 'miss', 'items');
  ok(r.stats['ม.4.1'].mc[1][1] === 1 && r.stats['ม.4.2'].mc[0].join() === '0,0,0,0' && r.stats['ม.4.1'].es[0][0] === 1, 'stats');
  r = await api('teacherGetExam', tok, 'ม.4.2');
  ok(r.students[0].answers === '-4' && !r.students[0].hasScan && seeds === 1, 'second read from sheet');
  r = await api('teacherGetExamSheet', tok, 'ม.4.1', 1);
  ok(r.success && r.image === 'data:image/jpeg;base64,' + Buffer.from([2, 3]).toString('base64') && !r.scan, 'image');
  ok(!(await api('teacherGetExamSheet', tok, 'ม.4.2', 1)).success, 'no image message');
  /* ติ๊กผลแก้สอบ: ข้อมูลจำลองมี 2 ข้อกา + อัตนัย 10 ส่วน ระบบคิดจากเต็ม 20 หักข้อที่หาย (เฉลย 1,2: ตอบถูกทั้งคู่; อัตนัยหาย 9 ส่วน = 15.5) */
  ok(!(await api('teacherSaveExamFix', 'bad', 'ม.4.1', 1, { e2: 'ok' })).success, 'fix needs teacher');
  const rv = g.get('midtermReview'), sc = g.get('scores');
  rv.values[1][3] = '34';                                     /* ผิดทั้ง 2 ข้อกา → 14.5 */
  rv.values[1][4] = 0;                                        /* → 14 */
  r = await api('teacherSaveExamFix', tok, 'ม.4.1', 1, { 1: 'ok', e2: 'lock' });
  ok(r.success && r.score === 14 && r.conflict && r.web === 1.5 && sc.values[1][4] === 1.5, 'above pass keeps base; manual web score not overwritten ' + JSON.stringify(r));
  r = await api('teacherSaveExamFix', tok, 'ม.4.1', 1, {}, true);
  ok(r.success && r.web === 14 && sc.values[1][4] === 14, 'force writes');
  r = await api('teacherGetExam', tok, 'ม.4.1');
  ok(r.students[0].fix['1'] === 'ok' && r.students[0].fix.e2 === 'lock' && r.pass === 12, 'fix persisted');
  /* คะแนนเดิมต่ำกว่าเกณฑ์: เพิ่มข้อกาให้ครบ 30 ข้อ */
  const it = g.get('midtermItems'); for (let n = 3; n <= 30; n++) it.values.push([n, 'A', 't', 'q', 'a', 'b', 'c', 'd', 1, 'g']);
  rv.values[1][3] = '1'.repeat(20) + '2'.repeat(10); rv.values[1][rv.values[0].indexOf('fix')] = '';   /* ข้อ 2 เฉลย 2 → ถูก 19 = 9.5 อัตนัย 0 */
  sc.values[1][4] = 9.5;
  r = await api('teacherSaveExamFix', tok, 'ม.4.1', 1, { 2: 'ok', 21: 'ok', 22: 'lock', e1: 'ok' });
  ok(r.success && r.score === 11 && r.web === 11 && sc.values[1][4] === 11, 'adds per item ' + JSON.stringify(r));
  r = await api('teacherSaveExamFix', tok, 'ม.4.1', 1, { 23: 'ok', 24: 'ok', 25: 'ok', 26: 'ok' });
  ok(r.score === 12 && sc.values[1][4] === 12, 'capped at pass');
  r = await api('teacherSaveExamFix', tok, 'ม.4.1', 1, { 23: '', 24: '', 25: '', 26: '', e1: '' });
  ok(r.score === 10.5 && sc.values[1][4] === 10.5 && r.fix[22] === 'lock', 'undo');
  ok(!(await api('teacherSaveExamFix', tok, 'ม.4.1', 1, { 1: 'ok' })).success, 'reject already-correct item');
  ok(!(await api('teacherSaveExamFix', tok, 'ม.4.1', 1, { 23: 'zzz' })).success && sc.values[1][4] === 10.5, 'reject bad state');
  r = await api('teacherSaveExamFix', tok, 'ม.4.2', 1, { 1: 'ok' });
  ok(r.success && sc.values[1][4] === 10.5 && sc.values[2][4] === '', 'other students untouched');
  /* นักเรียนต้องไม่เห็นอะไรจากส่วนนี้ */
  await api('registerStudent', { classRoom: 'ม.4.1', studentNo: '1', studentId: '111', nickName: 'บี', password: 'secret12', confirm: 'secret12' });
  const stok = (await api('loginStudent', '111', 'secret12')).token;
  g.calls = []; const bg = g.batchGet.bind(g); let asked = []; g.batchGet = async (t) => { asked = asked.concat(t); return bg(t); };
  r = await api('getMyScores', stok);
  ok(r.success && !/SECRETQ|midtermItems/.test(JSON.stringify(r)) && (r.items || []).some((x) => x.key === 'midterm' && x.hasPaper), 'student scores clean, midterm button on');
  ok(!(await api('getMyPaper', stok, 'midterm')).success, 'student paper blocked');
  ok(!(await api('teacherGetExam', stok, 'ม.4.1')).success && !(await api('teacherGetExamSheet', stok, 'ม.4.1', 1)).success, 'student token rejected');
  r = await api('teacherGetExam', tok, 'ม.4.1');
  ok(r.students[0].nick === 'บี' && r.absent[0].nick === '', 'nickname from registration');
  /* นักเรียนดูผลสอบของตัวเอง */
  g.get('midtermItems').values[2][3] = 'โจทย์ข้อ 2'; g.get('midtermItems').values[2][9] = 'แนวข้อ 2'; g.get('midtermItems').values[2][14] = 'SMISS1';
  r = await api('getMyExam', stok);
  ok(r.success && r.mc.got === 19 && r.mc.items.length === 11 && r.mc.items[0].n === 2 && r.mc.items[0].me === 1 && r.mc.items[0].m === 'SMISS1' && r.mc.items[0].fix === 'ok', 'own exam ' + JSON.stringify(r).slice(0, 300));
  const js = JSON.stringify(Object.assign({}, r, { image: '' }));
  ok(!/"key"|"sid"|"scan"|SECRETQ|หมายเหตุคนอื่น|"answers"|"note"/.test(js), 'no key, id or correct items leaked');
  ok(r.es.items[0].q === 'โจทย์อัตนัย' && r.es.items[0].p[0].m === 'หมายเหตุของฉัน' && r.es.items[0].im.join() === '1' && r.extra.join() === 'x0' && /^data:image/.test(r.image), 'essay notes merged');
  r = await api('getMyExamEssay', stok);
  ok(r.success && !r.sid && Object.keys(r.images).join() === '1,x0' && r.images['1'].endsWith(Buffer.from([1, 2]).toString('base64')), 'essay images');
  ok((await api('getMyExam', 'bad')).expired && (await api('getMyExamEssay', 'bad')).expired, 'needs session');
  r = await handleApi({ fn: 'getMyExam', args: [stok, '333'] }, { google: g, env }); ok(!/หมายเหตุคนอื่น/.test(JSON.stringify(r)), 'cannot ask for another student');
  asked = []; await api('getMyScores', stok); ok(!asked.includes('midtermItems') && !asked.includes('midtermReview'), 'key never loaded for students');
  ok(g.get('midtermItems').values.length === 32 && g.get('midtermReview').values.length === 3, 'tabs intact');
  console.log('exam tests: ' + passed + ' passed, ' + failed + ' failed'); process.exit(failed ? 1 : 0);
})();
