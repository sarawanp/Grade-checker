// ===== game engine
const cv=document.getElementById('cv'),ctx=cv.getContext('2d');
let W=960,Z=1;const H=540,S=95,GY=500,G=10;
const $=id=>document.getElementById(id);
const IMG={};const imgOk=n=>{const i=IMG[n];return i&&i.complete&&i.naturalWidth>0;};
['run_0','run_1','run_2','run_3','run_4','run_5','jump_1','jump_2','jump_3','land_0','idle','cheer','oops','think'].forEach(n=>{const i=new Image();i.src='/game-assets/r_'+n+'.png';IMG['r_'+n]=i;});
['coin_0','coin_1','coin_2','coin_3','crate','ground','bm_0','bm_1','bm_2','bm_3','bm_4','bm_5','bf_0','bf_1','bf_2','bf_3','bf_4','bf_5'].forEach(n=>{const i=new Image();i.src='/game-assets/'+n+'.png';IMG[n]=i;});
let RVY=0,LANDT=0,WASFLY=false;
const store={get(k,d){try{const v=localStorage.getItem('pq2_'+k);return v?JSON.parse(v):d}catch(e){return d}},set(k,v){try{localStorage.setItem('pq2_'+k,JSON.stringify(v))}catch(e){}}};
let U=store.get('u',{id:'',name:'',room:'',no:'',lv:{}});if(!U.id)U={id:'',name:'',room:'',no:'',lv:{}};const saveU=()=>store.set('u',U);
// ---------- server (GradeChecker /api)
function api(fn,args){return new Promise((ok,bad)=>google.script.run.withSuccessHandler(ok).withFailureHandler(bad)[fn].apply(null,args));}
let LOGQ=store.get('q',[]),flushing=false;
function glog(ev){if(U.demo)return;ev.at=new Date().toLocaleString('en-GB',{timeZone:'Asia/Bangkok'}).replace(',','');LOGQ.push(ev);store.set('q',LOGQ);flushLog();}
function flushLog(){if(flushing||!LOGQ.length||!U.id)return;flushing=true;const batch=LOGQ.slice(0,20);
 api('gameLog',[{classRoom:U.room,studentNo:U.no,studentId:U.id},batch]).then(r=>{flushing=false;if(r&&r.success){LOGQ=LOGQ.slice(batch.length);store.set('q',LOGQ);setSync(true);if(LOGQ.length)flushLog();}else setSync(false);})
  .catch(()=>{flushing=false;setSync(false);setTimeout(flushLog,15000);});}
function setSync(ok){const b=$('sync');if(b){if(U.demo){b.textContent='👩‍🏫 โหมดครู · ไม่บันทึก';b.className='badge demo';return;}b.textContent=ok?'☁ บันทึกแล้ว':'☁ รอส่ง '+LOGQ.length;b.className='badge'+(ok?'':' warn');}}
setInterval(flushLog,30000);addEventListener('online',flushLog);

const LV=n=>U.lv[n]||(U.lv[n]={att:0,best:0,code:''});
// ---------- audio
let AC=null;function beep(f=660,d=.08,type='square',v=.05){try{AC=AC||new (window.AudioContext||window.webkitAudioContext)();const o=AC.createOscillator(),g=AC.createGain();o.type=type;o.frequency.value=f;g.gain.value=v;o.connect(g);g.connect(AC.destination);o.start();g.gain.exponentialRampToValueAtTime(.0001,AC.currentTime+d);o.stop(AC.currentTime+d)}catch(e){}}
const coinSnd=()=>{beep(988,.06,'square',.03);setTimeout(()=>beep(1319,.09,'square',.03),60)};
const jumpSnd=()=>beep(520,.12,'triangle',.06),badSnd=()=>beep(170,.3,'sawtooth',.05);
const winSnd=()=>[523,659,784,1047].forEach((f,i)=>setTimeout(()=>beep(f,.14,'triangle',.07),i*100));
// ---------- themes
const THEME={
 1:{sky:['#4fc3ff','#bfeeff'],hill:['#9fd8ff','#7cc4f5'],far:'city',plat:{roof:[['#ffb38a','#f2754e'],['#8fd0ff','#4f9ef0'],['#c3a6ff','#8b6cf0']]},ground:'street'},
 2:{sky:['#ff9ad5','#ffe1b8'],hill:['#ffc2e2','#f59ad0'],far:'tents',ground:'grass'},
 3:{sky:['#58d6c7','#e6ffd9'],hill:['#7fdc9a','#4fbf7a'],far:'jungle',ground:'grass'},
 4:{sky:['#5b8cff','#bfe2ff'],hill:['#9db9ff','#7f9cf5'],far:'factory',ground:'metal'}};
// ---------- state
let L=null,PL=[],HU=[],CO=[],CP=[],FLAG=0,TH=THEME[1],ACT=null,PARAMS=null;
const M={mode:'map',x:0,y:0,vy:0,cp:0,hearts:3,coins:0,cam:0,anim:0,parts:[],msg:'',msgT:0,hint:{},hide:false};
const support=(x,y)=>{let b=-99;for(const p of PL){if(p.run&&x>=p.x0-1e-6&&x<=p.x1+1e-6&&p.h<=y+0.06&&p.h>b)b=p.h;}return b;};
function addPlat(p){p.run=p.run!==false;PL.push(p);return p;}
function decor(x0,x1,h,r){for(let x=x0+2.2;x<x1-1.8;x+=2.4+r()*1.4)HU.push({x,base:h,hit:false});for(let x=x0+1;x<x1-1;x+=0.7)if(!HU.some(u=>Math.abs(u.x-x)<0.5))CO.push({x,y:h+0.5+(r()<.3?0.85:0),got:false});}
function buildLevel(n){
 const st=LV(n);PARAMS=genParams(n,U.id,U.room,U.no,st.att);const P=PARAMS;const r=rng(hash(U.id+n+'decor'+st.att));
 PL=[];HU=[];CO=[];CP=[];TH=THEME[n];L=n;
 if(n===1){const [a,c]=P;
  addPlat({x0:-50,x1:500,h:0,kind:'ground'});
  addPlat({x0:-4,x1:9,h:a.H1,kind:'roof',ci:0});decor(-1,9,a.H1,r);
  const p2=addPlat({x0:9+a.D-a.ph,x1:9+a.D+7,h:a.H2,kind:'roof',ci:1,pad:[9+a.D-a.ph,9+a.D+a.ph]});decor(p2.x0+1,p2.x1,a.H2,r);
  CP=[{...a,E:9,stop:9,cam:9-2.6,start:[-1.5,a.H1]},{...c,E:p2.x1,stop:p2.x1,cam:p2.x1-2.6}];FLAG=p2.x1+c.ans+5;}
 if(n===2){const [a,c]=P;const bh=0.8;
  addPlat({x0:-4,x1:9,h:bh,kind:'bank'});decor(-1,9,bh,r);addPlat({x0:9,x1:12,h:0,kind:'water',run:false});
  const cx=12+8+c.R;addPlat({x0:12,x1:cx+c.R+8,h:bh,kind:'bank'});decor(12.5,cx-c.R-3.2,bh,r);
  CP=[{...a,E:9,stop:9,cam:9-3.4,post:12.4,bh},{...c,E:cx-c.R-2.6,stop:cx-c.R-2.6,cam:cx-c.R-3.4,cx,bh}];FLAG=cx+c.R+5;}
 if(n===3){const [a,c]=P;const pf=0.6;
  addPlat({x0:-4,x1:8,h:pf,kind:'bank'});decor(-1,8,pf,r);
  const b2=8+a.L;addPlat({x0:8,x1:b2,h:0,kind:'water',run:false});addPlat({x0:b2,x1:b2+9,h:pf,kind:'bank'});decor(b2+0.5,b2+9,pf,r);
  const E2=b2+9;addPlat({x0:E2,x1:E2+10,h:0,kind:'water',run:false});addPlat({x0:E2+10,x1:E2+24,h:pf,kind:'bank'});
  CP=[{...a,E:8,stop:8,cam:8-2,pf,end:b2},{...c,E:E2,stop:E2,cam:E2-2,pf,shore:E2+10}];FLAG=E2+15;}
 if(n===4){const [a,c]=P;const lh=1.6;
  addPlat({x0:-50,x1:9.6,h:0,kind:'floor'});decor(-1,8.4,0,r);
  addPlat({x0:9.9,x1:40,h:lh,kind:'block'});decor(10.5,19.2,lh,r);
  CP=[{...a,E:9,stop:9,cam:9-3.4,base:0,top:lh},{...c,E:20,stop:20,cam:20-3.4,base:lh}];FLAG=26;}
}
function startLevel(n){M.tok=(M.tok||0)+1;buildLevel(n);M.cp=0;M.hearts=3;M.coins=0;M.parts=[];ACT=null;M.hint={};M.hide=false;
 const s=CP[0].start||[-1.5,support(-1.5,9)];M.x=s[0];M.y=s[1];M.vy=0;M.cam=M.x-2.6;M.mode='run';hud();renderTravel();}
function hud(){$('hearts').textContent='❤'.repeat(M.hearts)+'♡'.repeat(3-M.hearts);$('coins').textContent=M.coins;
 $('lvname').textContent=L?`ด่าน ${L} · ${LEVELS[L-1].name}`:'แผนที่ภารกิจ';
 $('prog').innerHTML=L?CP.map((c,i)=>`<span class="${i<M.cp?'ok':i===M.cp?'on':''}">${i+1}</span>`).join('')+`<span class="${M.cp>=CP.length?'on':''}">🏁</span>`:'';}
