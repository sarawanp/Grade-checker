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
  const items = [['no', 'group', 'topic', 'question', 'c1', 'c2', 'c3', 'c4', 'key', 'guide', 'miss1', 'miss2', 'miss3', 'miss4'],
    [1, 'A', 't1', 'SECRETQ', 'a', 'b', 'c', 'd', 1, 'g', '', 'x', 'y', 'z'], [2, 'A', 't2', 'q2', 'a', 'b', 'c', 'd', 2, 'g', 'x', '', 'y', 'z'],
    ['e1', 'B', 'te', 'want', '', '', '', '', '', 'miss', '', '', '', '']];
  let seeds = 0;
  g.driveMedia = async () => { seeds++; return Buffer.from(JSON.stringify({ review, items })); };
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
  /* นักเรียนต้องไม่เห็นอะไรจากส่วนนี้ */
  await api('registerStudent', { classRoom: 'ม.4.1', studentNo: '1', studentId: '111', nickName: 'บี', password: 'secret12', confirm: 'secret12' });
  const stok = (await api('loginStudent', '111', 'secret12')).token;
  g.calls = []; const bg = g.batchGet.bind(g); let asked = []; g.batchGet = async (t) => { asked = asked.concat(t); return bg(t); };
  r = await api('getMyScores', stok);
  ok(r.success && !/SECRETQ|midtermItems/.test(JSON.stringify(r)) && !(r.items || []).some((x) => x.key === 'midterm' && x.hasPaper), 'student scores clean');
  ok(!(await api('getMyPaper', stok, 'midterm')).success, 'student paper blocked');
  ok(!(await api('teacherGetExam', stok, 'ม.4.1')).success && !(await api('teacherGetExamSheet', stok, 'ม.4.1', 1)).success, 'student token rejected');
  asked = []; await api('getMyScores', stok); ok(!asked.includes('midtermItems') && !asked.includes('midtermReview'), 'key never loaded for students');
  ok(g.get('midtermItems').values.length === 4 && g.get('midtermReview').values.length === 3, 'tabs intact');
  console.log('exam tests: ' + passed + ' passed, ' + failed + ' failed'); process.exit(failed ? 1 : 0);
})();
