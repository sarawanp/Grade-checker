// ===== shared: seeded parameters for every level (used by game and teacher key)
function hash(s){let h=2166136261;for(const c of s){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}return h>>>0}
function rng(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const pick=(r,a)=>a[Math.floor(r()*a.length)];
const fx=(v,d=2)=>{let s=(+v).toFixed(d);if(s.includes('.'))s=s.replace(/0+$/,'').replace(/\.$/,'');return s;};
const PI=3.14;
const LEVELS=[
 {n:1,name:'ไรเดอร์สายบิน',topic:'การเคลื่อนที่แบบโพรเจกไทล์',icon:'📦',col:['#ff9a5c','#ff5a7a']},
 {n:2,name:'สวนสนุกริมคลอง',topic:'การเคลื่อนที่แบบวงกลม',icon:'🎠',col:['#c77dff','#ff6fb5']},
 {n:3,name:'ป่าชิงช้าโหน',topic:'ฮาร์มอนิกอย่างง่าย: ลูกตุ้มอย่างง่าย',icon:'🌴',col:['#43d17a','#1fa3a3']},
 {n:4,name:'โรงงานสปริงเด้ง',topic:'ฮาร์มอนิกอย่างง่าย: มวลติดสปริง',icon:'🌀',col:['#4fb3ff','#5b6cff']}];
function gcd(a,b){while(b){[a,b]=[b,a%b];}return a;}
function genParams(n,name,room,no,att){
 const r=rng(hash(`${name}|${room}|${no}|L${n}|${att}`));
 // เลือกชุดตัวเลขแบบไม่ซ้ำกันภายในห้อง: เลขที่ต่างกัน → ได้ชุดตัวเลขต่างกันเสมอ (ถ้าจำนวนชุด ≥ จำนวนคนในห้อง)
 const num=parseInt(no,10);const idx=Number.isFinite(num)&&num>0?num-1:hash(String(name))%997;
 const U=(list,tag)=>{const N=list.length;const q=rng(hash(`${room}|L${n}|${tag}|${att}`));const o=list.slice();for(let i=N-1;i>0;i--){const j=Math.floor(q()*(i+1));[o[i],o[j]]=[o[j],o[i]];}return o[idx%N];};
 const span=(lo,hi,st)=>{const o=[];for(let v=lo;v<=hi+1e-9;v+=st)o.push(+v.toFixed(3));return o;};
 const cross=(...ls)=>ls.reduce((acc,l)=>acc.flatMap(x=>l.map(y=>x.concat([y]))),[[]]);
 if(n===1){
  const [H2,vC]=U(cross([0.8,1.25,1.8],span(2,4.9,0.1)),'c2'),[drop,v]=U(cross([1.25,1.8,2.45],span(2,4.9,0.1)),'c1');
  const H1=+(H2+drop).toFixed(2),tA=Math.sqrt(drop/5),D=+(v*tA).toFixed(2),ph=Math.max(0.1,+(0.06*D).toFixed(2));
  const tC=Math.sqrt(H2/5),R=+(vC*tC).toFixed(2),mh=Math.max(0.1,+(0.06*R).toFixed(2));
  return [
   {kind:'proj',H1,H2,D,ph,ans:v,unit:'m/s',lo:(D-ph)/tA,hi:(D+ph)/tA,title:'ข้ามดาดฟ้า',
    q:`ดาดฟ้าตึกนี้สูง <b>${fx(H1)} m</b> ลานจอดสีเขียวบนตึกถัดไปสูง <b>${fx(H2)} m</b> ลานจอดกว้าง <b>${fx(2*ph*100,0)} cm</b> กึ่งกลางอยู่ห่างจากขอบตึกในแนวระดับ <b>x = ${fx(D)} m</b>`,
    ask:'ไรเดอร์ต้องวิ่งออกจากขอบตึกในแนวระดับด้วยความเร็ว v<sub>x</sub> เท่าใด',
    hint:`แนวดิ่ง: y = ${fx(H1)} − ${fx(H2)} = ${fx(drop)} m และ v<sub>y1</sub> = 0 ใช้ y = v<sub>y1</sub>t + ½gt² หาเวลา t แล้วแนวระดับ x = v<sub>x</sub>t`,
    sol:[`แนวดิ่ง: y = ${fx(H1)} − ${fx(H2)} = ${fx(drop)} m , v<sub>y1</sub> = 0 , g = 10 m/s²`,`y = v<sub>y1</sub>t + ½gt² → ${fx(drop)} = 0 + ½(10)t² → t = ${fx(tA,1)} s`,`แนวระดับ: x = v<sub>x</sub>t → v<sub>x</sub> = x ÷ t = ${fx(D)} ÷ ${fx(tA,1)} = ${fx(v)} m/s`]},
   {kind:'mat',H:H2,v:vC,mh,ans:R,unit:'m',lo:R-mh,hi:R+mh,title:'วางเบาะลม',
    q:`ไรเดอร์จะกระโดดออกจากดาดฟ้าสูง <b>y = ${fx(H2)} m</b> ในแนวระดับด้วยความเร็ว <b>v<sub>x</sub> = ${fx(vC)} m/s</b> ลงลานจอดรถด้านล่าง`,
    ask:'ต้องวางกึ่งกลางเบาะลมห่างจากตัวตึกในแนวระดับ (x) กี่เมตร',
    hint:`แนวดิ่ง: v<sub>y1</sub> = 0 ใช้ y = v<sub>y1</sub>t + ½gt² หาเวลาที่ตกลงมา ${fx(H2)} m ก่อน แล้วแนวระดับ x = v<sub>x</sub>t`,
    sol:[`แนวดิ่ง: y = ${fx(H2)} m , v<sub>y1</sub> = 0 , g = 10 m/s²`,`y = v<sub>y1</sub>t + ½gt² → ${fx(H2)} = 0 + ½(10)t² → t = ${fx(tC,1)} s`,`แนวระดับ: x = v<sub>x</sub>t = ${fx(vC)} × ${fx(tC,1)} = ${fx(R)} m`]}];
 }
 if(n===2){
  const [m,rr,v]=U(cross([0.2,0.25,0.4,0.5,0.8,1],[0.4,0.5,0.6,0.8,1],[3,4,5,6,7]),'c1'),F=+(m*v*v/rr).toFixed(2);
  const [R,T]=U(cross([1.2,1.4,1.5,1.6,1.8,2,2.2,2.4],[3,3.5,4,4.5,5,6]),'c2'),vc=+(2*PI*R/T).toFixed(2);
  return [
   {kind:'hook',m,r:rr,F,ans:v,unit:'m/s',lo:0.95*v,hi:1.03*v,title:'เหวี่ยงตะขอข้ามคลอง',
    q:`ไรเดอร์เหวี่ยงตะขอมวล <b>${fx(m)} kg</b> ด้วยเชือกยาว <b>${fx(rr)} m</b> เป็นวงกลมในแนวระดับเหนือศีรษะ เชือกรับแรงดึงได้มากที่สุด <b>${fx(F)} N</b> ยิ่งเหวี่ยงเร็ว ตะขอยิ่งพุ่งไปไกล`,
    ask:'อัตราเร็วสูงสุดของตะขอที่เชือกยังไม่ขาดเท่ากับกี่ m/s',
    hint:'แรงดึงเชือกทำหน้าที่เป็นแรงสู่ศูนย์กลาง F = mv² ÷ r แก้สมการหา v',
    sol:[`F = mv² ÷ r`,`v² = Fr ÷ m = ${fx(F)} × ${fx(rr)} ÷ ${fx(m)} = ${fx(v*v)}`,`v = ${fx(v)} m/s`]},
   {kind:'carousel',R,T,ans:vc,unit:'m/s',lo:0.94*vc,hi:1.06*vc,title:'กระโดดขึ้นม้าหมุน',
    q:`ม้าหมุนรัศมี <b>${fx(R)} m</b> หมุนครบ 1 รอบใช้เวลา <b>${fx(T)} s</b> ไรเดอร์ต้องวิ่งให้เร็วเท่ากับขอบม้าหมุนพอดีจึงจะกระโดดขึ้นได้โดยไม่ล้ม (ใช้ π = 3.14)`,
    ask:'ไรเดอร์ต้องวิ่งด้วยอัตราเร็วกี่ m/s',
    hint:'ใน 1 คาบ ขอบม้าหมุนเคลื่อนที่ได้ระยะเท่ากับเส้นรอบวง v = 2πr ÷ T',
    sol:[`v = 2πr ÷ T`,`= 2 × 3.14 × ${fx(R)} ÷ ${fx(T)}`,`= ${fx(vc)} m/s`]}];
 }
 if(n===3){
  const L1=U(span(1,3.6,0.05),'c1'),t1=+(PI*Math.sqrt(L1/10)).toFixed(2);
  const tg=U(span(1.1,1.9,0.01),'c2'),L2=+(10*(tg/PI)**2).toFixed(2);
  return [
   {kind:'swing',L:L1,ans:t1,unit:'s',lo:0.94*t1,hi:1.06*t1,title:'โหนเชือกข้ามแม่น้ำ',
    q:`ไรเดอร์จับเชือกยาว <b>${fx(L1)} m</b> แล้วปล่อยตัวจากฝั่งซ้าย ชิงช้าจะแกว่งไปหยุดนิ่งชั่วขณะที่ฝั่งขวาพอดี ต้องปล่อยมือตอนนั้นเท่านั้น (ถือว่ามุมเล็ก g = 10 m/s², π = 3.14)`,
    ask:'นับจากเริ่มแกว่ง ต้องปล่อยมือที่เวลากี่วินาที',
    hint:'แกว่งจากปลายข้างหนึ่งไปอีกข้างหนึ่งใช้เวลาครึ่งคาบ T = 2π√(L/g)',
    sol:[`T/2 = π√(L/g) = 3.14 × √(${fx(L1)}/10)`,`= 3.14 × ${fx(Math.sqrt(L1/10),3)} = ${fx(t1)} s`]},
   {kind:'boat',t:tg,ans:L2,unit:'m',lo:10*(0.94*tg/PI)**2,hi:10*(1.06*tg/PI)**2,title:'โหนลงเรือ',
    q:`เรือส่งของจะแล่นมาถึงใต้ปลายทางการแกว่งพอดีที่เวลา <b>${fx(tg)} s</b> หลังเริ่มแกว่ง ไรเดอร์ปรับความยาวเชือกของเครนได้ และจะปล่อยมือตอนแกว่งไปถึงปลายทางพอดี (g = 10 m/s², π = 3.14)`,
    ask:'ต้องปรับเชือกให้ยาวกี่เมตร',
    hint:'เวลาที่ใช้แกว่งไปถึงปลายทางคือ T/2 = π√(L/g) แก้สมการหา L',
    sol:[`T/2 = π√(L/g) = ${fx(tg)} s`,`√(L/10) = ${fx(tg)} ÷ 3.14 = ${fx(tg/PI,3)}`,`L = 10 × (${fx(tg/PI,3)})² = ${fx(L2)} m`]}];
 }
 const [m,k1]=U(cross([40,45,50,55,60],[800,1000,1200,1500,2000,2500,3000,4000,5000]),'c1'),t1=+(PI*Math.sqrt(m/k1)).toFixed(3);
 const [p,k2]=U(cross([5,8,10,12,15,20,25,30],[1000,1500,2000,2500,3000,4000]),'c2'),M=m+p,tg=+(PI*Math.sqrt(M/k2)).toFixed(3),pa=+(k2*(tg/PI)**2-m).toFixed(1);
 const Mr=t=>k2*(t/PI)**2-m;
 return [
  {kind:'spring',m,k:k1,ans:t1,unit:'s',lo:0.94*t1,hi:1.06*t1,title:'สปริงบอร์ดยักษ์',
   q:`ไรเดอร์และกระเป๋ามีมวลรวม <b>${m} kg</b> ยืนบนแท่นสปริงที่มีค่าคงตัวสปริง <b>${k1} N/m</b> แท่นถูกกดลงจนสุดแล้วปล่อย ไรเดอร์ต้องกระโดดตอนแท่นขึ้นไปถึงจุดสูงสุดพอดีจึงจะขึ้นชั้นบนได้ (π = 3.14)`,
   ask:'นับจากปล่อยแท่น ต้องกระโดดที่เวลากี่วินาที',
   hint:'จากจุดต่ำสุดไปจุดสูงสุดใช้เวลาครึ่งคาบ T = 2π√(m/k)',
   sol:[`T/2 = π√(m/k) = 3.14 × √(${m}/${k1})`,`= 3.14 × ${fx(Math.sqrt(m/k1),4)} = ${fx(t1,3)} s`]},
  {kind:'drone',m,k:k2,t:tg,ans:pa,unit:'kg',lo:Mr(0.94*tg),hi:Mr(1.06*tg),title:'ส่งกล่องให้โดรน',
   q:`ไรเดอร์มวลรวม <b>${m} kg</b> ยืนบนแท่นสปริงค่าคงตัว <b>${k2} N/m</b> โดรนจะบินมารับกล่องที่จุดสูงสุดพอดีที่เวลา <b>${fx(tg,3)} s</b> หลังปล่อยแท่นจากจุดต่ำสุด ไรเดอร์ต้องเลือกกล่องพัสดุที่มีมวลเหมาะสมมาถือไว้ (π = 3.14)`,
   ask:'กล่องพัสดุต้องมีมวลกี่กิโลกรัม',
   hint:'T/2 = π√(M/k) เมื่อ M คือมวลรวมของไรเดอร์กับกล่อง หา M ก่อนแล้วลบมวลไรเดอร์',
   sol:[`T/2 = π√(M/k) = ${fx(tg,3)} s`,`M = k × (T/2 ÷ π)² = ${k2} × (${fx(tg,3)} ÷ 3.14)² = ${fx(M+pa-p,1)} kg`,`มวลกล่อง = ${fx(M+pa-p,1)} − ${m} = ${fx(pa,1)} kg`]}];
}
function levelCode(n,room,no,st,att){const c=hash(`${room}|${no}|${n}|${st}|${att}|pq2`).toString(36).toUpperCase().slice(-3);return `L${n}-${st}S-A${att}-${c}`;}