const RUNV=3.2;
function jump(){if(M.mode==='run'&&M.vy===0&&Math.abs(M.y-support(M.x,M.y))<0.01){M.vy=4.7;jumpSnd();}}
cv.addEventListener('pointerdown',jump);{const jb=$('bjump');if(jb)jb.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();jump();jb.classList.add('press');setTimeout(()=>jb.classList.remove('press'),120);});}addEventListener('keydown',e=>{if(e.code==='Space'&&document.activeElement.tagName!=='INPUT'){e.preventDefault();jump();}});
function say(t,s=1.6){M.msg=t;M.msgT=s;}
function burst(x,y,cs,n=40){for(let i=0;i<n;i++)M.parts.push({x,y,vx:(Math.random()-.5)*420,vy:-Math.random()*380,l:1+Math.random(),c:cs[i%cs.length]})}
// ---------- update
function step(dt){
 M.anim+=dt*14;M.msgT-=dt;const cp=CP[M.cp];
 if(M.mode==='run'){
  M.x+=RUNV*dt;
  if(M.vy!==0||M.y>support(M.x,M.y)+0.001){M.vy-=G*dt;M.y+=M.vy*dt;const s=support(M.x,M.y-M.vy*dt);if(M.y<=s){M.y=s;M.vy=0;}}
  else M.y=support(M.x,M.y);
  HU.forEach(h=>{if(!h.hit&&Math.abs(h.x-M.x)<0.16&&M.y<h.base+0.3&&M.y>h.base-0.3){h.hit=true;if(M.coins>0)M.coins--;badSnd();say('สะดุด! −1 🪙');hud();}});
  CO.forEach(c=>{if(!c.got&&Math.abs(c.x-M.x)<0.25&&Math.abs(c.y-(M.y+0.45))<0.45){c.got=true;M.coins++;coinSnd();hud();}});
  if(cp&&M.x>=cp.stop){M.x=cp.stop;M.vy=0;M.y=standY(cp);M.mode='ask';renderQ();}
  if(!cp&&M.x>=FLAG){M.mode='end';finishLevel();}
 }
 if(ACT&&ACT.update)ACT.update(dt);
 M.parts=M.parts.filter(p=>(p.l-=dt)>0);M.parts.forEach(p=>{p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=500*dt});
 let target=M.x-2.6;if(cp&&(M.mode==='ask'||M.mode==='act'))target=cp.cam;if(ACT&&ACT.cam!=null)target=ACT.cam;
 M.cam+=(target-M.cam)*Math.min(1,dt*4);Z+=((M.zt||1)-Z)*Math.min(1,dt*5);
}
// ---------- outcome
function outcome(ok,why,wx,wy,cont){const cp=CP[M.cp];miniPop(false);glog({event:'answer',level:L,cp:M.cp,attempt:LV(L).att,answer:M.lastAns,correct:cp.ans,ok:ok?1:0,hearts:ok?M.hearts:M.hearts-1,hint:M.hint[M.cp]?1:0});
 if(ok){winSnd();burst(sx(wx),sy(wy),['#ffd23f','#ff7ab6','#5ec8ff','#7be07b']);M.coins+=5;say('ผ่าน! +5 🪙',2);hud();
  const m=$('qmsg');m.className='msg g';m.innerHTML=`ผ่าน! คำตอบที่ถูกคือ ${fx(cp.ans,3)} ${cp.unit}`;
  const tok=M.tok;setTimeout(()=>{if(tok!==M.tok)return;cont&&cont();ACT=null;M.hide=false;M.cp++;M.mode='run';hud();closePop();},1700);}
 else{badSnd();burst(sx(wx),sy(wy),['#4aa8ff','#bde6ff','#7b5a3a']);M.hearts--;hud();say('พลาด!',2);
  const m=$('qmsg');m.className='msg r';setTimeout(()=>m.scrollIntoView({block:'nearest',behavior:'smooth'}),50);
  if(M.hearts<=0){const oa=LV(L).att;LV(L).att++;saveU();glog({event:'over',level:L,attempt:oa,hearts:0});m.innerHTML=`${why}<br>หัวใจหมดแล้ว! <button class="btn ghost" id="bover">เริ่มด่านใหม่ (ตัวเลขเปลี่ยน)</button>`;$('bover').onclick=()=>{startLevel(L);};}
  else{m.innerHTML=`${why}<br>เหลือหัวใจ ${M.hearts} ดวง คำนวณใหม่แล้วลองอีกครั้ง <button class="btn ghost" id="bretry">ลองใหม่</button>`;$('bretry').onclick=retry;}}}
function standY(cp){return cp.kind==='spring'?cp.base+0.2:cp.kind==='drone'?cp.base+0.15:support(cp.stop,cp.H1||9);}
function retry(){const cp=CP[M.cp];ACT=null;M.hide=false;cp.pad=null;cp.droneX=null;cp.boatX=null;M.x=cp.stop;M.y=standY(cp);M.vy=0;M.mode='ask';renderQ();}
// ---------- actions per kind
const ACTS={
 proj(cp,v){const f={x0:cp.E,y0:cp.H1,vx:v,t:0,gh:[]};let done=false;
  return{update(dt){if(done)return;const t0=f.t;f.t+=dt*0.5;
   for(let k=Math.floor(t0/0.1+1e-9)+1;k*0.1<=f.t+1e-9;k++)f.gh.push([f.x0+f.vx*k*.1,f.y0-5*(k*.1)**2]);
   let x=f.x0+f.vx*f.t,y=f.y0-5*f.t*f.t;const tl=Math.sqrt((cp.H1-cp.H2)/5),xa=v*tl;
   const p2=PL.find(p=>p.pad);
   const xl=f.x0+xa;
   if(y<=cp.H2&&xl>=p2.x0){done=true;M.x=xl;M.y=cp.H2;const ok=xl<=p2.pad[1];
    outcome(ok,`ลงห่างขอบ ${fx(xa)} m เลยลานจอดที่อยู่ ${fx(cp.D)} m วิ่งเร็วเกินไป`,xl,cp.H2,()=>{M.x=xl;M.y=cp.H2;});return;}
   if(y<cp.H2&&(x>=p2.x0||y<=0)){done=true;M.x=Math.min(x,p2.x0-0.12);M.y=Math.max(0,y);outcome(false,`ไปไม่ถึง! เมื่อตกถึงระดับดาดฟ้าตึกถัดไป ไรเดอร์ไปได้แค่ ${fx(xa)} m แต่ลานจอดอยู่ที่ ${fx(cp.D)} m วิ่งช้าเกินไป`,M.x,Math.max(0.3,M.y));return;}
   if(x>=p2.x0&&y<cp.H2)x=p2.x0-0.12;
   M.x=x;M.y=y;},
  draw(){f.gh.forEach(g=>rider(sx(g[0]),sy(g[1]),'fly',.2));}};},
 mat(cp,R){const mat={x0:cp.E+R-cp.mh,x1:cp.E+R+cp.mh};const f={t:0,gh:[]};let done=false;
  return{mat,update(dt){if(done)return;const t0=f.t;f.t+=dt*0.5;for(let k=Math.floor(t0/0.1+1e-9)+1;k*0.1<=f.t+1e-9;k++)f.gh.push([cp.E+cp.v*k*.1,cp.H-5*(k*.1)**2]);
   const x=cp.E+cp.v*f.t,y=cp.H-5*f.t*f.t;M.x=x;M.y=Math.max(0.12,y);
   if(y<=0.12){done=true;const tl=Math.sqrt(cp.H/5),xl=cp.E+cp.v*tl;M.x=xl;const ok=xl>=mat.x0&&xl<=mat.x1;
    outcome(ok,`ไรเดอร์ลงห่างตึก ${fx(xl-cp.E)} m แต่เบาะอยู่ที่ ${fx(R)} m`,xl,0.2,()=>{M.y=0;});}},
   draw(){drawMat(mat);f.gh.forEach(g=>rider(sx(g[0]),sy(g[1]),'fly',.2));}};},
 hook(cp,v){let t=0,ph='spin',ang=0,snap=false,hx,hy,ht=0;const vmax=cp.ans,F=()=>cp.m*Math.min(v,v*Math.min(1,t/1.4))**2/cp.r;
  return{update(dt){t+=dt;
   if(ph==='spin'){const vv=v*Math.min(1,t/1.4);ang+=dt*Math.min(14,vv/cp.r*1.3);
    if(F()>cp.F*1.06){ph='snap';ht=0;hx=M.x+Math.cos(ang)*0.7;hy=M.y+1.9;beep(120,.3,'sawtooth',.06);}
    else if(t>2.0){ph='fly';ht=0;hx=M.x;hy=M.y+1.9;beep(800,.1,'triangle');}}
   else if(ph==='snap'){ht+=dt;hx+=dt*1.5;hy+=dt*(2-6*ht);if(ht>1.2&&!snap){snap=true;outcome(false,`เชือกขาด! เหวี่ยงที่ ${fx(v)} m/s แรงดึงเชือก = ${fx(cp.m*v*v/cp.r)} N เกินกว่า ${fx(cp.F)} N`,hx,Math.max(0.2,hy));}}
   else if(ph==='fly'){ht+=dt;const frac=Math.min(1,(v/vmax)**2);const dist=(cp.post-cp.E)*frac;const T=0.9;const u=Math.min(1,ht/T);hx=cp.E+dist*u;hy=cp.bh+1.9+Math.sin(u*Math.PI)*1.2-(frac<0.95?u*u*1.9:u*0.6);
    if(u>=1&&!snap){snap=true;if(v>=cp.lo){addPlat({x0:cp.E,x1:cp.post,h:cp.bh,kind:'bridge'});outcome(true,'',hx,hy);}else{outcome(false,`ตะขอพุ่งไปไม่ถึงฝั่ง (เหวี่ยงช้าเกินไป) ต้องเหวี่ยงให้เร็วที่สุดเท่าที่เชือกรับได้`,hx,0.3);}}}},
   draw(){const cx=sx(M.x),cy=sy(M.y+1.95);ctx.strokeStyle='#2b2233';ctx.lineWidth=1.5;ctx.setLineDash([3,4]);ctx.beginPath();ctx.ellipse(cx,cy,cp.r*S,cp.r*S*0.28,0,0,7);ctx.stroke();ctx.setLineDash([]);
    if(ph==='spin'){const px=cx+Math.cos(ang)*cp.r*S,py=cy+Math.sin(ang)*cp.r*S*0.28;ctx.strokeStyle='#5a4632';ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(px,py);ctx.stroke();hookIcon(px,py);}
    else{if(ph==='fly'){ctx.strokeStyle='#5a4632';ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(cx,cy);ctx.quadraticCurveTo((cx+sx(hx))/2,Math.max(cy,sy(hy))+30,sx(hx),sy(hy));ctx.stroke();}hookIcon(sx(hx),sy(hy));}
    gauge(Math.min(F(),cp.F*1.25),cp.F);}};},
 carousel(cp,v){let t=0,ph='run',ang=0,ok=Math.abs(v-cp.ans)<=0.06*cp.ans,done=false,rx=0,ry=0,fall=0;const rimX=cp.cx-cp.R;
  return{noRider:false,update(dt){t+=dt;cp.spin=(cp.spin||0)+dt*2*Math.PI/cp.T;
   if(ph==='run'){M.x+=v*dt*0.8;if(M.x>=rimX){M.x=rimX;ph=ok?'ride':'fall';t=0;if(ok){jumpSnd();}else{badSnd();}}}
   else if(ph==='ride'){const a=Math.PI-Math.min(Math.PI,t*2*Math.PI/cp.T);M.x=cp.cx+cp.R*Math.cos(a);M.y=cp.bh+0.35+Math.sin(a)*0.25;
    if(a<=0&&!done){done=true;outcome(true,'',M.x,M.y,()=>{M.x=cp.cx+cp.R+0.3;M.y=cp.bh;});}}
   else if(ph==='fall'){fall+=dt;const dir=v>cp.ans?1:-1;M.x=rimX+dir*fall*1.6;M.y=cp.bh+Math.max(0,1.0*Math.sin(Math.min(Math.PI,fall*4)));
    if(fall>0.9&&!done){done=true;outcome(false,v>cp.ans?`วิ่งเร็วกว่าขอบม้าหมุน (${fx(cp.ans)} m/s) เลยกระเด็นออกไป`:`วิ่งช้ากว่าขอบม้าหมุน (${fx(cp.ans)} m/s) เลยถูกม้าหมุนกระแทกล้ม`,M.x,M.y+0.5);}}},
   pose(){return ph==='fall'?'ouch':ph==='ride'?'stand':'run';}};},
 swing(cp,tr){const Lr=cp.L,th0=Math.PI/6,px=cp.E+Lr/2,py=cp.pf+1+Lr*Math.cos(th0),w=Math.sqrt(G/Lr);let t=0,ph='swing',fv=null,done=false;const th=t=>-th0*Math.cos(w*t);
  const ok=Math.abs(tr-cp.ans)<=0.06*cp.ans;
  return{pivot:[px,py],update(dt){
   if(ph==='swing'){t=Math.min(tr,t+dt);const a=th(t);M.x=px+Lr*Math.sin(a);M.y=py-Lr*Math.cos(a)-1;
    if(t>=tr){if(ok){ph='land';t=0;}else{ph='drop';const da=th0*w*Math.sin(w*tr);fv={vx:Lr*da*Math.cos(th(tr)),vy:Lr*da*Math.sin(th(tr)),t:0};beep(300,.1);}}}
   else if(ph==='land'){if(!done){done=true;M.x=cp.end+0.15;M.y=cp.pf;outcome(true,'',M.x,M.y);}}
   else if(ph==='drop'){fv.t+=dt;M.x+=fv.vx*dt;M.y+=fv.vy*dt;fv.vy-=G*dt;if(M.y<=-0.2&&!done){done=true;outcome(false,tr<cp.ans?`ปล่อยมือเร็วเกินไป ชิงช้ายังไปไม่ถึงฝั่งขวา (ต้องรอ ${fx(cp.ans)} s)`:`ปล่อยมือช้าเกินไป ชิงช้าแกว่งย้อนกลับแล้ว`,M.x,0.1);}}},
   draw(){if(ph==='swing'){ctx.strokeStyle='#6b4a2b';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(sx(px),sy(py));ctx.lineTo(sx(M.x),sy(M.y+1));ctx.stroke();}timer(Math.min(t,tr));},
   pose(){return ph==='swing'?'hang':ph==='drop'?'ouch':'stand';}};},
 boat(cp,La){La=Math.max(0.5,Math.min(6,La));const th0=Math.PI/6,px=cp.E+La/2,py=cp.pf+1+La*Math.cos(th0),w=Math.sqrt(G/La),tr=Math.PI/w;
  const half=PI*Math.sqrt(La/10),ok=Math.abs(half-cp.t)<=0.06*cp.t;const rel=cp.E+La;let t=0,ph='swing',done=false,bt=0;
  const boatX=tt=>rel-(tt-cp.t)*1.6;cp.boatX=boatX(0);
  return{pivot:[px,py],crane:true,update(dt){t+=dt;cp.boatX=boatX(Math.min(t,ph==='ride'?cp.t:t));
   if(ph==='swing'){const tt=Math.min(t,tr);const a=-th0*Math.cos(w*tt);M.x=px+La*Math.sin(a);M.y=py-La*Math.cos(a)-1;if(t>=tr){ph=ok?'drop':'miss';bt=0;}}
   else if(ph==='drop'||ph==='miss'){bt+=dt;M.y=Math.max(ok?0.35:-0.3,M.y-dt*4);
    if(ok&&M.y<=0.35){ph='ride';bt=0;jumpSnd();}
    if(!ok&&M.y<=-0.3&&!done){done=true;outcome(false,half<cp.t?`ไปถึงปลายทางที่ ${fx(half)} s เรือยังมาไม่ถึง (เรือมาที่ ${fx(cp.t)} s) เชือกสั้นไป`:`ไปถึงปลายทางที่ ${fx(half)} s เรือผ่านไปแล้ว (เรือมาที่ ${fx(cp.t)} s) เชือกยาวไป`,M.x,0.1);}}
   else if(ph==='ride'){bt+=dt;const bx=rel+bt*1.8;cp.boatX=bx;M.x=bx;M.y=0.35;if(bx>=cp.shore-0.6&&!done){done=true;outcome(true,'',M.x,M.y,()=>{M.x=cp.shore+0.2;M.y=cp.pf;});}}},
   draw(){if(ph==='swing'){ctx.strokeStyle='#6b4a2b';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(sx(px),sy(py));ctx.lineTo(sx(M.x),sy(M.y+1));ctx.stroke();}timer(Math.min(t,tr));},
   pose(){return ph==='swing'?'hang':ph==='miss'?'ouch':'stand';}};},
 spring(cp,tj){const w=Math.sqrt(cp.k/cp.m)*(Math.PI/PI)/1,A=0.35,eq=0.55;let t=0,ph='osc',done=false,j=null;const half=PI*Math.sqrt(cp.m/cp.k);const ww=Math.PI/half;
  const ok=Math.abs(tj-cp.ans)<=0.06*cp.ans;const pos=tt=>cp.base+eq-A*Math.cos(ww*tt);
  return{update(dt){const sdt=dt*0.25;
   if(ph==='osc'){t=Math.min(tj,t+sdt);cp.pad=pos(t);M.x=cp.E;M.y=cp.pad;if(t>=tj){ph='jump';j={t:0,ok};jumpSnd();}}
   else if(ph==='jump'){j.t+=dt;if(ok){const u=Math.min(1,j.t/0.7);M.x=cp.E+u*1.3;M.y=pos(tj)+(cp.top-pos(tj)+0.9)*Math.sin(u*Math.PI/2)-(u>0.8?(u-0.8)*4.5:0);if(u>=1&&!done){done=true;M.y=cp.top;M.x=cp.E+1.3;outcome(true,'',M.x,M.y);}}
    else{const u=Math.min(1,j.t/0.8);M.x=cp.E+u*0.6;M.y=pos(tj)+Math.sin(u*Math.PI)*0.9;if(u>=1&&!done){done=true;M.y=0;outcome(false,tj<cp.ans?`กระโดดเร็วเกินไป แท่นยังขึ้นไม่สุด (จุดสูงสุดอยู่ที่ ${fx(cp.ans,3)} s)`:`กระโดดช้าเกินไป แท่นเริ่มลงแล้ว`,M.x,0.5);}}}
   cp.pad=ph==='osc'?cp.pad:pos(Math.min(tj+ (j?j.t*0.25:0),99));},
   draw(){timer(t,'(ภาพช้า ×0.25)');},pose(){return ph==='osc'?'stand':ok?'fly':'ouch';}};},
 drone(cp,p){const Mt=cp.m+p;const half=PI*Math.sqrt(Math.max(1,Mt)/cp.k),ww=Math.PI/half,A=0.3,eq=0.45;const ok=Math.abs(half-cp.t)<=0.06*cp.t;let t=0,done=false;
  const pos=tt=>cp.base+eq-A*Math.cos(ww*tt);const tEnd=Math.max(half,cp.t)+0.08;
  return{box:p,update(dt){t=Math.min(tEnd,t+dt*0.25);cp.pad=pos(t);M.x=cp.E;M.y=cp.pad;cp.droneX=cp.E+(t-cp.t)*4;
   if(t>=tEnd&&!done){done=true;if(ok){cp.got=true;outcome(true,'',M.x,M.y+1.6,()=>{M.y=cp.base;cp.got=false;});}
    else outcome(false,half<cp.t?`แท่นขึ้นถึงจุดสูงสุดที่ ${fx(half,3)} s ก่อนโดรนมา (${fx(cp.t,3)} s) กล่องเบาไป`:`แท่นขึ้นถึงจุดสูงสุดที่ ${fx(half,3)} s หลังโดรนผ่านไปแล้ว (${fx(cp.t,3)} s) กล่องหนักไป`,M.x,M.y+1.5);}},
   draw(){timer(t,'(ภาพช้า ×0.25)');},pose(){return 'hold';}};}
};
// ---------- popup / layout
const pop=$('pop'),ov=$('ov'),toastEl=$('toast');
let popOpen=false;
function openPop(html,cls=''){pop.innerHTML=`<div class="pophead"><button class="pbtn" id="pmin" title="ย่อ/ขยาย">▾</button></div>`+html;pop.className='show '+cls;popOpen=true;$('pmin').onclick=()=>{pop.classList.toggle('mini');layout();};layout();}
function closePop(){pop.className='';popOpen=false;layout();}
function miniPop(on){pop.classList.toggle('mini',on);layout();}
let toastT=null;function toast(html,ms=3500){toastEl.innerHTML=html;toastEl.className='show';clearTimeout(toastT);toastT=setTimeout(()=>toastEl.className='',ms);}
function portrait(){return innerHeight>innerWidth;}
function layout(){const box=$('stage').getBoundingClientRect();const cw=box.width,ch=box.height;const dpr=Math.min(2,window.devicePixelRatio||1);
 let dw,dh;const asp=cw/ch;
 if(portrait()){W=700;dw=cw;dh=cw*H/W;}else{W=Math.max(820,Math.min(1300,H*asp));dh=ch;dw=dh*W/H;if(dw>cw){dw=cw;dh=dw*H/W;}}
 cv.style.width=dw+'px';cv.style.height=dh+'px';cv.width=Math.round(dw*dpr);cv.height=Math.round(dh*dpr);
 cv.style.left=((cw-dw)/2)+'px';cv.style.top=portrait()?'52px':((ch-dh)/2)+'px';
 if(portrait()){pop.style.top=(52+dh+8)+'px';}else pop.style.top='';
 const pw=(!portrait()&&popOpen&&!pop.classList.contains('mini'))?pop.getBoundingClientRect().width+16:0;
 M.zt=pw?Math.max(0.74,Math.min(1,(dw-pw)/dw)):1;}
addEventListener('resize',layout);document.addEventListener('fullscreenchange',()=>{setTimeout(layout,60);fsBtn();});document.addEventListener('webkitfullscreenchange',()=>setTimeout(layout,60));
function isFS(){return !!(document.fullscreenElement||document.webkitFullscreenElement);}
function fsBtn(){$('bfs').textContent=isFS()?'⤡ ออกจากเต็มจอ':'⛶ เต็มจอ';}
$('bfs').onclick=()=>{const el=document.documentElement;
 if(isFS()){(document.exitFullscreen||document.webkitExitFullscreen).call(document);return;}
 const req=el.requestFullscreen||el.webkitRequestFullscreen;
 if(!req){toast('เบราว์เซอร์นี้เปิดเต็มจอเองไม่ได้ (เช่น iPhone) ใช้ "เพิ่มไปยังหน้าจอโฮม" หรือหมุนจอแนวนอนแทน',5000);return;}
 try{const p=req.call(el,{navigationUI:'hide'});if(p&&p.catch)p.catch(()=>toast('เปิดเต็มจอไม่ได้ในหน้านี้ ลองเปิดลิงก์เกมในแท็บใหม่',5000));
  if(screen.orientation&&screen.orientation.lock)screen.orientation.lock('landscape').catch(()=>{});}catch(e){toast('เปิดเต็มจอไม่ได้ในหน้านี้ ลองเปิดลิงก์เกมในแท็บใหม่',5000);}};
$('bmap').onclick=()=>showMap();
const FORM={1:'แนวระดับ: x = v<sub>x</sub>t (ความเร็วคงตัว)<br>แนวดิ่ง: y = v<sub>y1</sub>t + ½gt² (g = 10 m/s²)<br>ขว้างในแนวระดับ → v<sub>y1</sub> = 0<br>เวลาลอยขึ้นกับความสูงที่ตกเท่านั้น',
 2:'v = 2πr ÷ T<br>a = v² ÷ r (ทิศเข้าสู่ศูนย์กลาง)<br>F = mv² ÷ r',
 3:'T = 2π√(L/g)<br>จากปลายข้างหนึ่งไปอีกข้าง = T/2<br>คาบไม่ขึ้นกับมวลและแอมพลิจูด (มุมเล็ก)',
 4:'T = 2π√(m/k)<br>จากต่ำสุดไปสูงสุด = T/2<br>คาบไม่ขึ้นกับแอมพลิจูด'};
function renderTravel(){closePop();toast(`🏃 กดปุ่ม <b>กระโดด</b> ซ้ายล่าง แตะจอ หรือกด <kbd>Space</kbd> เพื่อกระโดดข้ามกล่อง · เก็บเหรียญระหว่างทาง`);}
function renderQ(){const cp=CP[M.cp];
 openPop(`<div class="qhead"><span>จุดที่ ${M.cp+1}/2</span>${cp.title}</div>
 <div class="qbody"><div class="given">${cp.q}</div><p class="ask">${cp.ask}</p>
 <div class="row ans"><input type="number" step="any" id="ia" inputmode="decimal" placeholder="คำตอบ"> <b>${cp.unit}</b> <button class="btn" id="bgo">ลุย! ▶</button></div>
 <div class="row small2"><span class="hint" id="bh">💡 คำใบ้ (−2 🪙)</span><span class="hint" id="bf">📐 สูตร</span>${U.demo?'<span class="hint" id="bsol" style="color:#d6452d">👁 เฉลย (ครู)</span>':''}</div><div id="ht"></div><div id="ftx"></div></div><div class="msg" id="qmsg"></div>`,'q');
 if(M.hint[M.cp])$('ht').innerHTML=`<div class="hinttxt">${cp.hint}</div>`;
 $('bh').onclick=()=>{if(!M.hint[M.cp]){M.hint[M.cp]=1;M.coins=Math.max(0,M.coins-2);hud();}$('ht').innerHTML=`<div class="hinttxt">${cp.hint}</div>`;};
 $('bf').onclick=()=>{$('ftx').innerHTML=$('ftx').innerHTML?'':`<div class="formula">${FORM[L]}</div>`;};
 if($('bsol'))$('bsol').onclick=()=>{$('ia').value=cp.ans;$('ht').innerHTML=`<div class="hinttxt">${cp.sol.join('<br>')}<br><b>ตอบ ${fx(cp.ans,3)} ${cp.unit}</b></div>`;};
 $('ia').onkeydown=e=>{if(e.key==='Enter')$('bgo').click();};
 $('bgo').onclick=()=>{if(M.mode!=='ask')return;const v=parseFloat($('ia').value);const m=$('qmsg');
  if(isNaN(v)||v<=0||v>20000){m.className='msg r';m.textContent='กรอกตัวเลขที่คำนวณได้ก่อน';$('ia').classList.add('shake');setTimeout(()=>$('ia').classList.remove('shake'),400);return;}
  m.className='msg';m.innerHTML=`ตอบ ${fx(v,3)} ${cp.unit} · กำลังจำลอง...`;$('ia').blur();M.mode='act';M.lastAns=v;miniPop(true);ACT=ACTS[cp.kind](cp,v);};
 if(!matchMedia('(pointer:coarse)').matches)setTimeout(()=>$('ia')&&$('ia').focus(),50);}
function finishLevel(){const st=Math.max(1,M.hearts);const s=LV(L);const code=levelCode(L,U.room,U.no,st,s.att);if(st>=s.best){s.best=st;s.code=code;}saveU();winSnd();glog({event:'finish',level:L,attempt:s.att,stars:st,coins:M.coins,hearts:M.hearts,code});
 const life={1:'นักบินที่ทิ้งเสบียงต้องปล่อยของก่อนถึงเป้าหมาย เพราะของยังเคลื่อนที่ไปข้างหน้าด้วยความเร็วเท่ากับเครื่องบินขณะตกลงมา',
  2:'เวลารถเลี้ยวโค้ง แรงเสียดทานระหว่างยางกับถนนเป็นแรงสู่ศูนย์กลาง ถ้าเลี้ยวเร็วเกินไปแรงไม่พอ รถจะไถลออกนอกโค้ง',
  3:'นาฬิกาลูกตุ้มเดินตรงได้เพราะคาบขึ้นกับความยาวก้านเท่านั้น ถ้าเดินเร็วไป ต้องปรับให้ก้านยาวขึ้น',
  4:'นักบินอวกาศบนสถานีอวกาศชั่งมวลด้วยเก้าอี้ติดสปริง โดยวัดคาบการสั่นแล้วคำนวณมวลจาก T = 2π√(m/k)'}[L];
 openPop(`<div class="qhead win">ผ่านด่าน ${L}! 🎉</div><div class="stars">${[1,2,3].map(i=>i<=st?'★':'<span class="off">★</span>').join('')}</div>
 <p>หัวใจเหลือ ${M.hearts} ดวง · เหรียญ 🪙 ${M.coins}<br>จดรหัสนี้ลงชีท "บันทึกภารกิจ"</p><div class="code">${code}</div>
 <div class="life"><b>ในชีวิตจริง</b> ${life}</div>
 <div class="row">${L<4?`<button class="btn" id="bnext">ด่าน ${L+1} ▶</button>`:''}<button class="btn ghost" id="bmap2">🗺 แผนที่</button></div>`,'fin');
 if($('bnext'))$('bnext').onclick=()=>startLevel(L+1);$('bmap2').onclick=showMap;}
function showMap(){M.tok=(M.tok||0)+1;M.mode='map';ACT=null;closePop();
 ov.innerHTML=`<div class="overlay"><div class="map"><div class="maptitle">🗺 แผนที่ภารกิจนักฟิสิกส์</div><div class="mapsub">${U.name} · ${U.room} เลขที่ ${U.no} · <a href="#" id="chg">ไม่ใช่ฉัน / เปลี่ยนผู้เล่น</a></div>
 <div class="lvgrid">${LEVELS.map(l=>{const s=LV(l.n);return `<button class="lvcard" data-n="${l.n}" style="background:linear-gradient(160deg,${l.col[0]},${l.col[1]})">
  <div class="lvicon">${l.icon}</div><div class="lvn">ด่าน ${l.n}</div><div class="lvt">${l.name}</div><div class="lvs">${l.topic}</div>
  <div class="lvst">${[1,2,3].map(i=>i<=s.best?'★':'☆').join('')}</div>${s.code?`<div class="lvc">${s.code}</div>`:''}</button>`}).join('')}</div>
 <div class="mapnote">ด่านละ 2 จุดคำนวณ · หัวใจ 3 ดวง · ดาว = หัวใจที่เหลือ · ใช้ g = 10 m/s², π = 3.14</div></div></div>`;
 document.querySelectorAll('.lvcard').forEach(b=>b.onclick=()=>{ov.innerHTML='';startLevel(+b.dataset.n);beep(784,.1,'triangle',.06);});
 $('chg').onclick=e=>{e.preventDefault();intro();};
 L=null;hud();}
function shortName(f){return String(f||'').replace(/^(นางสาว|นาย|นาง|เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.)\s*/,'').split(/\s+/)[0]||f;}
function mergeProg(p){Object.keys(p||{}).forEach(k=>{const s=LV(+k),q=p[k];s.att=Math.max(s.att,q.att||0);if((q.best||0)>=s.best){s.best=q.best||0;s.code=q.code||s.code;}});saveU();}
function refreshProgress(){if(!U.id||U.demo){setSync(true);return;}api('gameIdentify',[U.room,U.no,U.id]).then(r=>{if(r&&r.success){mergeProg(r.progress);if(M.mode==='map')showMap();setSync(!LOGQ.length);}}).catch(()=>setSync(false));}
let ROOMS=['ม.4.1','ม.4.2','ม.4.3','ม.4.4','ม.4.5','ม.4.6'];
function intro(){
 ov.innerHTML=`<div class="overlay"><div class="card"><div class="maptitle" style="color:#ff5a7a;text-shadow:none">ภารกิจนักฟิสิกส์</div>
 <p>ไรเดอร์ร้าน "ส่งด่วน 24 ชม." ต้องส่งพัสดุผ่าน 4 ด่าน แต่ละด่านมีจุดที่ต้องคำนวณ เกมจะจำลองการเคลื่อนที่ตามตัวเลขที่ตอบ คำนวณผิดก็พลาดจริง!</p>
 <p class="small">กรอกให้ตรงกับรายชื่อในเว็บเช็คคะแนน ผลการเล่นจะถูกบันทึกส่งครู</p>
 <div class="grid3"><div><label>ห้อง</label><select id="iroom">${ROOMS.map(r=>`<option ${U.room===r?'selected':''}>${r}</option>`).join('')}</select></div><div><label>เลขที่</label><input id="ino" type="number" inputmode="numeric" min="1" max="60" value="${U.no}"></div><div><label>เลขประจำตัว</label><input id="iid" inputmode="numeric" maxlength="10" value="${U.id}"></div></div>
 <div class="msg r" id="ierr"></div><div id="iok"></div><div class="row"><button class="btn" id="istart">ตรวจรายชื่อ ▶</button></div>
 <div class="small" style="text-align:right"><a href="#" id="idemo">👩‍🏫 โหมดครู (ทดลองเล่น / สาธิต ไม่บันทึกผล)</a></div><div id="idemobox"></div></div></div>`;
 $('idemo').onclick=e=>{e.preventDefault();$('idemobox').innerHTML=`<div class="life"><label>รหัสผ่านครู (เดียวกับหน้าครู GradeChecker)</label><div class="row"><input type="password" id="ipw" style="flex:1"><button class="btn" id="ipwgo">เข้าโหมดครู</button></div><div class="msg r" id="ipwerr"></div></div>`;
  const go=()=>{const b=$('ipwgo');b.disabled=true;api('teacherLogin',[$('ipw').value]).then(r=>{b.disabled=false;if(r&&r.success){api('teacherLogout',[r.token]).catch(()=>{});U={id:'DEMO',name:'ครู (สาธิต)',room:$('iroom').value||'ม.4.1',no:'1',lv:{},demo:true};saveU();setSync(true);ov.innerHTML='';showMap();}else $('ipwerr').textContent=(r&&r.message)||'รหัสผ่านไม่ถูกต้อง';}).catch(()=>{b.disabled=false;$('ipwerr').textContent='เชื่อมต่อระบบไม่ได้';});};
  $('ipwgo').onclick=go;$('ipw').onkeydown=e=>{if(e.key==='Enter')go();};$('ipw').focus();};
 api('getPublicConfig',[]).then(r=>{if(r&&r.rooms&&r.rooms.length){ROOMS=r.rooms;const sel=$('iroom');if(sel){const v=sel.value;sel.innerHTML=ROOMS.map(x=>`<option ${x===(U.room||v)?'selected':''}>${x}</option>`).join('');}}}).catch(()=>{});
 $('istart').onclick=()=>{const room=$('iroom').value,no=$('ino').value.trim(),id=$('iid').value.replace(/\s+/g,'');const e=$('ierr');
  if(!no||!id){e.textContent='กรอกเลขที่และเลขประจำตัวให้ครบ';return;}
  e.textContent='';$('istart').disabled=true;$('istart').textContent='กำลังตรวจ...';
  api('gameIdentify',[room,no,id]).then(r=>{$('istart').disabled=false;$('istart').textContent='ตรวจรายชื่อ ▶';
   if(!r||!r.success){e.textContent=(r&&r.message)||'ตรวจไม่ผ่าน';return;}
   const s=r.student;$('iok').innerHTML=`<div class="life">พบชื่อ <b>${s.fullName}</b><br>${s.classRoom} เลขที่ ${s.studentNo}</div><div class="row"><button class="btn" id="iyes">ใช่ ฉันเอง ▶</button><button class="btn ghost" id="ino2">ไม่ใช่</button></div>`;
   $('istart').style.display='none';
   $('ino2').onclick=()=>{$('iok').innerHTML='';$('istart').style.display='';};
   $('iyes').onclick=()=>{if(U.id!==s.studentId){U={id:s.studentId,name:shortName(s.fullName),room:s.classRoom,no:String(s.studentNo),lv:{}};LOGQ=[];store.set('q',LOGQ);}else{U.name=shortName(s.fullName);}
    mergeProg(r.progress);saveU();ov.innerHTML='';showMap();};})
  .catch(err=>{$('istart').disabled=false;$('istart').textContent='ตรวจรายชื่อ ▶';e.textContent='เชื่อมต่อระบบไม่ได้ ลองใหม่อีกครั้ง';});};}
// ---------- drawing
const sx=x=>(x-M.cam)*S, sy=y=>GY-y*S;
function rr(x,y,w,h,r,fill,stroke,lw=3){ctx.beginPath();ctx.roundRect(x,y,w,h,r);if(fill){ctx.fillStyle=fill;ctx.fill()}if(stroke){ctx.lineWidth=lw;ctx.strokeStyle=stroke;ctx.stroke()}}
function lg(x0,y0,x1,y1,a,b){const g=ctx.createLinearGradient(x0,y0,x1,y1);g.addColorStop(0,a);g.addColorStop(1,b);return g;}
function citySky(){const g=ctx.createLinearGradient(0,0,0,GY);g.addColorStop(0,'#4a58a6');g.addColorStop(0.45,'#c483ab');g.addColorStop(0.78,'#ffb08c');g.addColorStop(1,'#ffd7a2');ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
 const sg=ctx.createRadialGradient(760,GY-150,8,760,GY-150,230);sg.addColorStop(0,'rgba(255,246,214,1)');sg.addColorStop(0.12,'rgba(255,240,200,.95)');sg.addColorStop(0.35,'rgba(255,214,170,.45)');sg.addColorStop(1,'rgba(255,214,170,0)');ctx.fillStyle=sg;ctx.fillRect(500,GY-400,520,400);
 const lay=(pre,par,step,dy)=>{const off=M.cam*S*par;for(let i=-1;i<Math.ceil(W/step)+2;i++){const k=Math.floor(off/step)+i,n=pre+(((k*7919)%6)+6)%6;if(!imgOk(n))continue;const im=IMG[n],bx=k*step-off;ctx.drawImage(im,bx,GY+dy-im.naturalHeight);}};
 lay('bf_',0.12,104,8);lay('bm_',0.3,172,10);
 const fg=ctx.createLinearGradient(0,GY-150,0,GY);fg.addColorStop(0,'rgba(255,190,170,0)');fg.addColorStop(1,'rgba(255,196,170,.7)');ctx.fillStyle=fg;ctx.fillRect(0,GY-150,W,150);}
function sky(){if(TH.far==='city'&&imgOk('bm_0')){citySky();return;}ctx.fillStyle=lg(0,0,0,H,TH.sky[0],TH.sky[1]);ctx.fillRect(0,0,W,H);
 const sg=ctx.createRadialGradient(820,90,10,820,90,120);sg.addColorStop(0,'rgba(255,250,200,1)');sg.addColorStop(0.25,'rgba(255,240,150,.9)');sg.addColorStop(1,'rgba(255,240,150,0)');ctx.fillStyle=sg;ctx.fillRect(680,0,280,240);
 for(let i=0;i<6;i++){const x=((i*230-M.cam*S*0.08)%(W+300)+W+300)%(W+300)-150,y=50+(i*53)%100;ctx.fillStyle=lg(0,y-30,0,y+20,'#ffffff','#e6f4ff');ctx.beginPath();ctx.ellipse(x,y,52,19,0,0,7);ctx.ellipse(x+32,y-11,34,22,0,0,7);ctx.ellipse(x-30,y-4,28,15,0,0,7);ctx.fill();}
 // far layer
 const off=M.cam*S*0.25;
 ctx.fillStyle=lg(0,GY-260,0,GY,TH.hill[0],TH.hill[1]);ctx.beginPath();ctx.moveTo(0,GY);for(let x=0;x<=W;x+=20){ctx.lineTo(x,GY-150-Math.sin((x+off)/140)*40-Math.sin((x+off)/57)*14);}ctx.lineTo(W,H);ctx.lineTo(0,H);ctx.fill();
 const off2=M.cam*S*0.45;
 for(let i=-1;i<9;i++){const k=Math.floor(off2/150)+i,bx=k*150-off2,hh=90+((k*7919)%5+5)%5*30;
  if(TH.far==='city'){ctx.fillStyle=lg(0,GY-hh,0,GY,'#b9d6f5','#8fb3e0');rr(bx,GY-hh,110,hh,8,ctx.fillStyle);ctx.fillStyle='rgba(255,255,255,.5)';for(let wy=GY-hh+16;wy<GY-14;wy+=24)for(let wx=bx+12;wx<bx+100;wx+=24)ctx.fillRect(wx,wy,12,12);}
  else if(TH.far==='tents'){ctx.fillStyle=lg(0,GY-hh,0,GY,'#ffd0ec','#ff9ed2');ctx.beginPath();ctx.moveTo(bx,GY);ctx.lineTo(bx+55,GY-hh);ctx.lineTo(bx+110,GY);ctx.fill();ctx.fillStyle='rgba(255,255,255,.6)';ctx.beginPath();ctx.moveTo(bx+55,GY-hh);ctx.lineTo(bx+40,GY);ctx.lineTo(bx+70,GY);ctx.fill();}
  else if(TH.far==='jungle'){ctx.fillStyle='#7a5a3a';ctx.fillRect(bx+48,GY-hh*0.6,14,hh*0.6);ctx.fillStyle=lg(0,GY-hh-40,0,GY-hh*0.5,'#7ee08f','#2fa866');ctx.beginPath();ctx.ellipse(bx+55,GY-hh*0.7,60,40,0,0,7);ctx.ellipse(bx+30,GY-hh*0.55,34,26,0,0,7);ctx.ellipse(bx+82,GY-hh*0.55,34,26,0,0,7);ctx.fill();}
  else{ctx.fillStyle=lg(0,GY-hh,0,GY,'#b3c4f5','#8197de');ctx.fillRect(bx,GY-hh,110,hh);ctx.fillRect(bx+70,GY-hh-50,16,50);ctx.fillStyle='rgba(255,255,255,.35)';ctx.beginPath();ctx.arc(bx+78,GY-hh-60,14+((M.anim+k)%6),0,7);ctx.fill();}}
}
function groundDraw(){const g=TH.ground;
 if(g==='street'&&imgOk('ground')){const im=IMG.ground,tw=im.naturalWidth,th=im.naturalHeight,o=(M.cam*S)%tw;for(let x=-o;x<W/Z+tw;x+=tw)ctx.drawImage(im,x,GY-6,tw,th);ctx.fillStyle=lg(0,GY,0,GY+th,'rgba(40,20,50,0)','rgba(40,20,50,.45)');ctx.fillRect(0,GY,W/Z+10,H);ctx.fillStyle='rgba(255,255,255,.55)';ctx.fillRect(0,GY-6,W/Z+10,2);}
 else if(g==='street'){ctx.fillStyle=lg(0,GY,0,H,'#8e93a6','#5f6478');ctx.fillRect(0,GY,W/Z+10,H);ctx.fillStyle='#f5f5f5';const o=(M.cam*S)%80;for(let x=-o;x<W/Z;x+=80)rr(x,GY+16,40,5,2,'#f5f5f5');}
 else if(g==='metal'){ctx.fillStyle=lg(0,GY,0,H,'#9aa6c4','#6a7697');ctx.fillRect(0,GY,W/Z+10,H);ctx.fillStyle='#ffd23f';const o=(M.cam*S)%60;for(let x=-o;x<W/Z;x+=60){ctx.beginPath();ctx.moveTo(x,GY);ctx.lineTo(x+20,GY);ctx.lineTo(x+40,GY+12);ctx.lineTo(x+20,GY+12);ctx.fill();}}
 else{ctx.fillStyle=lg(0,GY,0,H,'#3b9fe0','#1f6fb8');ctx.fillRect(0,GY,W/Z+10,H);ctx.strokeStyle='rgba(255,255,255,.55)';ctx.lineWidth=3;const o=(M.anim*6)%60;for(let r=0;r<3;r++){ctx.beginPath();for(let x=-60;x<W/Z+60;x+=60){ctx.moveTo(x+o+r*20,GY+10+r*12);ctx.quadraticCurveTo(x+o+15+r*20,GY+4+r*12,x+o+30+r*20,GY+10+r*12);}ctx.stroke();}}}
function plat(p){const x0=sx(p.x0),x1=sx(p.x1),y=sy(p.h);if(x1<-40||x0>W+40)return;
 if(p.kind==='ground'||p.kind==='water'||p.kind==='floor')return;
 if(p.kind==='roof'){const c=TH.plat.roof[p.ci%3];ctx.fillStyle=lg(x0,0,x1,0,c[0],c[1]);ctx.fillRect(x0,y,x1-x0,GY-y+4);ctx.fillStyle='rgba(255,255,255,.35)';ctx.fillRect(x0,y,x1-x0,8);ctx.lineWidth=3;ctx.strokeStyle='#2b2233';ctx.strokeRect(x0,y,x1-x0,GY-y+4);
  for(let wy=y+28;wy<GY-26;wy+=46)for(let wx=x0+18;wx<x1-30;wx+=52)rr(wx,wy,26,28,6,lg(0,wy,0,wy+28,'#fff8e0','#ffd9a0'),'rgba(43,34,51,.5)',2);
  if(p.pad){const a=sx(p.pad[0]),b=sx(p.pad[1]);rr(a,y-6,b-a,10,4,lg(0,y-6,0,y+4,'#7cf09a','#22b45a'),'#2b2233',2);ctx.fillStyle='#fff';ctx.font='700 11px Mitr';}}
 else if(p.kind==='bank'){ctx.fillStyle=lg(0,y,0,GY+40,TH.far==='jungle'?'#9be37a':'#ffd99a','#b07a45');rr(x0,y,x1-x0,GY-y+40,14,ctx.fillStyle,'#2b2233');ctx.fillStyle=lg(0,y,0,y+14,TH.far==='jungle'?'#6fd35c':'#7ad66a','#3fae4f');rr(x0,y-4,x1-x0,16,8,ctx.fillStyle,'#2b2233',2.5);}
 else if(p.kind==='block'){ctx.fillStyle=lg(x0,0,x1,0,'#8fa6ff','#5b6cff');ctx.fillRect(x0,y,x1-x0,GY-y+4);ctx.strokeStyle='#2b2233';ctx.lineWidth=3;ctx.strokeRect(x0,y,x1-x0,GY-y+4);ctx.fillStyle='rgba(255,255,255,.3)';ctx.fillRect(x0,y,x1-x0,8);
  ctx.strokeStyle='rgba(255,255,255,.25)';ctx.lineWidth=2;for(let yy=y+40;yy<GY;yy+=40){ctx.beginPath();ctx.moveTo(x0,yy);ctx.lineTo(x1,yy);ctx.stroke();}}
 else if(p.kind==='bridge'){ctx.fillStyle='#b98a5a';for(let x=x0;x<x1;x+=14)rr(x,y-2,11,9,2,'#c99a62','#5a3d22',1.5);ctx.strokeStyle='#5a3d22';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x0,y-30);ctx.quadraticCurveTo((x0+x1)/2,y-12,x1,y-30);ctx.stroke();}}
function drawMat(m){const a=sx(m.x0),b=sx(m.x1);rr(a,GY-18,b-a,20,8,lg(0,GY-18,0,GY,'#ff9ccc','#ff4f9a'),'#2b2233');rr(a+6,GY-26,b-a-12,12,6,'#ffd0e6','#2b2233',2);}
function hookIcon(x,y){ctx.fillStyle=lg(x-8,y-8,x+8,y+8,'#e6ecf5','#8794a8');ctx.strokeStyle='#2b2233';ctx.lineWidth=2;ctx.beginPath();ctx.arc(x,y,8,0,7);ctx.fill();ctx.stroke();ctx.beginPath();ctx.arc(x+6,y+8,6,Math.PI*0.2,Math.PI*1.1);ctx.stroke();}
let HQ=[];function gauge(...a){HQ.push(()=>gaugeD(...a));}function timer(...a){HQ.push(()=>timerD(...a));}
function gaugeD(F,Fm){const x=14,y=60;rr(x,y,236,58,12,'rgba(255,255,255,.95)','#2b2233');ctx.fillStyle='#2b2233';ctx.font='600 13px Mitr';ctx.fillText(`แรงดึงเชือก ${fx(F,1)} N`,x+10,y+20);
 const bw=200,f=Math.min(1,F/(Fm*1.25));rr(x+10,y+28,bw,16,8,'#eee',null);rr(x+10,y+28,Math.max(8,bw*f),16,8,lg(x,0,x+bw,0,'#4cd964','#ff3b30'),null);const fx0=x+10+bw/1.25;ctx.strokeStyle='#d6452d';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(fx0,y+24);ctx.lineTo(fx0,y+48);ctx.stroke();ctx.fillStyle='#d6452d';ctx.font='600 11px Mitr';ctx.fillText('ขาด',fx0+3,y+56);}
function timerD(t,extra=''){const x=14,y=60;rr(x,y,196,56,12,'rgba(255,255,255,.95)','#2b2233');ctx.fillStyle='#2b2233';ctx.font='500 12px Mitr';ctx.fillText('เวลาในเกม '+extra,x+12,y+18);ctx.font='600 22px Mitr,monospace';ctx.fillText(t.toFixed(2)+' s',x+12,y+46);}
function spriteRider(px,py,pose,alpha,phase,sc,main){let n;
 if(pose==='run')n=LANDT>0&&main?'land_0':'run_'+(Math.floor(phase*0.75)%6);
 else if(pose==='fly'){const v=main?RVY:0;n=v>1.2?'jump_1':v>-1.2?'jump_2':'jump_3';}
 else if(pose==='ouch')n='oops';else if(pose==='hang'||pose==='hold')n='cheer';
 else n=M.mode==='ask'&&main?'think':'idle';
 const im=IMG['r_'+n];if(!imgOk('r_'+n))return false;
 const k=0.58*sc/0.85,w=im.naturalWidth*k,h=im.naturalHeight*k;
 ctx.save();ctx.globalAlpha=alpha;ctx.drawImage(im,px-w/2,py+3-h,w,h);
 if(pose==='hold'&&ACT&&ACT.box!=null&&!(CP[M.cp]||{}).got){const by=py-198*k-26;rr(px-18,by,36,28,4,lg(0,by,0,by+28,'#ffe27a','#ffb800'),'#2b2233');ctx.fillStyle='#2b2233';ctx.font='700 12px Mitr';ctx.fillText(fx(ACT.box,1)+'kg',px-14,by+19);}
 ctx.restore();return true;}
function rider(px,py,pose,alpha=1,phase=0,sc=0.85,main=false){if(spriteRider(px,py,pose,alpha,phase,sc,main))return;ctx.save();ctx.globalAlpha=alpha;ctx.translate(px,py);ctx.scale(sc,sc);ctx.translate(0,-36);
 const sw=Math.sin(phase);ctx.lineCap='round';ctx.lineJoin='round';
 let l1,l2,a1,a2;if(pose==='run'){l1=sw*0.9;l2=-sw*0.9;a1=-sw*0.9;a2=sw*0.9}else if(pose==='fly'){l1=0.9;l2=-0.6;a1=-2.4;a2=-2.0}else if(pose==='ouch'){l1=1.3;l2=-1.2;a1=-2.8;a2=2.6}else if(pose==='hang'){l1=0.35;l2=-0.15;a1=-3.0;a2=-2.85}else if(pose==='hold'){l1=0.2;l2=-0.2;a1=-2.9;a2=-3.0}else{l1=0.25;l2=-0.25;a1=-0.3;a2=0.3}
 const leg=(a,col)=>{ctx.strokeStyle=col;ctx.lineWidth=9;ctx.beginPath();ctx.moveTo(0,10);ctx.lineTo(Math.sin(a)*24,10+Math.cos(a)*24);ctx.stroke();ctx.fillStyle=lg(0,0,0,10,'#ff8a5c','#e0442a');ctx.beginPath();ctx.ellipse(Math.sin(a)*24+4,10+Math.cos(a)*24+2,8,5,0,0,7);ctx.fill()};
 leg(l2,'#3a3150');rr(-31,-31,23,27,5,lg(0,-31,0,-4,'#ffe27a','#ffb800'),'#2b2233');ctx.fillStyle='#ff5a36';ctx.fillRect(-27,-21,15,4);
 rr(-12,-30,26,42,11,lg(-12,0,14,0,'#5ff2a0','#1fae64'),'#2b2233');ctx.fillStyle='rgba(255,255,255,.35)';rr(-8,-26,6,26,3,ctx.fillStyle);leg(l1,'#2b2233');
 const arm=a=>{ctx.strokeStyle='#2b2233';ctx.lineWidth=7;ctx.beginPath();ctx.moveTo(4,-20);ctx.lineTo(4+Math.sin(a)*20,-20+Math.cos(a)*20);ctx.stroke();ctx.fillStyle='#ffd2a8';ctx.beginPath();ctx.arc(4+Math.sin(a)*20,-20+Math.cos(a)*20,5,0,7);ctx.fill()};
 arm(a1);ctx.fillStyle=lg(0,-65,0,-31,'#ffe0c2','#ffbf8f');ctx.strokeStyle='#2b2233';ctx.lineWidth=3;ctx.beginPath();ctx.arc(4,-48,17,0,7);ctx.fill();ctx.stroke();
 ctx.fillStyle=lg(0,-70,0,-48,'#ff8a5c','#e0302a');ctx.beginPath();ctx.arc(4,-51,18,Math.PI*1.02,Math.PI*1.98);ctx.lineTo(24,-50);ctx.closePath();ctx.fill();ctx.stroke();ctx.fillStyle='rgba(255,255,255,.7)';rr(-6,-66,10,5,2,ctx.fillStyle);
 ctx.fillStyle='#2b2233';if(pose==='ouch'){ctx.font='700 14px Sarabun';ctx.fillText('x  x',2,-42)}else{ctx.beginPath();ctx.ellipse(12,-46,2.8,3.6,0,0,7);ctx.fill();ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(13,-47.5,1,0,7);ctx.fill();ctx.strokeStyle='#2b2233';ctx.beginPath();ctx.lineWidth=2;ctx.arc(11,-40,5,0.2,Math.PI-0.6);ctx.stroke();}
 ctx.fillStyle='rgba(255,120,140,.55)';ctx.beginPath();ctx.ellipse(18,-40,4,2.6,0,0,7);ctx.fill();arm(a2);
 if(pose==='hold'&&ACT&&ACT.box!=null&&!(CP[M.cp]||{}).got){rr(-14,-104,36,28,4,lg(0,-104,0,-76,'#ffe27a','#ffb800'),'#2b2233');ctx.fillStyle='#2b2233';ctx.font='700 12px Mitr';ctx.fillText(fx(ACT.box,1)+'kg',-10,-85);}
 ctx.restore();}
function carouselDraw(cp){const cx=sx(cp.cx),R=cp.R*S,top=sy(cp.bh+0.35),a=cp.spin||0;if(cx+R<-50||cx-R>W+50)return;
 ctx.fillStyle=lg(0,top,0,top+30,'#ffd1ec','#ff6fb5');ctx.beginPath();ctx.ellipse(cx,top+10,R,R*0.22+10,0,0,7);ctx.fill();ctx.strokeStyle='#2b2233';ctx.lineWidth=3;ctx.stroke();
 ctx.fillStyle=lg(0,top-10,0,top+12,'#fff6fb','#ffc4e3');ctx.beginPath();ctx.ellipse(cx,top,R,R*0.22,0,0,7);ctx.fill();ctx.stroke();
 ctx.fillStyle='#c77dff';ctx.fillRect(cx-6,top-150,12,150);ctx.strokeRect(cx-6,top-150,12,150);
 ctx.fillStyle=lg(0,top-200,0,top-140,'#ff9ad5','#c77dff');ctx.beginPath();ctx.moveTo(cx-R-10,top-140);ctx.lineTo(cx,top-205);ctx.lineTo(cx+R+10,top-140);ctx.closePath();ctx.fill();ctx.stroke();
 for(let i=0;i<6;i++){const th=a+i*Math.PI/3;const hx=cx+Math.cos(th)*R*0.8,hy=top+Math.sin(th)*R*0.22*0.8;const front=Math.sin(th)>0;ctx.globalAlpha=front?1:0.55;
  ctx.strokeStyle='#ffd23f';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(hx,top-140);ctx.lineTo(hx,hy);ctx.stroke();rr(hx-14,hy-38+Math.sin(a*3+i)*4,28,18,8,['#ffffff','#ffe27a','#9ee7ff'][i%3],'#2b2233',2);ctx.globalAlpha=1;}
 ctx.strokeStyle='#d6452d';ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(cx,top);ctx.lineTo(cx-R,top);ctx.stroke();tagT((cx-R+cx)/2-26,top+28,`r = ${fx(cp.R)} m`,'#d6452d');}
let TQ=null;function tagT(x,y,t,col){if(TQ){const T=ctx.getTransform();TQ.push(()=>{ctx.save();ctx.setTransform(T);tagD(x,y,t,col);ctx.restore();});return;}tagD(x,y,t,col);}
function tagD(x,y,t,col){ctx.font='700 15px Mitr,Sarabun';const w=ctx.measureText(t).width+14;rr(x,y-13,w,26,9,'#fff',col,2);ctx.fillStyle=col;ctx.fillText(t,x+7,y+6);}
function dimV(x,y0,y1,label,col='#7a5af5',left=false){const X=sx(x);ctx.strokeStyle=col;ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(X,sy(y0));ctx.lineTo(X,sy(y1));ctx.stroke();[y0,y1].forEach(y=>{ctx.beginPath();ctx.moveTo(X-7,sy(y));ctx.lineTo(X+7,sy(y));ctx.stroke()});ctx.font='700 15px Mitr,Sarabun';const tw=ctx.measureText(label).width+14;tagT(left?X-tw-8:X+8,(sy(y0)+sy(y1))/2,label,col);}
function dimH(x0,x1,y,label,col='#d6452d'){ctx.strokeStyle=col;ctx.lineWidth=2.5;ctx.setLineDash([6,5]);ctx.beginPath();ctx.moveTo(sx(x0),sy(y));ctx.lineTo(sx(x1),sy(y));ctx.stroke();ctx.setLineDash([]);[x0,x1].forEach(x=>{ctx.beginPath();ctx.moveTo(sx(x),sy(y)-7);ctx.lineTo(sx(x),sy(y)+7);ctx.stroke()});tagT((sx(x0)+sx(x1))/2-34,sy(y)-14,label,col);}
function cpStatic(cp,i){const active=i===M.cp&&(M.mode==='ask'||M.mode==='act');
 if(cp.kind==='proj'&&active){dimV(cp.E-0.2,cp.H1,cp.H2,`y = ${fx(cp.H1-cp.H2)} m`,'#7a5af5',true);dimH(cp.E,cp.E+cp.D,cp.H2+0.4,`x = ${fx(cp.D)} m`);}
 if(cp.kind==='mat'&&active){dimV(cp.E-0.2,cp.H,0,`y = ${fx(cp.H)} m`,'#7a5af5',true);tagT(sx(cp.E)+8,sy(cp.H)-100,`vx = ${fx(cp.v)} m/s`,'#7a5af5');}
 if(cp.kind==='hook'){const px=sx(cp.post);if(px>-40&&px<W+40){ctx.fillStyle=lg(px-8,0,px+8,0,'#c99a62','#8a5a2b');rr(px-8,sy(cp.bh+1.2),16,1.2*S,4,ctx.fillStyle,'#2b2233');ctx.fillStyle='#ffd23f';ctx.beginPath();ctx.arc(px,sy(cp.bh+1.2),9,0,7);ctx.fill();ctx.stroke();}
  if(active)tagT(sx(cp.E)-40,sy(cp.bh)+30,`m = ${fx(cp.m)} kg · r = ${fx(cp.r)} m`,'#7a5af5');}
 if(cp.kind==='carousel'){cp.spin=(cp.spin||0);if(!(ACT&&CP[M.cp]===cp))cp.spin+=1/60*2*Math.PI/cp.T;carouselDraw(cp);if(active)tagT(sx(cp.cx)-50,sy(cp.bh)-250+40,`T = ${fx(cp.T)} s/รอบ`,'#7a5af5');}
 if(cp.kind==='swing'||cp.kind==='boat'){let px,py;const La=cp.kind==='swing'?cp.L:(ACT&&ACT.pivot&&CP[M.cp]===cp?ACT.pivot[0]-cp.E:1.6)*2;px=cp.E+La/2;py=cp.pf+1+La*Math.cos(Math.PI/6);
  if(cp.kind==='swing'){const X=sx(px),Y=sy(py);if(X>-200&&X<W+200){ctx.fillStyle=lg(0,0,0,GY,'#9a6b3f','#6b4a2b');rr(X+70,Y-30,26,GY-Y+30,8,ctx.fillStyle,'#2b2233');ctx.strokeStyle='#6b4a2b';ctx.lineWidth=12;ctx.beginPath();ctx.moveTo(X+83,Y-10);ctx.lineTo(X-12,Y);ctx.stroke();ctx.fillStyle=lg(0,Y-120,0,Y,'#8af0a0','#2fa866');ctx.beginPath();ctx.ellipse(X+83,Y-50,110,55,0,0,7);ctx.fill();ctx.strokeStyle='#2b2233';ctx.lineWidth=3;ctx.stroke();
   if(!(ACT&&CP[M.cp]===cp)){ctx.strokeStyle='#6b4a2b';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(X,Y);ctx.lineTo(sx(cp.E),sy(cp.pf+1));ctx.stroke();}}
   if(active)tagT(sx(px)-60,sy(py)+40,`L = ${fx(cp.L)} m`,'#7a5af5');}
  else{const X=sx(cp.E-0.3);if(X>-200&&X<W+200){const ph=(ACT&&CP[M.cp]===cp)?py:cp.pf+1+1.6*Math.cos(Math.PI/6)*2;ctx.fillStyle=lg(X,0,X+16,0,'#ffd23f','#e0a100');rr(X-8,sy(ph+0.4),16,GY-sy(ph+0.4),4,ctx.fillStyle,'#2b2233');
   const ax1=(ACT&&CP[M.cp]===cp)?sx(px):X+120;rr(X-8,sy(ph+0.4),ax1-X+30,14,4,'#ffd23f','#2b2233');
   if(active&&M.mode==='ask')tagT(X+30,sy(ph+0.4)+40,'ปรับความยาวเชือกได้','#7a5af5');}
   const bx=cp.boatX!=null?cp.boatX:cp.E+30;const B=sx(bx);if(B>-120&&B<W+120){ctx.fillStyle=lg(0,GY-30,0,GY+8,'#ff8a5c','#d64535');ctx.beginPath();ctx.moveTo(B-55,GY-26);ctx.lineTo(B+55,GY-26);ctx.lineTo(B+38,GY+8);ctx.lineTo(B-38,GY+8);ctx.closePath();ctx.fill();ctx.strokeStyle='#2b2233';ctx.lineWidth=3;ctx.stroke();rr(B-24,GY-52,30,26,4,lg(0,GY-52,0,GY-26,'#ffe27a','#ffb800'),'#2b2233',2);}
   if(active)tagT(sx(cp.E)+10,sy(cp.pf)+44,`เรือมาถึงที่ t = ${fx(cp.t)} s`,'#d6452d');}}
 if(cp.kind==='spring'||cp.kind==='drone'){const X=sx(cp.E);if(X>-80&&X<W+80){const pad=cp.pad!=null?cp.pad:cp.base+(cp.kind==='spring'?0.55-0.35:0.45-0.3);const b=sy(cp.base);
   ctx.strokeStyle='#5b6cff';ctx.lineWidth=4;ctx.beginPath();const n=8;for(let i=0;i<=n;i++){const yy=b+(sy(pad)-b)*i/n;ctx.lineTo(X+(i%2?-18:18)*(i>0&&i<n?1:0),yy);}ctx.stroke();
   rr(X-34,sy(pad)-2,68,12,5,lg(0,sy(pad),0,sy(pad)+12,'#ff9ccc','#ff4f9a'),'#2b2233');rr(X-30,b-6,60,8,3,'#6a7697','#2b2233',2);}
  if(cp.kind==='spring'&&active)tagT(sx(cp.E)-120,sy(1.4),`m = ${cp.m} kg · k = ${cp.k} N/m`,'#7a5af5');
  if(cp.kind==='drone'){const dx=sx(cp.droneX!=null?cp.droneX:cp.E-6),dy=sy(cp.base+0.45+0.3+1.95);if(dx>-80&&dx<W+80){ctx.strokeStyle='#2b2233';ctx.lineWidth=3;rr(dx-30,dy-8,60,16,8,lg(0,dy-8,0,dy+8,'#9ee7ff','#4fb3ff'),'#2b2233');[-30,30].forEach(o=>{ctx.beginPath();ctx.moveTo(dx+o,dy-8);ctx.lineTo(dx+o,dy-16);ctx.stroke();ctx.beginPath();ctx.ellipse(dx+o,dy-17,18*Math.abs(Math.sin(M.anim)),3,0,0,7);ctx.stroke();});
    ctx.beginPath();ctx.moveTo(dx,dy+8);ctx.lineTo(dx,dy+22);ctx.stroke();if(cp.got)rr(dx-18,dy+22,36,28,4,lg(0,dy+22,0,dy+50,'#ffe27a','#ffb800'),'#2b2233');}
   if(active)tagT(sx(cp.E)-140,sy(cp.base+1.2),`m = ${cp.m} kg · k = ${cp.k} N/m`,'#7a5af5');}}}
let last=performance.now();
function frame(now){const dt=Math.min(.04,(now-last)/1000);last=now;const y0=M.y;if(L)step(dt);if(dt>0)RVY=RVY*0.5+0.5*(M.y-y0)/dt;LANDT=Math.max(0,LANDT-dt);draw();jumpBtn();requestAnimationFrame(frame);}
let JB=null;function jumpBtn(){const on=!!L&&M.mode==='run';if(on!==JB){JB=on;const b=$('bjump');if(b)b.classList.toggle('on',on);}}
function draw(){ctx.setTransform(cv.width/W,0,0,cv.height/H,0,0);sky();ctx.save();ctx.translate(0,H*(1-Z));ctx.scale(Z,Z);groundDraw();if(!L){ctx.restore();return;}
 PL.forEach(plat);TQ=[];CP.forEach(cpStatic);const tq=TQ;TQ=null;
 HU.forEach(h=>{const x=sx(h.x);if(x<-30||x>W+30)return;if(imgOk('crate')){const im=IMG.crate,w=36,hh=w*im.naturalHeight/im.naturalWidth;ctx.globalAlpha=h.hit?0.45:1;ctx.drawImage(im,x-w/2,sy(h.base)+2-hh,w,hh);ctx.globalAlpha=1;return;}rr(x-15,sy(h.base+0.32),30,0.32*S,5,lg(0,sy(h.base+0.32),0,sy(h.base),h.hit?'#ccc':'#ffcf7a',h.hit?'#999':'#d98a2b'),'#2b2233');ctx.strokeStyle='rgba(43,34,51,.6)';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x-15,sy(h.base+0.16));ctx.lineTo(x+15,sy(h.base+0.16));ctx.stroke();});
 CO.forEach(c=>{if(c.got)return;const x=sx(c.x);if(x<-20||x>W+20)return;const cn='coin_'+((Math.floor(M.anim*0.35+c.x*3)%4+4)%4);if(imgOk(cn)){const y=sy(c.y),gg=ctx.createRadialGradient(x,y,2,x,y,24);gg.addColorStop(0,'rgba(255,236,140,.75)');gg.addColorStop(1,'rgba(255,236,140,0)');ctx.fillStyle=gg;ctx.fillRect(x-24,y-24,48,48);const im=IMG[cn],k=0.7;ctx.drawImage(im,x-im.naturalWidth*k/2,y-im.naturalHeight*k/2,im.naturalWidth*k,im.naturalHeight*k);return;}const w=Math.abs(Math.cos(M.anim*0.25+c.x))*10+2;const g=ctx.createRadialGradient(x-3,sy(c.y)-4,1,x,sy(c.y),12);g.addColorStop(0,'#fff6b0');g.addColorStop(1,'#ffb800');ctx.fillStyle=g;ctx.strokeStyle='#b8860b';ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(x,sy(c.y),w,12,0,0,7);ctx.fill();ctx.stroke();});
 const fp=PL.filter(p=>p.run&&FLAG>=p.x0&&FLAG<=p.x1).reduce((a,p)=>Math.max(a,p.h),0);const fx0=sx(FLAG);if(fx0<W+60&&fx0>-60){ctx.fillStyle='#2b2233';ctx.fillRect(fx0,sy(fp)-120,5,120);ctx.fillStyle=lg(fx0,0,fx0+60,0,'#ff5a7a','#ffd23f');ctx.beginPath();ctx.moveTo(fx0+5,sy(fp)-120);ctx.lineTo(fx0+64,sy(fp)-100);ctx.lineTo(fx0+5,sy(fp)-80);ctx.fill();ctx.strokeStyle='#2b2233';ctx.lineWidth=2;ctx.stroke();}
 if(ACT&&ACT.draw)ACT.draw();
 let pose=ACT&&ACT.pose?ACT.pose():M.mode==='ask'||M.mode==='act'?'stand':(M.vy!==0?'fly':'run');if(pose==='stand'&&M.mode==='act'&&Math.abs(RVY)>0.6)pose='fly';
 const isFly=pose==='fly';if(WASFLY&&!isFly&&pose==='run')LANDT=0.12;WASFLY=isFly;
 {const sup=support(M.x,M.y),gh=M.y-sup;if(sup>-50&&gh<3){const a=Math.max(0,0.32-gh*0.12),r=34*Math.max(0.45,1-gh*0.25);ctx.fillStyle=`rgba(40,20,50,${a})`;ctx.beginPath();ctx.ellipse(sx(M.x),sy(sup)+2,r,r*0.24,0,0,7);ctx.fill();}}
 rider(sx(M.x),sy(M.y),pose,1,M.anim,0.85,true);
 tq.forEach(f=>f());
 M.parts.forEach(p=>{ctx.fillStyle=p.c;ctx.globalAlpha=Math.min(1,p.l*2);ctx.beginPath();ctx.arc(p.x,p.y,4,0,7);ctx.fill();ctx.globalAlpha=1});
 ctx.restore();{const vg=ctx.createRadialGradient(W/2,H*0.55,H*0.45,W/2,H*0.55,H*1.05);vg.addColorStop(0,'rgba(30,20,50,0)');vg.addColorStop(1,'rgba(30,20,50,.38)');ctx.fillStyle=vg;ctx.fillRect(0,0,W,H);}HQ.forEach(f=>f());HQ=[];
 if(false&&M.mode==='ask'){ctx.font='600 20px Mitr,Sarabun';const t='คำนวณแล้วกรอกคำตอบทางขวา →';const w=ctx.measureText(t).width;rr(W/2-w/2-16,14,w+32,42,21,lg(0,14,0,56,'#ffffff','#ffe9f3'),'#2b2233');ctx.fillStyle='#ff4f7a';ctx.fillText(t,W/2-w/2,42);}
 if(M.msgT>0){ctx.font='600 38px Mitr,Sarabun';ctx.lineWidth=7;ctx.strokeStyle='#2b2233';ctx.lineJoin='round';const w=ctx.measureText(M.msg).width,cx=W*Z/2;ctx.strokeText(M.msg,cx-w/2,150);ctx.fillStyle=lg(0,120,0,155,'#fff6b0','#ffb800');ctx.fillText(M.msg,cx-w/2,150);}
}
window.__g={M,get CP(){return CP},get PL(){return PL},startLevel,showMap,get ACT(){return ACT}};
layout();setTimeout(layout,300);if(!U.id)intro();else{showMap();flushLog();refreshProgress();}
requestAnimationFrame(frame);
