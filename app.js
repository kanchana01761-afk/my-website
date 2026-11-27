const SH=['▲','◆','●','■'],$=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
let mem={};
const ld=(k,d)=>{try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return mem[k]??d}};
const sv=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){mem[k]=v}};
const READY=typeof SUPABASE_URL!=='undefined'&&!/YOUR/.test(SUPABASE_URL+SUPABASE_KEY);
let sb=null,INITERR='';
if(READY){try{
  if(!window.supabase)throw new Error('โหลดไลบรารี Supabase ไม่สำเร็จ (ตรวจอินเทอร์เน็ต หรือเครือข่ายบล็อก cdn.jsdelivr.net)');
  sb=window.supabase.createClient(String(SUPABASE_URL).trim(),String(SUPABASE_KEY).trim());
}catch(e){INITERR=(e&&e.message)||String(e)}}
function showErr(m){const a=document.querySelector('#app');if(a)a.innerHTML='<div class="center"><div class="card auth"><h1>เกิดข้อผิดพลาด</h1><p style="word-break:break-word">'+esc(m)+'</p><button class="btn" onclick="location.reload()">ลองใหม่</button></div></div>'}
let me=null,quizzes=[];
let mode='register',cur=null,si=0,hostPin=ld('qr_host',null),P=null,tm=null;
(()=>{if(document.getElementById('qr-reorder-css'))return;const st=document.createElement('style');st.id='qr-reorder-css';
st.textContent='.slide{position:relative;cursor:grab;user-select:none;-webkit-user-select:none}.slide:active{cursor:grabbing}.slide .gr{position:absolute;right:8px;top:6px;color:var(--mut);font-size:14px}.slide.dragging{opacity:.4}.slide.dro-up{box-shadow:0 -4px 0 var(--pri2)}.slide.dro-dn{box-shadow:0 4px 0 var(--pri2)}';document.head.appendChild(st)})();
const isDir=m=>!!m&&m.role=='director'&&m.status=='approved';
const isAdm=m=>!!m&&(m.role=='director'||m.role=='admin')&&m.status=='approved'; /* ผอ. และแอดมิน เข้าหน้าจัดการระบบได้ */
async function loadMe(){const{data}=await sb.auth.getSession();const u=data.session&&data.session.user;
  if(!u){me=null;return}
  const md=u.user_metadata||{};
  me={id:u.id,em:u.email,n:md.name||u.email,av:md.avatar||'🐰',img:md.avatar_url||null,role:'teacher',status:'approved',pos:''};
  const p=await sb.from('profiles').select('role,position,status').eq('id',u.id).maybeSingle();
  if(!p.error){if(p.data){me.role=p.data.role;me.status=p.data.status;me.pos=p.data.position||''}else me.status='pending'}}
const avHtml=m=>m.img?`<img class="avimg" src="${esc(m.img)}" alt="">`:esc(m.av);
const errTh=m=>/already registered/i.test(m)?'อีเมลนี้ถูกใช้แล้ว เข้าสู่ระบบแทน':/invalid login/i.test(m)?'อีเมลหรือรหัสผ่านไม่ถูกต้อง':/rate limit/i.test(m)?'ลองบ่อยเกินไป รอสักครู่แล้วลองใหม่':/same.*password|different from the old/i.test(m)?'รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสเดิม':/reauth|recent/i.test(m)?'เพื่อความปลอดภัย กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่ก่อนเปลี่ยนรหัสผ่าน':'เกิดข้อผิดพลาด: '+m;
const np=p=>p>=200?200:p>0?100:0; /* รองรับข้อมูลเก่าที่เก็บเป็น 1000/2000 */
const newQ=(ty)=>ty=='tf'?{ty:'tf',q:'',a:['ถูก','ผิด'],c:0,t:20,p:100}:{ty:'mc',q:'',a:['','','',''],c:0,t:20,p:100};
const shp=(x,i)=>x.ty=='tf'?[{s:'◆',k:1},{s:'▲',k:0}][i]:{s:SH[i],k:i};
const go=h=>{location.href=h};
const isT=u=>!!u;
function toast(m){const t=$('#toast');t.innerHTML='<div class="toast">'+esc(m)+'</div>';setTimeout(()=>t.innerHTML='',2200)}
function nav(on){const t=isT(me);
  return `<nav><a class="logo" href="${t?'create':'join'}.html"><span class="brand">My Space School</span></a>
<a class="t ${on=='join'?'on':''}" href="join.html">เข้าร่วม</a>
${me?`${t?`<a class="t ${on=='create'||on=='editor'?'on':''}" href="create.html">สร้าง</a>`:''}${isAdm(me)?`<a class="t ${on=='admin'?'on':''}" href="admin.html">⚙️ จัดการระบบ</a>`:''}<a class="t ${on=='profile'?'on':''}" href="profile.html" title="แก้ไขโปรไฟล์${me.pos?' · '+esc(me.pos):''}">${avHtml(me)} ${esc(me.n)}${isDir(me)?' <span class="rk">ผอ.</span>':isAdm(me)?' <span class="rk">แอดมิน</span>':''}</a><a class="t" href="register.html" id="out">ออกจากระบบ</a>`:`<a class="t ${on=='register'?'on':''}" href="register.html">สำหรับครู</a>`}</nav>`}

/* 1. register / login */
function vRegister(){
  const reg=mode=='register';
  $('#app').innerHTML=nav('register')+`<div class="center"><div class="card auth"><h1>${reg?'ลงทะเบียนครู':'เข้าสู่ระบบครู'}</h1>
  <form id="f">${reg?'<label for="n">ชื่อที่แสดง</label><input id="n" autocomplete="name">':''}
  <label for="e">อีเมล</label><input id="e" type="email" autocomplete="email">
  <label for="p">รหัสผ่าน</label><input id="p" type="password" autocomplete="${reg?'new-password':'current-password'}">
  <div class="err" id="er"></div><button class="btn" style="width:100%;margin-top:8px">${reg?'ลงทะเบียน':'เข้าสู่ระบบ'}</button></form>${reg?'':'<p style="text-align:center;margin:10px 0 0"><button class="swap" id="fg" type="button">ลืมรหัสผ่าน?</button></p>'}${reg?'<p style="color:var(--mut);font-size:13px;margin:8px 0 0">บัญชีครูใหม่ต้องรอผู้อำนวยการอนุมัติก่อนเริ่มใช้งาน</p>':''}
  <p style="text-align:center">${reg?'มีบัญชีแล้ว?':'ยังไม่มีบัญชี?'} <button class="swap" id="sw">${reg?'เข้าสู่ระบบ':'ลงทะเบียน'}</button></p></div></div>`;
  $('#sw').onclick=()=>{mode=reg?'login':'register';vRegister()};
  if($('#fg'))$('#fg').onclick=async()=>{const em=$('#e').value.trim().toLowerCase(),er=$('#er');if(!/^\S+@\S+\.\S+$/.test(em))return er.textContent='กรอกอีเมลของคุณในช่องด้านบนก่อน';const e2=await sendReset(em);er.textContent=e2?'ส่งลิงก์ไม่สำเร็จ: '+e2.message:'ส่งลิงก์ตั้งรหัสผ่านใหม่ไปที่อีเมลแล้ว (ตรวจกล่องจดหมายและสแปม)'};
  $('#f').onsubmit=async e=>{e.preventDefault();const em=$('#e').value.trim().toLowerCase(),pw=$('#p').value,er=$('#er');er.textContent='';
    if(!/^\S+@\S+\.\S+$/.test(em))return er.textContent='กรอกอีเมลให้ถูกต้อง';
    if(pw.length<6)return er.textContent='รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร';
    if(reg){const n=$('#n').value.trim();if(!n)return er.textContent='กรอกชื่อที่แสดง';
      const{data,error}=await sb.auth.signUp({email:em,password:pw,options:{data:{name:n}}});
      if(error)return er.textContent=errTh(error.message);
      if(!data.session)return er.textContent='ลงทะเบียนแล้ว กรุณายืนยันอีเมลก่อนเข้าสู่ระบบ'}
    else{const{error}=await sb.auth.signInWithPassword({email:em,password:pw});if(error)return er.textContent=errTh(error.message)}
    go('create.html')};
}

/* บอร์ดงาน: แจ้ง / To-Do / Doing / Done */
const BCOL=[['report','📣 แจ้ง','#d02a7e'],['todo','To-Do','#b8860b'],['doing','Doing','#2f6fd0'],['done','Done','#2a9d5c']];
async function vBoard(){
  $('#app').innerHTML=nav('create')+'<main><p style="color:var(--mut)">กำลังโหลด...</p></main>';
  const r=await sb.rpc('board_list');
  if(r.error||!r.data){$('#app').innerHTML=nav('create')+'<main><div class="card"><h2 style="margin-top:0">ยังใช้บอร์ดงานไม่ได้</h2><p>ต้องรัน schema.sql ใหม่ใน Supabase ก่อน (ดู SETUP.md)</p><a class="btn gh" href="create.html" style="text-decoration:none">← กลับ</a></div></main>';return}
  const cards=r.data.cards||[];
  const kc=(c,i)=>`<div class="kc" draggable="true" data-id="${c.id}" style="border-left-color:${BCOL[i][2]}"><b>${esc(c.title)}</b>${c.detail?`<div class="kd">${esc(c.detail)}</div>`:''}<div class="km">${esc(c.author)} · ${new Date(c.created).toLocaleDateString('th-TH',{day:'numeric',month:'short'})}</div>
    <div class="ka noprint"><button data-mv="${c.id}" data-to="${i>0?BCOL[i-1][0]:''}" ${i>0?'':'disabled'} aria-label="ย้ายไป ${BCOL[Math.max(i-1,0)][1]}" title="ย้ายไปซ้าย">◀</button><button data-mv="${c.id}" data-to="${i<BCOL.length-1?BCOL[i+1][0]:''}" ${i<BCOL.length-1?'':'disabled'} aria-label="ย้ายไป ${BCOL[Math.min(i+1,BCOL.length-1)][1]}" title="ย้ายไปขวา">▶</button>${c.can_del?`<button class="ke" data-be="${c.id}" aria-label="แก้ไขการ์ด ${esc(c.title)}" title="แก้ไข">✏️</button><button class="kx" data-bd="${c.id}" aria-label="ลบการ์ด ${esc(c.title)}" title="ลบ">✕</button>`:''}</div></div>`;
  $('#app').innerHTML=nav('create')+`<main><div class="noprint" style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:8px"><a class="btn gh" href="create.html" style="text-decoration:none">← กลับ</a><h1 style="margin:0">บอร์ดงาน</h1><button class="btn" id="kadd" style="margin-left:auto">+ แจ้งงาน / ปัญหา</button></div>
  <div class="kb">${BCOL.map((c,i)=>{const L=cards.filter(x=>x.status==c[0]);return `<div class="kcol" data-col="${c[0]}"><div class="kh" style="color:${c[2]}">${c[1]} <i>${L.length}</i></div>${L.map(x=>kc(x,i)).join('')||'<small style="color:var(--mut)">ว่าง</small>'}</div>`}).join('')}</div></main>`;
  const mv=async(id,to)=>{const x=await sb.rpc('board_move',{p_id:id,p_status:to});if(x.error)return toast('ย้ายไม่สำเร็จ: '+x.error.message);vBoard()};
  document.querySelectorAll('[data-mv]').forEach(b=>b.onclick=()=>b.dataset.to&&mv(b.dataset.mv,b.dataset.to));
  document.querySelectorAll('[data-bd]').forEach(b=>b.onclick=async()=>{if(!confirm('ลบการ์ดนี้?'))return;b.disabled=true;
    const x=await sb.rpc('board_delete',{p_id:b.dataset.bd});if(x.error){b.disabled=false;return toast('ลบไม่สำเร็จ: '+x.error.message)}vBoard()});
  let dragId=null;
  document.querySelectorAll('.kc').forEach(k=>{k.ondragstart=e=>{dragId=k.dataset.id;k.classList.add('drag');e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',dragId)};k.ondragend=()=>k.classList.remove('drag')});
  document.querySelectorAll('.kcol').forEach(c=>{c.ondragover=e=>{e.preventDefault();c.classList.add('over')};c.ondragleave=()=>c.classList.remove('over');
    c.ondrop=e=>{e.preventDefault();c.classList.remove('over');const id=dragId||e.dataTransfer.getData('text/plain'),cd=cards.find(x=>x.id==id);dragId=null;if(cd&&cd.status!=c.dataset.col)mv(id,c.dataset.col)}});
  const bdlg=c=>{const{q,close}=schDialog(`<h2 style="margin-top:0">${c?'แก้ไขการ์ด':'แจ้งงาน / ปัญหา'}</h2>
    <label for="bti">หัวข้อ</label><input id="bti" maxlength="80" value="${c?esc(c.title):''}" placeholder="เช่น โปรเจกเตอร์ห้อง 2 เปิดไม่ติด">
    <label for="bdt">รายละเอียด (ไม่บังคับ)</label><textarea id="bdt" rows="4" maxlength="500">${c?esc(c.detail):''}</textarea>
    <div class="err" id="er"></div><div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn gh" id="bcx">ยกเลิก</button><button class="btn" id="bsv">${c?'บันทึก':'แจ้ง'}</button></div>`);
    q('#bcx').onclick=close;q('#bti').focus();
    q('#bsv').onclick=async()=>{const t=q('#bti').value.trim(),er=q('#er');er.textContent='';if(!t)return er.textContent='กรอกหัวข้อ';
      const b=q('#bsv');b.disabled=true;const x=await(c?sb.rpc('board_update',{p_id:c.id,p_title:t,p_detail:q('#bdt').value}):sb.rpc('board_add',{p_title:t,p_detail:q('#bdt').value}));
      if(x.error){b.disabled=false;return er.textContent='ไม่สำเร็จ: '+x.error.message}close();vBoard()}};
  $('#kadd').onclick=()=>bdlg(null);
  document.querySelectorAll('[data-be]').forEach(b=>b.onclick=()=>bdlg(cards.find(x=>x.id==b.dataset.be)));
}

/* 2. create dashboard */
async function vCreate(){
  $('#app').innerHTML=nav('create')+'<main><p style="color:var(--mut)">กำลังโหลด...</p></main>';
  const{data,error}=await sb.from('quizzes').select('id,title,questions').order('created_at',{ascending:false});
  if(error)toast('โหลดข้อมูลไม่สำเร็จ: '+error.message);
  quizzes=(data||[]).map(r=>({id:r.id,title:r.title,qs:r.questions||[]}));
  const mine=quizzes;
  let courses=[],cok=false;{const r=await sb.from('courses').select('id,code,title,items,published').order('created_at',{ascending:false});if(!r.error){courses=r.data||[];cok=true}}
  const inC=q=>courses.filter(c=>(c.items||[]).some(i=>i.t=='quiz'&&i.id==q.id));
  let pc=0;if(isAdm(me)){const r=await sb.rpc('admin_list_users');pc=((r.data)||[]).filter(u=>u.status=='pending').length}
  let td=null;{const r=await sb.rpc('schedule_board');if(!r.error&&r.data){td=(r.data.days||[]).find(x=>x.day==(new Date().getDay()||7))||null;if(td&&(td.rest||(!td.subject&&!td.bookings.length)))td=null}}
  let ann=[];{const r=await sb.from('announcements').select('title,body').eq('active',true).in('audience',['all','teachers']).order('created_at',{ascending:false}).limit(3);if(!r.error)ann=r.data||[]}
  $('#app').innerHTML=nav('create')+`<main><h1>สวัสดี ${esc(me.n)} สร้างอะไรดี?</h1>${ann.map(a=>`<div class="card" style="margin-bottom:12px;border-color:var(--gold)">📢 <b>${esc(a.title)}</b>${a.body?`<div style="white-space:pre-wrap;color:var(--mut);margin-top:4px">${esc(a.body)}</div>`:''}</div>`).join('')}
  ${pc?`<div class="card" style="margin-bottom:20px;border-color:var(--gold)">🔔 มีครูรออนุมัติ <b>${pc}</b> คน <a href="admin.html" style="font-weight:700">ไปจัดการ</a></div>`:''}
  ${td?`<div class="card" style="margin-bottom:20px"><b>🗓️ วันนี้สอน</b> <a href="schedule.html" style="font-size:14px;margin-left:8px">ดูตารางทั้งหมด</a><div class="ci" style="margin-top:8px;flex-wrap:wrap"><b style="font-size:18px">${esc(td.subject||'ตารางสอน')}</b><span style="color:var(--mut)">${td.start}–${td.end} น.</span></div>${td.bookings.length?td.bookings.map(b=>`<div class="ci"><b style="min-width:110px">${b.start}–${b.end}</b><span style="font-size:22px">${esc(b.emoji)}</span><span>${esc(b.name)}${b.role?`<span style="font-size:11px;font-weight:700;background:#ede4ff;color:#5b2fb0;border-radius:8px;padding:1px 6px;margin-left:4px">ครูผู้ช่วย</span>`:''}</span></div>`).join(''):'<small style="color:var(--mut)">ยังไม่มีครูลงชื่อ</small>'}</div>`:''}
  <div class="types"><button class="type" id="nk"><span class="ico">🎯</span><div><b>คำถาม</b><span>บทเรียนเชิงโต้ตอบสั้นๆ พร้อมโพลและควิซ</span></div></button>
  <button class="type" id="nm"><span class="ico">📎</span><div><b>อัปโหลดไฟล์สอน</b><span>อัปสไลด์ เอกสาร ไว้ใช้สอน</span></div></button>
  <button class="type" id="nco"><span class="ico">🎓</span><div><b>คอร์ส</b><span>รวมไฟล์สอนกับควิซเป็นบทเรียน</span></div></button>
  <button class="type" id="nsc"><span class="ico">🗓️</span><div><b>ตารางสอน</b><span>จัดคาบสอนประจำสัปดาห์</span></div></button>
  <button class="type" id="nex"><span class="ico">📝</span><div><b>แบบฝึกหัด</b><span>คลังแบบฝึกหัดของโรงเรียน เปิดใช้และพิมพ์ได้</span></div></button>
<button class="type" id="nbd"><span class="ico">📋</span><div><b>บอร์ดงาน</b><span>แจ้งปัญหาและติดตามงาน</span></div></button>
  <button class="type" id="nsr"><span class="ico">📊</span><div><b>คะแนน</b><span>ดูผลคะแนนย้อนหลัง โหลดเป็น CSV</span></div></button></div>
  ${hostPin?`<div class="card" style="text-align:center;margin-bottom:20px"><div>ให้นักเรียนเข้าที่หน้า “เข้าร่วม” แล้วกรอกรหัส</div><div class="pin">${hostPin}</div><div id="lb" class="lb"></div><a class="btn gh" href="scores.html?pin=${hostPin}" style="text-decoration:none">ดูคะแนนละเอียด</a> <button class="btn gh" id="cp">ปิดห้อง</button></div>`:''}
  <div class="card"><h2 style="margin-top:0">คำถามของฉัน</h2>${mine.length?mine.map(q=>`<div class="row"><div><b>${esc(q.title||'ไม่มีชื่อ')}</b><div style="color:var(--mut);font-size:14px">${q.qs.length} คำถาม${inC(q).map(c=>` · <a href="#" data-oc="${c.id}" style="color:var(--pri2);font-weight:600">🎓 ${esc(c.title)}</a>`).join('')}</div></div>
  <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-s="${q.id}">เริ่มเกม</button><button class="btn gh" data-e="${q.id}">แก้ไข</button>${cok?`<button class="btn gh" data-ac="${q.id}">+ เข้าคอร์ส</button>`:''}<button class="btn gh" data-d="${q.id}">ลบ</button></div></div>`).join(''):'<p style="color:var(--mut)">ยังไม่มีคำถาม กดปุ่ม “คำถาม” ด้านบนเพื่อสร้างอันแรก</p>'}</div></main>`;
  $('#nk').onclick=()=>{cur={id:null,title:'',qs:[newQ()]};si=0;sv('qr_cur',cur);go('editor.html')};
  $('#nm').onclick=()=>go('files.html');
  $('#nco').onclick=()=>go('courses.html');
  $('#nsc').onclick=()=>go('schedule.html');
  $('#nbd').onclick=()=>go('board.html');
  $('#nex').onclick=()=>go('exercises.html');
  $('#nsr').onclick=()=>go('scores.html');
  if($('#cp'))$('#cp').onclick=async()=>{const{error}=await sb.from('rooms').update({closed_at:new Date().toISOString()}).eq('pin',hostPin);if(error)return toast('ปิดห้องไม่สำเร็จ: '+error.message+' (ต้องรัน schema.sql ใหม่)');hostPin=null;sv('qr_host',null);toast('ปิดห้องแล้ว ดูคะแนนได้ที่เมนู 📊 คะแนน');vCreate()};
  document.querySelectorAll('[data-e]').forEach(b=>b.onclick=()=>{cur=JSON.parse(JSON.stringify(quizzes.find(q=>q.id==b.dataset.e)));si=0;sv('qr_cur',cur);go('editor.html')});
  document.querySelectorAll('[data-oc]').forEach(b=>b.onclick=e=>{e.preventDefault();ce=JSON.parse(JSON.stringify(courses.find(c=>c.id==b.dataset.oc)));vCourseEdit()});
  document.querySelectorAll('[data-ac]').forEach(b=>b.onclick=()=>addToCourse(quizzes.find(q=>q.id==b.dataset.ac),courses));
  document.querySelectorAll('[data-d]').forEach(b=>b.onclick=async()=>{if(confirm('ลบคำถามนี้?')){const{error}=await sb.from('quizzes').delete().eq('id',b.dataset.d);if(error)return toast('ลบไม่สำเร็จ: '+error.message);vCreate()}});
  document.querySelectorAll('[data-s]').forEach(b=>b.onclick=async()=>{const q=quizzes.find(q=>q.id==b.dataset.s);let pin,error;
    for(let t=0;t<5;t++){pin=String(Math.floor(100000+Math.random()*900000));
      ({error}=await sb.from('rooms').insert({pin,quiz_id:q.id,title:q.title,questions:q.qs}));
      if(!error||error.code!='23505')break}
    if(error)return toast('สร้างห้องไม่สำเร็จ: '+error.message);
    hostPin=pin;sv('qr_host',pin);vCreate()});
  pollLB();
}
function addToCourse(qz,courses){
  const{q,close}=schDialog(`<h2 style="margin-top:0">เพิ่ม “${esc(qz.title||'ไม่มีชื่อ')}” เข้าคอร์ส</h2>
  <label for="ac">เลือกคอร์ส</label><select id="ac">${courses.map(c=>`<option value="${c.id}">${esc(c.title)}${(c.items||[]).some(i=>i.t=='quiz'&&i.id==qz.id)?' (มีอยู่แล้ว)':''}</option>`).join('')}<option value="__n" ${courses.length?'':'selected'}>➕ สร้างคอร์สใหม่</option></select>
  <div id="acw" style="display:none"><label for="acn">ชื่อคอร์สใหม่</label><input id="acn" maxlength="80" placeholder="เช่น กฎหมายน่ารู้ ม.1" value="${esc(qz.title||'')}"></div>
  <div class="err" id="er"></div><div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn gh" id="acx">ยกเลิก</button><button class="btn" id="acs">เพิ่ม</button></div>`);
  const sel=q('#ac'),sync=()=>{q('#acw').style.display=sel.value=='__n'?'block':'none'};sel.onchange=()=>{sync();if(sel.value=='__n')q('#acn').focus()};sync();
  q('#acx').onclick=close;
  q('#acs').onclick=async()=>{const er=q('#er'),b=q('#acs'),it={t:'quiz',id:qz.id,n:qz.title||'ไม่มีชื่อ'};er.textContent='';
    let err;
    if(sel.value=='__n'){const title=q('#acn').value.trim();if(!title)return er.textContent='ตั้งชื่อคอร์สก่อน';b.disabled=true;
      for(let t=0;t<5;t++){const code=String(Math.floor(100000+Math.random()*900000));err=(await sb.from('courses').insert({title,items:[it],published:true,code})).error;if(!err||err.code!='23505')break}}
    else{const c=courses.find(x=>x.id==sel.value);if((c.items||[]).some(i=>i.t=='quiz'&&i.id==qz.id))return er.textContent='ควิซนี้อยู่ในคอร์สนี้แล้ว';b.disabled=true;
      err=(await sb.from('courses').update({items:[...(c.items||[]),it],updated_at:new Date().toISOString()}).eq('id',c.id)).error}
    if(err){b.disabled=false;return er.textContent='ไม่สำเร็จ: '+err.message}
    close();toast('เพิ่มเข้าคอร์สแล้ว');vCreate()};
}
function pollLB(){clearInterval(tm);if(!hostPin)return;let N=null;
  const f=async()=>{const el=$('#lb');if(!el)return clearInterval(tm);
    if(N==null){const r=await sb.rpc('room_info',{p_pin:hostPin});N=r.data&&r.data.total!=null?r.data.total:''}
    const{data}=await sb.from('players').select('nickname,score,correct').eq('pin',hostPin).order('score',{ascending:false});
    el.innerHTML=data&&data.length?`<div style="font-weight:700;margin:10px 0 4px">ผู้เล่น ${data.length} คน</div><ol>${data.map(p=>`<li>${esc(p.nickname)} <span><b>${p.score}</b> <small style="color:var(--mut)">· ถูก ${p.correct||0}${N!==''?'/'+N:''} ข้อ</small></span></li>`).join('')}</ol>`:'<p style="color:var(--mut)">รอนักเรียนเข้าห้อง...</p>'};
  f();tm=setInterval(f,3000)}

/* 3. question slide editor */
function vEditor(){
  if(si>=cur.qs.length)si=cur.qs.length-1;sv('qr_cur',cur);
  const q=cur.qs[si];const oldSc=($('.slides')||{}).scrollTop||0;
  $('#app').innerHTML=nav('editor')+`<main class="edm"><div class="edtop"><input id="ti" placeholder="กรอกชื่อชุดคำถาม..." value="${esc(cur.title)}" style="max-width:340px">
  <button class="btn gh" id="ex">ออก</button><button class="btn" id="sv">บันทึก</button></div>
  <div class="ed"><div class="edl"><div class="slides">${cur.qs.map((x,i)=>`<div class="slide ${i==si?'on':''}" role="button" tabindex="0" draggable="true" data-i="${i}" title="ลากเพื่อสลับลำดับข้อ"><span class="gr" aria-hidden="true">⠿</span>${i+1} ${x.ty=='tf'?'ถูก/ผิด':'ควิซ'}<br>${esc((x.q||'คำถาม').slice(0,18))}</div>`).join('')}</div>
  <button class="btn" id="ad" style="width:100%;margin-top:6px">+ เพิ่ม</button></div>
  <div class="stage"><input class="qin" id="qq" placeholder="เริ่มพิมพ์คำถามของคุณ" value="${esc(q.q)}">
  <div class="media" id="dz">${q.img?`<div><img src="${q.img}" alt="รูปประกอบคำถาม"><button class="btn rd" id="rm" type="button">ลบรูป</button></div>`:`<div><div style="font-size:44px;line-height:1">🖼️</div><p style="margin:8px 0 0"><button class="swap" id="up" type="button">อัปโหลดไฟล์</button> หรือลากมาที่นี่เพื่ออัปโหลด</p><p style="margin:4px 0 0;font-size:13px;color:#6b5f93">รองรับไฟล์รูปภาพ (JPG, PNG, GIF, WEBP)</p></div>`}<input type="file" id="fi" accept="image/*" hidden></div>
  <div class="ans">${q.a.map((a,i)=>`<div class="a"><i style="background:var(--c${shp(q,i).k})">${shp(q,i).s}</i>
  <input data-a="${i}" ${q.ty=='tf'?'readonly':''} placeholder="เพิ่มคำตอบ ${i+1}${i>1?' (ไม่บังคับ)':''}" value="${esc(a)}"><button class="ok ${q.c==i?'y':''}" data-c="${i}" aria-label="ตั้งเป็นคำตอบที่ถูก" title="คำตอบที่ถูกต้อง">✓</button></div>`).join('')}</div></div>
  <div class="card edr"><b>คุณสมบัติคำถาม</b><label for="ty">ประเภทคำถาม</label><select id="ty"><option value="mc" ${q.ty!='tf'?'selected':''}>เลือกตอบ 4 ตัวเลือก</option><option value="tf" ${q.ty=='tf'?'selected':''}>ถูก / ผิด</option></select><label for="tt">จำกัดเวลา</label><select id="tt">${[5,10,20,30,60,120].map(t=>`<option value="${t}" ${q.t==t?'selected':''}>${t} วินาที</option>`).join('')}</select>
  <label for="pp">คะแนน</label><select id="pp">${[[0,'ไม่มีคะแนน'],[100,'มาตรฐาน'],[200,'สองเท่า']].map(([v,l])=>`<option value="${v}" ${np(q.p)==v?'selected':''}>${l}</option>`).join('')}</select>
  <label for="mv">ลำดับข้อ</label><div style="display:flex;gap:8px"><select id="mv">${cur.qs.map((_,i)=>`<option value="${i}" ${i==si?'selected':''}>ข้อ ${i+1}</option>`).join('')}</select><button class="btn gh" id="mu" type="button" aria-label="ย้ายขึ้น" ${si==0?'disabled':''}>↑</button><button class="btn gh" id="md" type="button" aria-label="ย้ายลง" ${si==cur.qs.length-1?'disabled':''}>↓</button></div>
  <div style="display:flex;gap:8px;margin-top:18px"><button class="btn rd" id="dl">ลบ</button><button class="btn gh" id="dp">ทำสำเนา</button></div></div></div></main>`;
  {const sl=$('.slides');if(sl){sl.scrollTop=oldSc;const on=sl.querySelector('.on');if(on){if(on.offsetTop<sl.scrollTop)sl.scrollTop=on.offsetTop-4;else if(on.offsetTop+on.offsetHeight>sl.scrollTop+sl.clientHeight)sl.scrollTop=on.offsetTop+on.offsetHeight-sl.clientHeight+4}}}
  $('#qq').oninput=e=>q.q=e.target.value;
  const dz=$('#dz'),fi=$('#fi');
  const pick=f=>{if(!f)return;if(!f.type.startsWith('image/'))return toast('อัปโหลดได้เฉพาะไฟล์รูปภาพ');
    if(f.size>10*1024*1024)return toast('ไฟล์ใหญ่เกิน 10 MB');
    const r=new FileReader();r.onload=()=>{const im=new Image();im.onload=()=>{const k=Math.min(1,800/Math.max(im.width,im.height)),c=document.createElement('canvas');
      c.width=Math.round(im.width*k);c.height=Math.round(im.height*k);const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(im,0,0,c.width,c.height);
      q.img=c.toDataURL('image/jpeg',.82);vEditor()};im.onerror=()=>toast('เปิดไฟล์รูปนี้ไม่ได้');im.src=r.result};r.readAsDataURL(f)};
  if($('#up'))$('#up').onclick=()=>fi.click();
  if($('#rm'))$('#rm').onclick=()=>{delete q.img;vEditor()};
  fi.onchange=e=>pick(e.target.files[0]);
  dz.ondragover=e=>{e.preventDefault();dz.classList.add('over')};
  dz.ondragleave=()=>dz.classList.remove('over');
  dz.ondrop=e=>{e.preventDefault();dz.classList.remove('over');pick(e.dataTransfer.files[0])};
  document.querySelectorAll('[data-a]').forEach(i=>i.oninput=e=>q.a[i.dataset.a]=e.target.value);
  document.querySelectorAll('[data-c]').forEach(b=>b.onclick=()=>{q.c=+b.dataset.c;vEditor()});
  document.querySelectorAll('[data-i]').forEach(b=>{b.onclick=()=>{si=+b.dataset.i;vEditor()};
    b.onkeydown=e=>{if(e.key=='Enter'||e.key==' '){e.preventDefault();si=+b.dataset.i;vEditor()}};});
  /* ย้ายลำดับข้อ: ลากวางในแถบซ้าย หรือใช้ช่องเลือกลำดับ/ปุ่มลูกศร (ใช้บนมือถือได้) */
  const mvq=(from,to)=>{if(to<0||to>=cur.qs.length||from==to)return;const keep=cur.qs[si];const[it]=cur.qs.splice(from,1);cur.qs.splice(to,0,it);si=cur.qs.indexOf(keep);vEditor()};
  $('#mv').onchange=e=>mvq(si,+e.target.value);$('#mu').onclick=()=>mvq(si,si-1);$('#md').onclick=()=>mvq(si,si+1);
  {let from=null;const sl=document.querySelectorAll('.slides .slide'),clr=()=>sl.forEach(x=>x.classList.remove('dro-up','dro-dn','dragging'));
    sl.forEach(b=>{const i=+b.dataset.i;
      b.ondragstart=e=>{from=i;e.dataTransfer.effectAllowed='move';try{e.dataTransfer.setData('text/plain',String(i))}catch(_){}setTimeout(()=>b.classList.add('dragging'),0)};
      b.ondragend=()=>{from=null;clr()};
      b.ondragover=e=>{if(from===null)return;e.preventDefault();e.dataTransfer.dropEffect='move';sl.forEach(x=>x.classList.remove('dro-up','dro-dn'));if(i!=from)b.classList.add(from>i?'dro-up':'dro-dn')};
      b.ondrop=e=>{e.preventDefault();const f=from;from=null;clr();if(f!==null)mvq(f,i)}})}
  $('#ti').oninput=e=>cur.title=e.target.value;
  $('#tt').onchange=e=>q.t=+e.target.value;$('#pp').onchange=e=>q.p=+e.target.value;
  $('#ty').onchange=e=>{const t=e.target.value;if(t=='tf'&&q.ty!='tf'){q.mc=q.a.slice();q.a=['ถูก','ผิด'];q.ty='tf'}else if(t=='mc'&&q.ty=='tf'){q.a=q.mc||['','','',''];q.ty='mc'}q.c=0;vEditor()};
  $('#ad').onclick=()=>{cur.qs.push(newQ());si=cur.qs.length-1;vEditor()};
  $('#dp').onclick=()=>{cur.qs.splice(si+1,0,JSON.parse(JSON.stringify(q)));si++;vEditor()};
  $('#dl').onclick=()=>{if(cur.qs.length<2)return toast('ต้องมีอย่างน้อย 1 คำถาม');cur.qs.splice(si,1);si=Math.max(0,si-1);vEditor()};
  $('#ex').onclick=()=>{if(confirm('ออกโดยไม่บันทึก?')){sv('qr_cur',null);go('create.html')}};
  $('#sv').onclick=async()=>{
    if(!cur.title.trim())return toast('ตั้งชื่อชุดคำถามก่อนบันทึก');
    for(let i=0;i<cur.qs.length;i++){const x=cur.qs[i];
      if(!x.q.trim()||x.a.filter(a=>a.trim()).length<2){si=i;vEditor();return toast('คำถามข้อ '+(i+1)+' ต้องมีคำถามและคำตอบอย่างน้อย 2 ข้อ')}
      if(!x.a[x.c].trim()){si=i;vEditor();return toast('คำถามข้อ '+(i+1)+' ยังไม่ได้เลือกคำตอบที่ถูก')}}
    const row={title:cur.title.trim(),questions:cur.qs,updated_at:new Date().toISOString()};
    const b=$('#sv');b.disabled=true;
    const{error}=cur.id?await sb.from('quizzes').update(row).eq('id',cur.id):await sb.from('quizzes').insert(row);
    if(error){b.disabled=false;return toast('บันทึกไม่สำเร็จ: '+error.message)}
    sv('qr_cur',null);go('create.html')};
}

/* 4. join with PIN (student) - no account needed */
const rpc=async(fn,args)=>{const{data,error}=await sb.rpc(fn,args);if(error)throw error;return data};
function vJoin(){
  P=null;clearInterval(tm);
  $('#app').innerHTML=nav('join')+`<div class="center sky"><div class="jwrap"><div class="card auth" style="text-align:center"><img src="logo.png" alt="My Space School" style="width:180px;max-width:70%;height:auto;margin:-8px auto 4px;display:block">
  <form id="f"><label for="pn" style="text-align:left">รหัส PIN</label><input id="pn" inputmode="numeric" maxlength="6" placeholder="รหัส PIN หรือรหัสคอร์ส" style="text-align:center;font-size:22px;font-weight:700">
  <div class="err" id="er"></div><button class="btn" style="width:100%">เข้าร่วม</button></form><p style="color:var(--mut);font-size:13px;margin:12px 0 0">นักเรียนไม่ต้องสมัครสมาชิก ใช้แค่รหัส PIN จากครู</p></div><section class="card pr"><h2>✨ ฝึกฝนด้วยตัวเอง</h2><p>เลือกวิชาที่อยากฝึก ไม่ต้องใช้รหัส PIN</p><div class="pgrid"><a class="ptile" href="practice.html" style="--tc:#e5484d"><span class="pi">汉</span><span><b>ภาษาจีน</b><small>คัดจีนและพินอิน</small></span></a><a class="ptile" href="thai.html" style="--tc:#3b82f6"><span class="pi">ก</span><span><b>ภาษาไทย</b><small>พยัญชนะ สระ วรรณยุกต์</small></span></a><a class="ptile" href="math.html" style="--tc:#10b981"><span class="pi">÷</span><span><b>คณิตศาสตร์</b><small>บวก ลบ คูณ หาร</small></span></a><a class="ptile" href="japanese.html" style="--tc:#ec4899"><span class="pi">あ</span><span><b>ภาษาญี่ปุ่น</b><small>ฮิรางานะ คาตาคานะ</small></span></a><a class="ptile" href="korean.html" style="--tc:#8b5cf6"><span class="pi">한</span><span><b>ภาษาเกาหลี</b><small>ฮันกึล</small></span></a><a class="ptile" href="indonesian.html" style="--tc:#f59e0b"><span class="pi">Aa</span><span><b>ภาษาอินโดนีเซีย</b><small>ตัวอักษร คำทักทาย</small></span></a></div></section></div></div>`;
  (async()=>{const c=$('.card');const r=await sb.from('announcements').select('title,body').eq('active',true).in('audience',['all','students']).order('created_at',{ascending:false}).limit(3);
    if(r.error||!r.data||!r.data.length||!c||!c.querySelector('#f'))return;
    c.insertAdjacentHTML('beforeend','<div style="text-align:left;margin-top:14px">'+r.data.map(a=>`<div style="border-top:1px solid var(--bd);padding:8px 0">📢 <b>${esc(a.title)}</b>${a.body?`<div style="white-space:pre-wrap;color:var(--mut);font-size:14px">${esc(a.body)}</div>`:''}</div>`).join('')+'</div>')})();
  $('#f').onsubmit=async e=>{e.preventDefault();const pin=$('#pn').value.trim(),er=$('#er');er.textContent='';
    if(!/^\d{6}$/.test(pin))return er.textContent='กรอกรหัส PIN 6 หลัก';
    let info;try{info=await rpc('room_info',{p_pin:pin})}catch(x){return er.textContent='เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ลองใหม่อีกครั้ง'}
    if(!info){let ci=null;try{ci=await rpc('course_info',{p_code:pin})}catch(x){}
      if(ci)return go('course.html?c='+pin);
      return er.textContent='ไม่พบรหัส PIN หรือรหัสคอร์สนี้ ตรวจสอบกับครูอีกครั้ง'}
    $('.card').innerHTML=`<h1>ตั้งชื่อเล่น</h1><form id="g"><input id="nn" maxlength="16" placeholder="ชื่อเล่นของคุณ"><div class="err" id="er2"></div><button class="btn" style="width:100%;margin-top:12px">เริ่มเล่น</button></form>`;
    $('#g').onsubmit=async e=>{e.preventDefault();const n=$('#nn').value.trim();if(!n)return;
      try{const j=await rpc('join_room',{p_pin:pin,p_name:n});P={id:j.player_id,n,i:0,s:0,total:j.total};ask()}
      catch(x){$('#er2').textContent=/ROOM_NOT_FOUND/.test(x.message)?'ห้องนี้ถูกปิดแล้ว':'เข้าห้องไม่สำเร็จ ลองใหม่อีกครั้ง'}};
    $('#nn').focus()};
}
async function ask(){
  let x;$('.card').style.maxWidth='640px';$('.card').innerHTML='<p>กำลังโหลดคำถาม...</p>';
  try{x=await rpc('get_question',{p_player:P.id,p_idx:P.i})}catch(e){$('.card').innerHTML='<p class="err">โหลดคำถามไม่สำเร็จ</p><button class="btn" id="rt">ลองใหม่</button>';$('#rt').onclick=ask;return}
  let left=Math.ceil(x.left),dn=false;
  $('.card').innerHTML=`<div style="text-align:left"><div style="display:flex;justify-content:space-between"><span>ข้อ ${P.i+1}/${P.total} · ถูก ${P.ok||0} ข้อ</span><b>${esc(P.n)}: ${P.s} คะแนน</b></div>
  <div class="bar" style="margin:8px 0"><div id="bb" style="width:${Math.min(100,left/x.t*100)}%"></div></div><h2 style="margin:12px 0">${esc(x.q)}</h2>${x.img?`<img class="qimg" src="${esc(x.img)}" alt="">`:''}
  <div class="play">${x.a.map((a,i)=>a.trim()?`<button class="pb" data-k="${i}" style="background:var(--c${shp(x,i).k})">${shp(x,i).s} ${esc(a)}</button>`:'').join('')}</div></div>`;
  const done=async k=>{if(dn)return;dn=true;clearInterval(tm);
    document.querySelectorAll('.pb').forEach(b=>b.disabled=true);
    let r;try{r=await rpc('submit_answer',{p_player:P.id,p_idx:P.i,p_choice:k})}catch(e){return toast('ส่งคำตอบไม่สำเร็จ')}
    P.s=r.score;if(r.correct)P.ok=(P.ok||0)+1;(P.rs=P.rs||[])[P.i]={q:x.q,ok:!!r.correct,to:k<0,ca:x.a[r.correct_index]};document.querySelectorAll('.pb').forEach(b=>{if(+b.dataset.k==r.correct_index)b.style.opacity=1});
    $('.card>div').insertAdjacentHTML('beforeend',`<h2 style="color:${r.correct?'#1f9d7a':'#d02a7e'}">${k<0?'หมดเวลา':r.correct?'ถูกต้อง +'+r.points:'ไม่ถูกต้อง'}</h2><button class="btn" id="nx">${P.i+1<P.total?'ข้อต่อไป':'ดูคะแนน'}</button>`);
    $('#nx').onclick=()=>{P.i++;P.i<P.total?ask():fin()}};
  document.querySelectorAll('.pb').forEach(b=>b.onclick=()=>done(+b.dataset.k));
  if(x.answered||left<=0)return done(-1);
  clearInterval(tm);tm=setInterval(()=>{left--;$('#bb').style.width=Math.max(0,left/x.t*100)+'%';if(left<=0)done(-1)},1000);
}
function fin(){$('.card').innerHTML=`<p>จบเกมแล้ว</p><div class="big">${P.s}</div><p>คะแนนของ ${esc(P.n)}</p><p style="font-size:20px">ตอบถูก <b>${P.ok||0}/${P.total}</b> ข้อ</p><div style="text-align:left;max-width:460px;margin:8px auto 16px;font-size:15px">${(P.rs||[]).map((r,i)=>r?`<div style="padding:5px 0;border-bottom:1px solid var(--bd)">${r.ok?'✅':r.to?'⏱️':'❌'} <b>ข้อ ${i+1}</b> ${esc(String(r.q).slice(0,60))}${r.ok?'':`<small style="color:var(--mut)"> · เฉลย: ${esc(r.ca||'')}</small>`}</div>`:'').join('')}</div><button class="btn" id="ag">${P.back?'กลับไปที่คอร์ส':'เล่นอีกครั้ง'}</button>`;if(P.onDone)P.onDone(P.s);$('#ag').onclick=P.back||vJoin}

async function vFiles(){
  $('#app').innerHTML=nav('create')+'<main><p style="color:var(--mut)">กำลังโหลด...</p></main>';
  const mr=await sb.from('materials').select('id,name,path,size,created_at').order('created_at',{ascending:false});
  const mats=mr.data||[],matsOff=!!mr.error;
  const fsz=n=>n>=1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB';
  const mico=n=>({pdf:'📕',ppt:'📙',pptx:'📙',doc:'📘',docx:'📘',xls:'📗',xlsx:'📗',txt:'📄',csv:'📄'}[n.split('.').pop().toLowerCase()]||'🖼️');
  const matsHtml=`<div class="card" id="mdz" style="margin-top:20px"><h2 style="margin-top:0">ไฟล์สอนของฉัน</h2>
  ${matsOff?'<p style="color:var(--mut)">ยังใช้ไฟล์สอนไม่ได้ ต้องรัน schema.sql ใหม่ใน Supabase ก่อน (ดู SETUP.md)</p>':`<div class="dz2"><div>📎 ลากไฟล์มาวางที่นี่ หรือ <button class="swap" id="mpick" type="button">เลือกไฟล์</button></div><small>PDF, PPTX, DOCX, XLSX, รูปภาพ (ไม่เกิน 50 MB ต่อไฟล์)</small></div><p style="color:var(--mut);font-size:14px;margin:8px 0 0">หมายเหตุ: เนื้อหานี้เป็นข้อมูลทั่วไป ไม่สามารถใช้เป็นข้อมูลอ้างอิงได้</p><div id="upp"></div>
  ${mats.length?mats.map(m=>`<div class="row"><div><b>${mico(m.name)} ${esc(m.name)}</b><div style="color:var(--mut);font-size:14px">${fsz(m.size)} · ${new Date(m.created_at).toLocaleDateString('th-TH')}</div></div><div style="display:flex;gap:8px"><button class="btn" data-mo="${m.id}">เปิด</button><button class="btn gh" data-md="${m.id}">ลบ</button></div></div>`).join(''):'<p style="color:var(--mut)">ยังไม่มีไฟล์ ลากไฟล์มาวางหรือกด “เลือกไฟล์” ได้เลย</p>'}`}</div>`;
  $('#app').innerHTML=nav('create')+`<main><div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:16px"><a class="btn gh" href="create.html" style="text-decoration:none">← กลับ</a><h1 style="margin:0">อัปโหลดไฟล์สอน</h1></div>${matsHtml}<input type="file" id="mfi" multiple hidden accept=".pdf,.ppt,.pptx,.doc,.docx,.xls,.xlsx,.txt,.csv,image/*"></main>`;
  /* ไฟล์สอน: อัปโหลดไป Supabase Storage (bucket: materials) */
  const OK=['pdf','ppt','pptx','doc','docx','xls','xlsx','txt','csv','png','jpg','jpeg','gif','webp'];
  let busy=false;
  const warn=e=>{e.preventDefault();e.returnValue=''};
  const putFile=(path,f,tok,onp)=>new Promise((res,rej)=>{const x=new XMLHttpRequest(),fd=new FormData();fd.append('cacheControl','3600');fd.append('',f);
    x.open('POST',SUPABASE_URL+'/storage/v1/object/materials/'+path);
    x.setRequestHeader('Authorization','Bearer '+tok);x.setRequestHeader('apikey',SUPABASE_KEY);x.setRequestHeader('x-upsert','false');
    x.upload.onprogress=e=>{if(e.lengthComputable)onp(e.loaded,e.total)};
    x.onload=()=>{if(x.status>=200&&x.status<300)return res();let m='HTTP '+x.status;try{m=JSON.parse(x.responseText).message||m}catch(_){}rej(new Error(m))};
    x.onerror=()=>rej(new Error('เครือข่ายขัดข้อง'));x.onabort=()=>rej(new Error('ยกเลิกการอัปโหลด'));
    x.send(fd)});
  const showP=(i,n,f,loaded,total,note,bad)=>{const p=total?loaded/total:0,el=$('#upp');if(!el)return;
    el.innerHTML=`<div class="upr"><div class="uph"><span>${n>1?'ไฟล์ '+i+'/'+n+' · ':''}${mico(f.name)} ${esc(f.name)}</span><b${bad?' style="color:#d02a7e"':''}>${note||Math.round(p*100)+'% · '+fsz(loaded)+' / '+fsz(total)}</b></div><div class="bar"><div style="width:${bad?100:p*100}%${bad?';background:#d02a7e':''}"></div></div></div>`};
  const upl=async list=>{if(matsOff)return toast('ต้องรัน schema.sql ใหม่ก่อน (ดู SETUP.md)');
    if(busy)return toast('กำลังอัปโหลดอยู่ รอสักครู่');
    const fl=[...list];let done=0,fail=0;busy=true;window.addEventListener('beforeunload',warn);
    for(let k=0;k<fl.length;k++){const f=fl[k],ext=f.name.split('.').pop().toLowerCase();
      if(!OK.includes(ext)){showP(k+1,fl.length,f,0,1,'ไม่รองรับไฟล์ .'+ext,true);fail++;await new Promise(r=>setTimeout(r,1200));continue}
      if(f.size>50*1024*1024){showP(k+1,fl.length,f,0,1,'ใหญ่เกิน 50 MB',true);fail++;await new Promise(r=>setTimeout(r,1200));continue}
      const path=me.id+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,8)+'.'+ext;
      showP(k+1,fl.length,f,0,f.size);
      try{const{data:{session}}=await sb.auth.getSession();if(!session)throw new Error('หมดเวลาการเข้าสู่ระบบ ล็อกอินใหม่อีกครั้ง');
        await putFile(path,f,session.access_token,(l,t)=>showP(k+1,fl.length,f,l,t,l>=t?'ส่งครบแล้ว กำลังบันทึก...':''))}
      catch(err){showP(k+1,fl.length,f,0,1,'ไม่สำเร็จ: '+err.message,true);fail++;await new Promise(r=>setTimeout(r,1800));continue}
      const i=await sb.from('materials').insert({name:f.name,path,size:f.size});
      if(i.error){await sb.storage.from('materials').remove([path]);showP(k+1,fl.length,f,0,1,'บันทึกไม่สำเร็จ: '+i.error.message,true);fail++;await new Promise(r=>setTimeout(r,1800));continue}
      done++}
    busy=false;window.removeEventListener('beforeunload',warn);
    if(done){toast('อัปโหลดแล้ว '+done+' ไฟล์'+(fail?' (ไม่สำเร็จ '+fail+')':''));vFiles()}else{const el=$('#upp');if(el)el.innerHTML=''}};
  if($('#mpick'))$('#mpick').onclick=()=>$('#mfi').click();
  $('#mfi').onchange=e=>{upl(e.target.files);e.target.value=''};
  const dz=$('#mdz');dz.ondragover=e=>{e.preventDefault();dz.classList.add('over')};dz.ondragleave=()=>dz.classList.remove('over');
  dz.ondrop=e=>{e.preventDefault();dz.classList.remove('over');if(e.dataTransfer.files.length)upl(e.dataTransfer.files)};
  document.querySelectorAll('[data-mo]').forEach(b=>b.onclick=async()=>{const m=mats.find(x=>x.id==b.dataset.mo),w=window.open('','_blank');
    const{data,error}=await sb.storage.from('materials').createSignedUrl(m.path,3600);
    if(error||!data){if(w)w.close();return toast('เปิดไฟล์ไม่สำเร็จ: '+(error?error.message:'')) }
    if(w)w.location=data.signedUrl;else location.href=data.signedUrl});
  document.querySelectorAll('[data-md]').forEach(b=>b.onclick=async()=>{const m=mats.find(x=>x.id==b.dataset.md);if(!confirm('ลบไฟล์ “'+m.name+'” ?'))return;
    const r=await sb.storage.from('materials').remove([m.path]);if(r.error)return toast('ลบไม่สำเร็จ: '+r.error.message);
    const d=await sb.from('materials').delete().eq('id',m.id);if(d.error)return toast('ลบไม่สำเร็จ: '+d.error.message);vFiles()});
}

/* ===== คอร์สสอน (ครู) ===== */
let ce=null;
async function vCourses(){
  $('#app').innerHTML=nav('create')+'<main><p style="color:var(--mut)">กำลังโหลด...</p></main>';
  const r=await sb.from('courses').select('id,code,title,items,published,created_at').order('created_at',{ascending:false});
  if(r.error){$('#app').innerHTML=nav('create')+'<main><div class="card"><h2 style="margin-top:0">ยังใช้คอร์สไม่ได้</h2><p>ต้องรัน schema.sql ใหม่ใน Supabase ก่อน (ดู SETUP.md)</p><a class="btn gh" href="create.html" style="text-decoration:none">← กลับ</a></div></main>';return}
  const cs=r.data||[];
  $('#app').innerHTML=nav('create')+`<main><div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:16px"><a class="btn gh" href="create.html" style="text-decoration:none">← กลับ</a><h1 style="margin:0">คอร์สสอน</h1><button class="btn" id="nc" style="margin-left:auto">+ สร้างคอร์ส</button></div>
  <div class="card">${cs.length?cs.map(c=>`<div class="row"><div><b>${esc(c.title)}</b><div style="color:var(--mut);font-size:14px">รหัสคอร์ส <b>${c.code}</b> · 📄 ${(c.items||[]).filter(i=>i.t!='quiz').length} ไฟล์ · 🎯 ${(c.items||[]).filter(i=>i.t=='quiz').length} ควิซ${c.published?' · <span style="color:#2a9d5c;font-weight:700">เปิดอยู่</span>':' · <span style="color:#d02a7e;font-weight:700">🔒 ปิดอยู่</span>'}</div></div>
  <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn gh" data-cl="${c.code}">คัดลอกลิงก์</button><button class="btn gh" data-cp="${c.id}">${c.published?'ปิดคอร์ส':'เปิดคอร์ส'}</button><button class="btn" data-ce="${c.id}">แก้ไข</button><button class="btn gh" data-cd="${c.id}">ลบ</button></div></div>`).join(''):'<p style="color:var(--mut)">ยังไม่มีคอร์ส กด “+ สร้างคอร์ส” เพื่อเริ่ม</p>'}</div></main>`;
  $('#nc').onclick=()=>{ce={id:null,title:'',items:[],published:true};vCourseEdit()};
  document.querySelectorAll('[data-ce]').forEach(b=>b.onclick=()=>{ce=JSON.parse(JSON.stringify(cs.find(c=>c.id==b.dataset.ce)));vCourseEdit()});
  document.querySelectorAll('[data-cp]').forEach(b=>b.onclick=async()=>{const c=cs.find(c=>c.id==b.dataset.cp),to=!c.published;
    if(!to&&!confirm('ปิดคอร์ส “'+c.title+'” ? นักเรียนจะเข้าคอร์สและเปิดไฟล์ไม่ได้ จนกว่าจะเปิดใหม่'))return;b.disabled=true;
    const u=await sb.from('courses').update({published:to,updated_at:new Date().toISOString()}).eq('id',c.id);if(u.error){b.disabled=false;return toast('ไม่สำเร็จ: '+u.error.message)}
    toast(to?'เปิดคอร์สแล้ว':'ปิดคอร์สแล้ว');vCourses()});
  document.querySelectorAll('[data-cd]').forEach(b=>b.onclick=async()=>{const c=cs.find(c=>c.id==b.dataset.cd);if(!confirm('ลบคอร์ส “'+c.title+'” ? (ไฟล์สอนและควิซไม่ถูกลบ)'))return;
    const d=await sb.from('courses').delete().eq('id',c.id);if(d.error)return toast('ลบไม่สำเร็จ: '+d.error.message);vCourses()});
  document.querySelectorAll('[data-cl]').forEach(b=>b.onclick=async()=>{const u=new URL('course.html?c='+b.dataset.cl,location.href).href;
    try{await navigator.clipboard.writeText(u);toast('คัดลอกลิงก์แล้ว')}catch(e){prompt('คัดลอกลิงก์นี้',u)}});
}
async function vCourseEdit(){
  $('#app').innerHTML=nav('create')+'<main><p style="color:var(--mut)">กำลังโหลด...</p></main>';
  const[mr,qr]=await Promise.all([sb.from('materials').select('id,name').order('created_at',{ascending:false}),sb.from('quizzes').select('id,title').order('created_at',{ascending:false})]);
  const mats=mr.data||[],qzs=qr.data||[];
  const draw=()=>{
    $('#app').innerHTML=nav('create')+`<main><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:16px"><button class="btn gh" id="bk">← กลับ</button><h1 style="margin:0">${ce.id?'แก้ไขคอร์ส':'สร้างคอร์ส'}</h1></div>
    <div class="card"><label for="ct" style="margin-top:0">ชื่อคอร์ส</label><input id="ct" maxlength="80" placeholder="เช่น กฎหมายน่ารู้ ม.1" value="${esc(ce.title)}">
    <h2>บทเรียนในคอร์ส</h2>
    ${ce.items.length?ce.items.map((it,i)=>`<div class="ci"><span class="ico">${it.t=='quiz'?'🎯':'📄'}</span><div style="flex:1;min-width:0"><b>${i+1}. ${esc(it.n)}</b><div style="color:var(--mut);font-size:13px">${it.t=='quiz'?'ควิซ':'ไฟล์สอน'}</div></div>
      <button class="btn gh" data-up="${i}" ${i==0?'disabled':''} aria-label="เลื่อนขึ้น">↑</button><button class="btn gh" data-dn="${i}" ${i==ce.items.length-1?'disabled':''} aria-label="เลื่อนลง">↓</button><button class="btn gh" data-rm="${i}" aria-label="เอาออก">✕</button></div>`).join(''):'<p style="color:var(--mut)">ยังไม่มีรายการ เพิ่มไฟล์สอนหรือควิซจากด้านล่าง</p>'}
    <div class="addr"><div><label for="pf">เพิ่มไฟล์สอน</label><div style="display:flex;gap:8px"><select id="pf">${mats.map(m=>`<option value="${m.id}">${esc(m.name)}</option>`).join('')||'<option value="">ยังไม่มีไฟล์สอน</option>'}</select><button class="btn" id="af" ${mats.length?'':'disabled'}>+ เพิ่ม</button></div></div>
    <div><label for="pq">เพิ่มควิซ</label><div style="display:flex;gap:8px"><select id="pq">${qzs.map(q=>`<option value="${q.id}">${esc(q.title||'ไม่มีชื่อ')}</option>`).join('')||'<option value="">ยังไม่มีควิซ</option>'}</select><button class="btn" id="aq" ${qzs.length?'':'disabled'}>+ เพิ่ม</button></div></div></div>
    <label style="display:flex;gap:8px;align-items:center;margin-top:16px"><input type="checkbox" id="pb" style="width:auto" ${ce.published?'checked':''}> เปิดให้นักเรียนเข้าคอร์สด้วยรหัส</label>
    ${ce.code?`<p style="color:var(--mut)">รหัสคอร์ส <b style="font-size:20px;color:var(--pri2)">${ce.code}</b> นักเรียนกรอกในหน้า “เข้าร่วม” หรือใช้ลิงก์ที่คัดลอกจากรายการคอร์ส</p>`:'<p style="color:var(--mut)">รหัสคอร์สจะถูกสร้างให้ตอนกดบันทึก</p>'}
    <div style="display:flex;gap:8px;margin-top:12px"><button class="btn" id="cs">บันทึก</button></div></div>
    ${ce.id?'<p style="margin-top:16px"><a href="scores.html" style="font-weight:700">📊 ดูผลควิซของนักเรียนในหน้าคะแนน</a></p>':''}</main>`;
    $('#ct').oninput=e=>ce.title=e.target.value;$('#pb').onchange=e=>ce.published=e.target.checked;
    $('#bk').onclick=()=>{if(confirm('ออกโดยไม่บันทึก?'))vCourses()};
    const mv=(i,d)=>{const j=i+d;if(j<0||j>=ce.items.length)return;[ce.items[i],ce.items[j]]=[ce.items[j],ce.items[i]];draw()};
    document.querySelectorAll('[data-up]').forEach(b=>b.onclick=()=>mv(+b.dataset.up,-1));
    document.querySelectorAll('[data-dn]').forEach(b=>b.onclick=()=>mv(+b.dataset.dn,1));
    document.querySelectorAll('[data-rm]').forEach(b=>b.onclick=()=>{ce.items.splice(+b.dataset.rm,1);draw()});
    const addIt=it=>{if(!it)return;if(ce.items.some(x=>x.t==it.t&&x.id==it.id))return toast('มีรายการนี้ในคอร์สแล้ว');ce.items.push(it);draw()};
    $('#af').onclick=()=>{const m=mats.find(x=>x.id==$('#pf').value);addIt(m&&{t:'file',id:m.id,n:m.name})};
    $('#aq').onclick=()=>{const q=qzs.find(x=>x.id==$('#pq').value);addIt(q&&{t:'quiz',id:q.id,n:q.title||'ไม่มีชื่อ'})};
    $('#cs').onclick=async()=>{if(!ce.title.trim())return toast('ตั้งชื่อคอร์สก่อนบันทึก');if(!ce.items.length)return toast('เพิ่มรายการอย่างน้อย 1 อย่าง');
      const b=$('#cs');b.disabled=true;
      const row={title:ce.title.trim(),items:ce.items,published:ce.published,updated_at:new Date().toISOString()};let err;
      if(ce.id)err=(await sb.from('courses').update(row).eq('id',ce.id)).error;
      else{for(let t=0;t<5;t++){const code=String(Math.floor(100000+Math.random()*900000));err=(await sb.from('courses').insert({...row,code})).error;if(!err||err.code!='23505')break}}
      if(err){b.disabled=false;return toast('บันทึกไม่สำเร็จ: '+err.message)}
      toast('บันทึกแล้ว');vCourses()};
  };
  draw();
}

/* ===== คอร์สสอน (นักเรียน ไม่ต้องล็อกอิน) ===== */
/* ตัวดูไฟล์ในหน้าเว็บสำหรับนักเรียน: แสดง PDF/รูปภาพโดยไม่มีปุ่มดาวน์โหลด/พิมพ์ของเบราว์เซอร์ */
let pdfjsP=null;
const loadPdfJs=()=>pdfjsP||(pdfjsP=new Promise((res,rej)=>{const s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  s.onload=()=>{pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';res(pdfjsLib)};
  s.onerror=()=>{pdfjsP=null;rej(new Error('โหลดตัวดูไฟล์ไม่สำเร็จ'))};document.head.appendChild(s)}));
async function viewFile(url,title,ext){
  const ov=document.createElement('div');ov.className='fview';
  ov.innerHTML=`<div class="fvh"><b>${esc(title)}</b><button class="btn gh" id="fvx" type="button">✕ ปิด</button></div><div class="fvb" id="fvb"><p class="fvm">กำลังโหลด...</p></div>`;
  document.body.appendChild(ov);document.body.style.overflow='hidden';
  const body=ov.querySelector('#fvb'),blk=e=>e.preventDefault();
  const key=e=>{if(e.key=='Escape')return close();if(((e.ctrlKey||e.metaKey)&&/^[sp]$/i.test(e.key))||e.key=='PrintScreen')e.preventDefault()};
  const close=()=>{document.removeEventListener('keydown',key);ov.remove();document.body.style.overflow=''};
  ov.addEventListener('contextmenu',blk);ov.addEventListener('dragstart',blk);document.addEventListener('keydown',key);ov.querySelector('#fvx').onclick=close;
  try{
    const r=await fetch(url);if(!r.ok)throw new Error('HTTP '+r.status);
    if(ext=='pdf'){
      const lib=await loadPdfJs(),pdf=await lib.getDocument({data:await r.arrayBuffer()}).promise;body.innerHTML='';
      for(let n=1;n<=pdf.numPages;n++){if(!ov.isConnected)return;
        const pg=await pdf.getPage(n),dpr=window.devicePixelRatio||1,w=Math.min(body.clientWidth-24,1000),sc=w/pg.getViewport({scale:1}).width,vp=pg.getViewport({scale:sc*dpr});
        const cv=document.createElement('canvas');cv.width=vp.width;cv.height=vp.height;cv.style.width=w+'px';body.appendChild(cv);
        await pg.render({canvasContext:cv.getContext('2d'),viewport:vp}).promise}
    }else{body.innerHTML=`<img src="${URL.createObjectURL(await r.blob())}" alt="" draggable="false">`}
  }catch(e){body.innerHTML='<p class="fvm">เปิดไฟล์ไม่สำเร็จ: '+esc(e.message||'')+'</p>'}
}

async function vCourse(){
  const code=(new URLSearchParams(location.search).get('c')||'').trim();
  if(!/^\d{6}$/.test(code)){location.replace('join.html');return}
  $('#app').innerHTML=nav('join')+'<main style="max-width:760px"><p style="color:var(--mut)">กำลังโหลดคอร์ส...</p></main>';
  let c;try{c=await rpc('course_info',{p_code:code})}catch(e){return $('#app').innerHTML=nav('join')+'<main><div class="card"><p class="err">โหลดคอร์สไม่สำเร็จ ลองใหม่อีกครั้ง</p></div></main>'}
  if(!c)return $('#app').innerHTML=nav('join')+'<main style="max-width:760px"><div class="card"><h2 style="margin-top:0">ไม่พบคอร์สนี้</h2><p>รหัสอาจผิด หรือครูปิดคอร์สไว้</p><a class="btn" href="join.html" style="text-decoration:none;display:inline-block">กลับหน้าเข้าร่วม</a></div></main>';
  if(c.closed)return $('#app').innerHTML=nav('join')+`<main style="max-width:760px"><div class="card" style="text-align:center;padding:36px 20px"><div style="font-size:56px;line-height:1">🔒</div><h1 style="margin:12px 0 4px">คอร์สนี้ปิดแล้ว</h1><p style="font-size:18px;margin:0"><b>${esc(c.title)}</b></p><p style="color:var(--mut);margin:8px 0 20px">ตอนนี้ครูปิดคอร์สนี้ไว้ ยังเข้าเรียนไม่ได้ ถ้าต้องการเข้า ให้สอบถามครูอีกครั้ง</p><a class="btn" href="join.html" style="text-decoration:none;display:inline-block">กลับหน้าเข้าร่วม</a></div></main>`;
  const K='qr_cp_'+code,prog=ld(K,{});const items=c.items||[];
  const fsz=n=>n>=1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB';
  const draw=()=>{const nd=items.filter(it=>prog[it.i]!=null).length;
    $('#app').innerHTML=nav('join')+`<main style="max-width:760px"><h1>${esc(c.title)}</h1>
    <div class="bar" style="margin-bottom:6px"><div style="width:${items.length?nd/items.length*100:0}%"></div></div><p style="color:var(--mut);margin:0 0 16px">ทำแล้ว ${nd}/${items.length} รายการ</p>
    <div class="card">${items.map(it=>`<div class="ci"><span class="ico">${prog[it.i]!=null?'✅':it.t=='quiz'?'🎯':'📄'}</span><div style="flex:1;min-width:0"><b>${it.i+1}. ${esc(it.n)}</b>
      <div style="color:var(--mut);font-size:13px">${it.t=='quiz'?(it.q?'ควิซ '+it.q+' ข้อ':'ควิซ (ไม่พบข้อมูล)')+(typeof prog[it.i]=='number'?' · คะแนนล่าสุด '+prog[it.i]:''):(it.path?'ไฟล์สอน'+(it.size?' · '+fsz(it.size):''):'ไฟล์สอน (ไม่พบไฟล์)')}</div></div>
      <button class="btn" data-o="${it.i}" ${(it.t=='quiz'?!it.q:!it.path)?'disabled':''}>${it.t=='quiz'?(prog[it.i]!=null?'เล่นอีกครั้ง':'เล่นควิซ'):'เปิดไฟล์'}</button></div>`).join('')}</div></main>`;
    document.querySelectorAll('[data-o]').forEach(b=>b.onclick=()=>open_(+b.dataset.o))};
  const open_=async i=>{const it=items.find(x=>x.i==i);
    if(it.t=='file'){const ext=(String(it.path).split('.').pop()||'').toLowerCase();
      if(!['pdf','png','jpg','jpeg','gif','webp'].includes(ext))return toast('ไฟล์ชนิดนี้ดูในหน้าเว็บไม่ได้ (ดูได้เฉพาะ PDF และรูปภาพ) ให้ครูแปลงเป็น PDF ก่อน');
      const{data,error}=await sb.storage.from('materials').createSignedUrl(it.path,300);
      if(error||!data)return toast('เปิดไฟล์ไม่สำเร็จ');
      if(prog[i]==null){prog[i]=true;sv(K,prog)}
      draw();viewFile(data.signedUrl,it.n,ext);return}
    // ควิซ: ขอชื่อเล่นแล้วเริ่มเล่นในหน้านี้
    $('#app').innerHTML=nav('join')+`<div class="center sky"><div class="card auth" style="text-align:center"><h1>${esc(it.n)}</h1><form id="g"><label for="nn" style="text-align:left">ชื่อเล่นของคุณ</label><input id="nn" maxlength="16" placeholder="ชื่อเล่นของคุณ" value="${esc(ld('qr_nick',''))}"><div class="err" id="er2"></div><button class="btn" style="width:100%;margin-top:8px">เริ่มเล่น</button><button class="btn gh" type="button" id="cx" style="width:100%;margin-top:8px">ยกเลิก</button></form></div></div>`;
    $('#cx').onclick=draw;$('#nn').focus();
    $('#g').onsubmit=async e=>{e.preventDefault();const n=$('#nn').value.trim();if(!n)return;sv('qr_nick',n);
      try{const j=await rpc('course_join_quiz',{p_code:code,p_idx:i,p_name:n});
        P={id:j.player_id,n,i:0,s:0,total:j.total,back:draw,onDone:s=>{prog[i]=s;sv(K,prog)}};ask()}
      catch(x){$('#er2').textContent='เริ่มควิซไม่สำเร็จ ลองใหม่อีกครั้ง'}}};
  draw();
}

/* ===== แก้ไขโปรไฟล์ (ครู) ===== */
const AVS=['🐰','🧋','🐔','🌙','🧧','✨','🐈‍⬛'];
const cropSq=f=>new Promise((res,rej)=>{const r=new FileReader();r.onerror=()=>rej(new Error('อ่านไฟล์ไม่ได้'));
  r.onload=()=>{const im=new Image();im.onerror=()=>rej(new Error('เปิดไฟล์รูปนี้ไม่ได้'));
    im.onload=()=>{const s=Math.min(im.width,im.height),c=document.createElement('canvas');c.width=c.height=320;const g=c.getContext('2d');
      g.fillStyle='#fff';g.fillRect(0,0,320,320);g.drawImage(im,(im.width-s)/2,(im.height-s)/2,s,s,0,0,320,320);
      c.toBlob(bl=>bl?res(bl):rej(new Error('แปลงรูปไม่สำเร็จ')),'image/jpeg',.85)};im.src=r.result};r.readAsDataURL(f)});
function vProfile(){
  let av=me.av,img=me.img,blob=null,prev=null;
  const big=()=>prev||img?`<img src="${esc(prev||img)}" alt="รูปโปรไฟล์">`:esc(av);
  $('#app').innerHTML=nav('profile')+`<main style="max-width:640px"><div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:16px"><a class="btn gh" href="create.html" style="text-decoration:none">← กลับ</a><h1 style="margin:0">แก้ไขโปรไฟล์</h1></div>
  <div class="card"><h2 style="margin-top:0">ข้อมูลส่วนตัว</h2>
  <div style="text-align:center"><div class="avbig" id="avb" title="ลากรูปมาวางที่นี่ได้">${big()}</div>
  <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:8px"><button class="btn gh" type="button" id="upa">📷 อัปโหลดรูปของคุณ</button><button class="btn gh" type="button" id="rma" style="${img?'':'display:none'}">ลบรูป</button></div>
  <div style="color:var(--mut);font-size:13px;margin-top:6px">รูปจะถูกครอปเป็นสี่เหลี่ยมจัตุรัสและย่อให้อัตโนมัติ (ไม่เกิน 10 MB)</div><input type="file" id="fia" accept="image/*" hidden></div>
  <label>หรือเลือกอิโมจิประจำตัว</label><div class="avs">${AVS.map(a=>`<button type="button" class="avp ${!img&&a==av?'on':''}" data-av="${a}" aria-label="เลือก ${a}">${a}</button>`).join('')}</div>
  <label for="pn">ชื่อที่แสดง</label><input id="pn" maxlength="40" value="${esc(me.n)}" autocomplete="name">
  <label for="pe">อีเมล</label><input id="pe" value="${esc(me.em)}" readonly><div style="color:var(--mut);font-size:13px;margin-top:4px">อีเมลใช้เข้าสู่ระบบ เปลี่ยนไม่ได้</div>
  <label>บทบาท</label><input value="${RL_TH[me.role]||''}" readonly><label>ตำแหน่งหน้าที่</label><input value="${esc(me.pos||'ยังไม่ได้กำหนด')}" readonly><div style="color:var(--mut);font-size:13px;margin-top:4px">${ROLE_DESC[me.role]?esc(ROLE_DESC[me.role])+'<br>':''}ผู้อำนวยการหรือแอดมินเป็นผู้กำหนดบทบาทและตำแหน่งหน้าที่</div>
  <div class="err" id="e1"></div><button class="btn" id="s1" style="margin-top:8px">บันทึกข้อมูล</button></div>
  <div class="card" style="margin-top:20px"><h2 style="margin-top:0">เปลี่ยนรหัสผ่าน</h2>
  <label for="p1">รหัสผ่านใหม่</label><input id="p1" type="password" autocomplete="new-password">
  <label for="p2">ยืนยันรหัสผ่านใหม่</label><input id="p2" type="password" autocomplete="new-password">
  <div class="err" id="e2"></div><button class="btn" id="s2" style="margin-top:8px">เปลี่ยนรหัสผ่าน</button></div></main>`;
  const refresh=()=>{$('#avb').innerHTML=big();$('#rma').style.display=(prev||img)?'':'none';
    document.querySelectorAll('[data-av]').forEach(x=>x.classList.toggle('on',!(prev||img)&&x.dataset.av==av))};
  const pick=async f=>{if(!f)return;if(!f.type.startsWith('image/'))return toast('อัปโหลดได้เฉพาะไฟล์รูปภาพ');
    if(f.size>10*1024*1024)return toast('ไฟล์ใหญ่เกิน 10 MB');
    try{blob=await cropSq(f);if(prev)URL.revokeObjectURL(prev);prev=URL.createObjectURL(blob);refresh()}catch(e){toast(e.message)}};
  $('#upa').onclick=()=>$('#fia').click();$('#fia').onchange=e=>{pick(e.target.files[0]);e.target.value=''};
  const dz=$('#avb');dz.ondragover=e=>{e.preventDefault();dz.classList.add('over')};dz.ondragleave=()=>dz.classList.remove('over');
  dz.ondrop=e=>{e.preventDefault();dz.classList.remove('over');pick(e.dataTransfer.files[0])};
  $('#rma').onclick=()=>{if(prev)URL.revokeObjectURL(prev);prev=null;blob=null;img=null;refresh()};
  document.querySelectorAll('[data-av]').forEach(b=>b.onclick=()=>{av=b.dataset.av;if(prev)URL.revokeObjectURL(prev);prev=null;blob=null;img=null;refresh()});
  $('#s1').onclick=async()=>{const n=$('#pn').value.trim(),er=$('#e1');er.textContent='';
    if(!n)return er.textContent='กรอกชื่อที่แสดง';
    const b=$('#s1');b.disabled=true;let url=img;
    if(blob){const path=me.id+'/avatar.jpg',up=await sb.storage.from('avatars').upload(path,blob,{upsert:true,contentType:'image/jpeg'});
      if(up.error){b.disabled=false;return er.textContent=/bucket not found/i.test(up.error.message)?'ยังอัปโหลดรูปไม่ได้ ต้องรัน schema.sql ใหม่ใน Supabase ก่อน (ดู SETUP.md)':'อัปโหลดรูปไม่สำเร็จ: '+up.error.message}
      url=sb.storage.from('avatars').getPublicUrl(path).data.publicUrl+'?v='+Date.now()}
    else if(!img&&me.img){await sb.storage.from('avatars').remove([me.id+'/avatar.jpg'])}
    const{error}=await sb.auth.updateUser({data:{name:n,avatar:av,avatar_url:url||null}});b.disabled=false;
    if(error)return er.textContent=errTh(error.message);
    await sb.rpc('set_my_name',{p_name:n});await loadMe();toast('บันทึกแล้ว');vProfile()};
  $('#s2').onclick=async()=>{const p1=$('#p1').value,p2=$('#p2').value,er=$('#e2');er.textContent='';
    if(p1.length<6)return er.textContent='รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร';
    if(p1!==p2)return er.textContent='รหัสผ่านสองช่องไม่ตรงกัน';
    const b=$('#s2');b.disabled=true;
    const{error}=await sb.auth.updateUser({password:p1});b.disabled=false;
    if(error)return er.textContent=errTh(error.message);
    $('#p1').value='';$('#p2').value='';toast('เปลี่ยนรหัสผ่านแล้ว')};
}

/* ===== ยศ / สิทธิ์ (ครู - ผู้อำนวยการ) ===== */
const ROLE_DESC={admin:'แอดมิน: ดูแลผู้ใช้งาน สิทธิ์การเข้าถึงและบทบาท (รวมแต่งตั้งแอดมิน) ประกาศ และจัดการระบบ',director:'ผู้อำนวยการ: ดูแลระบบทั้งหมด แต่งตั้งแอดมิน และกำหนดบทบาทของผู้ใช้ (สิทธิ์เท่าแอดมิน)',teacher:'ครู: สร้างควิซ ไฟล์สอน และคอร์สของตัวเอง'};
const RL_TH={teacher:'ครู',admin:'แอดมิน',director:'ผู้อำนวยการ (ผอ.)'},ST_TH={pending:'รออนุมัติ',approved:'อนุมัติแล้ว',suspended:'ถูกระงับ'};
const POS=['ครูประจำชั้น','หัวหน้าหมวดวิชา','ครูวิชาการ','ครูแนะแนว','รองผู้อำนวยการ','ครูพิเศษ'];
let admTab='all',admView='users';
function vGate(){const sus=me.status=='suspended';
  $('#app').innerHTML=nav('create')+`<div class="center"><div class="card auth" style="text-align:center"><div style="font-size:48px;line-height:1">${sus?'⛔':'⏳'}</div><h1>${sus?'บัญชีถูกระงับ':'รอการอนุมัติ'}</h1>
  <p>${sus?'ผู้อำนวยการระงับการเข้าใช้งานส่วนของครูของบัญชีนี้ ติดต่อผู้อำนวยการเพื่อขอเปิดใช้งานอีกครั้ง':'บัญชีของคุณสมัครสำเร็จแล้ว แต่ต้องรอผู้อำนวยการอนุญาตก่อน จึงจะเข้าใช้งานส่วนของครูได้'}</p>
  <button class="btn" id="rl" style="width:100%">ตรวจสอบสถานะอีกครั้ง</button><a class="btn gh" href="join.html" style="display:block;text-decoration:none;margin-top:8px">ไปหน้าเข้าร่วม (นักเรียน)</a></div></div>`;
  $('#rl').onclick=()=>location.reload()}
/* ===== ส่งลิงก์ตั้งรหัสผ่านใหม่ / หน้าตั้งรหัสผ่านใหม่ ===== */
async function sendReset(email){const base=location.origin+location.pathname.replace(/[^/]*$/,'');
  const{error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:base+'register.html?reset'});return error}
function vReset(){
  $('#app').innerHTML=nav('register')+`<div class="center"><div class="card auth"><h1>ตั้งรหัสผ่านใหม่</h1><form id="f"><label for="p1">รหัสผ่านใหม่</label><input id="p1" type="password" autocomplete="new-password"><label for="p2">ยืนยันรหัสผ่าน</label><input id="p2" type="password" autocomplete="new-password"><div class="err" id="er"></div><button class="btn" style="width:100%;margin-top:8px">บันทึกรหัสผ่าน</button></form></div></div>`;
  $('#f').onsubmit=async e=>{e.preventDefault();const a=$('#p1').value,b=$('#p2').value,er=$('#er');
    if(a.length<6)return er.textContent='รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร';if(a!==b)return er.textContent='รหัสผ่านไม่ตรงกัน';
    await sb.auth.getSession();const{error}=await sb.auth.updateUser({password:a});
    if(error)return er.textContent=/session/i.test(error.message)?'ลิงก์หมดอายุหรือถูกใช้ไปแล้ว ขอลิงก์ใหม่อีกครั้ง':error.message;
    toast('ตั้งรหัสผ่านใหม่แล้ว');go('create.html')}}
async function vAdmin(){
  $('#app').innerHTML=nav('admin')+'<main><p style="color:var(--mut)">กำลังโหลด...</p></main>';
  const{data,error}=await sb.rpc('admin_list_users');
  if(error)return $('#app').innerHTML=nav('admin')+`<main><div class="card"><h2 style="margin-top:0">โหลดรายชื่อไม่สำเร็จ</h2><p>${/function|schema cache|not exist/i.test(error.message)?'ต้องรัน schema.sql ใหม่ใน Supabase ก่อน (ดู SETUP.md)':esc(error.message)}</p></div></main>`;
  const us=data||[],cnt=s=>us.filter(u=>u.status==s).length;
  const admSw=()=>`<div class="tabs">${[['users','👥 ผู้ใช้'],['announce','📢 ประกาศ']].map(([k,l])=>`<button class="tab ${admView==k?'on':''}" data-av="${k}" type="button">${l}</button>`).join('')}</div>`;
  const bindSw=()=>document.querySelectorAll('[data-av]').forEach(b=>b.onclick=()=>{admView=b.dataset.av;draw()});
  const needSql=m=>/relation|schema cache|not exist|function/i.test(m||'')?'ต้องรัน schema.sql ใหม่ใน Supabase ก่อน (ดู SETUP.md)':esc(m||'โหลดไม่สำเร็จ');
  const annUI=async()=>{const box=$('#admbody');
    const{data,error}=await sb.from('announcements').select('id,title,body,audience,active,created_at').order('created_at',{ascending:false});
    if(error){box.innerHTML=`<div class="card">${needSql(error.message)}</div>`;return}
    const AU={all:'ทุกคน',teachers:'เฉพาะครู',students:'เฉพาะนักเรียน'};box.style.color='';
    box.innerHTML=`<div class="card" style="margin-bottom:16px"><h2 style="margin-top:0">เพิ่มประกาศ</h2>
    <label for="at">หัวข้อ</label><input id="at" maxlength="120" placeholder="เช่น หยุดเรียนวันศุกร์">
    <label for="ab">รายละเอียด (ไม่บังคับ)</label><textarea id="ab" rows="3" maxlength="1000"></textarea>
    <label for="au">แสดงให้</label><select id="au"><option value="all">ทุกคน (หน้าครูและหน้านักเรียน)</option><option value="teachers">เฉพาะครู</option><option value="students">เฉพาะนักเรียน (หน้าเข้าร่วม)</option></select>
    <button class="btn" id="aadd" style="margin-top:12px" type="button">ประกาศ</button></div>
    <div class="card">${data.length?data.map(a=>`<div class="row"><div><b>${esc(a.title)}</b> <span class="rk">${AU[a.audience]||''}</span>${a.active?'':' <span class="rk" style="background:var(--bd)">ปิดอยู่</span>'}<div style="white-space:pre-wrap;color:var(--mut);font-size:14px">${esc(a.body)}</div></div><div style="display:flex;gap:8px"><button class="btn gh" data-tg="${a.id}">${a.active?'ปิดประกาศ':'เปิดประกาศ'}</button><button class="btn gh" data-dl="${a.id}">ลบ</button></div></div>`).join(''):'<p style="color:var(--mut)">ยังไม่มีประกาศ</p>'}</div>`;
    $('#aadd').onclick=async()=>{const t=$('#at').value.trim();if(!t)return toast('ใส่หัวข้อประกาศ');const{error}=await sb.from('announcements').insert({title:t,body:$('#ab').value.trim(),audience:$('#au').value});if(error)return toast('ไม่สำเร็จ: '+error.message);toast('ประกาศแล้ว');annUI()};
    box.querySelectorAll('[data-tg]').forEach(b=>b.onclick=async()=>{const a=data.find(x=>x.id==b.dataset.tg);const{error}=await sb.from('announcements').update({active:!a.active}).eq('id',a.id);if(error)return toast('ไม่สำเร็จ: '+error.message);annUI()});
    box.querySelectorAll('[data-dl]').forEach(b=>b.onclick=async()=>{if(!confirm('ลบประกาศนี้?'))return;const{error}=await sb.from('announcements').delete().eq('id',b.dataset.dl);if(error)return toast('ไม่สำเร็จ: '+error.message);annUI()})};
  const drawOther=()=>{$('#app').innerHTML=nav('admin')+`<main><h1>จัดการระบบ</h1>${admSw()}<div id="admbody" style="color:var(--mut)">กำลังโหลด...</div></main>`;bindSw();annUI()};
  const draw=()=>{if(admView!='users')return drawOther();const list=us.filter(u=>admTab=='all'||u.status==admTab);
    $('#app').innerHTML=nav('admin')+`<main><h1>จัดการระบบ</h1>${admSw()}
    <div class="tabs">${[['all','ทั้งหมด',us.length],['pending','รออนุมัติ',cnt('pending')],['approved','อนุมัติแล้ว',cnt('approved')],['suspended','ถูกระงับ',cnt('suspended')]].map(([k,l,n])=>`<button class="tab ${admTab==k?'on':''}" data-t="${k}">${l} <b>${n}</b></button>`).join('')}</div>
    <datalist id="pos">${POS.map(p=>`<option value="${p}">`).join('')}</datalist>
    <div class="card">${list.length?list.map(u=>{const self=u.id==me.id,dir=isAdm(me),ed=self||dir||u.role=='teacher';return `<div class="ur" data-u="${u.id}">
      <div class="uh"><div><b>${esc(u.name||u.email)}</b>${self?' <span class="rk">คุณ</span>':''}${u.role=='admin'?' <span class="rk">แอดมิน</span>':u.role=='director'?' <span class="rk">ผอ.</span>':''}<div style="color:var(--mut);font-size:13px">${esc(u.email)}</div></div><span class="st ${u.status}">${ST_TH[u.status]}</span></div>
      <div class="ug"><div><label>บทบาท</label><select data-f="role" ${self||!dir?'disabled':''}>${Object.entries(RL_TH).map(([k,v])=>`<option value="${k}" ${u.role==k?'selected':''}>${v}</option>`).join('')}</select></div>
      <div><label>ตำแหน่งหน้าที่</label><input data-f="position" list="pos" maxlength="60" ${ed?'':'disabled'} value="${esc(u.position)}" placeholder="เช่น ครูประจำชั้น ม.1"></div>
      <div><label>การเข้าสู่ระบบ</label><select data-f="status" ${self||!ed?'disabled':''}>${Object.entries(ST_TH).map(([k,v])=>`<option value="${k}" ${u.status==k?'selected':''}>${v}</option>`).join('')}</select></div></div>
      <div class="ua">${ed&&!self&&u.status!='approved'?'<button class="btn" data-ap>✔ อนุมัติ</button>':''}${ed&&!self?'<button class="btn gh" data-rp type="button">✉ ส่งลิงก์รีเซ็ตรหัสผ่าน</button>':''}${ed?'<button class="btn gh" data-sv>บันทึก</button>':'<small style="color:var(--mut)">แก้ไขได้เฉพาะ ผอ.</small>'}</div></div>`}).join(''):'<p style="color:var(--mut)">ไม่มีรายการ</p>'}</div></main>`;
    document.querySelectorAll('[data-t]').forEach(b=>b.onclick=()=>{admTab=b.dataset.t;draw()});bindSw();
    document.querySelectorAll('.ur').forEach(row=>{const id=row.dataset.u,u=us.find(x=>x.id==id);
      const save=async ap=>{const f=k=>row.querySelector(`[data-f="${k}"]`).value;
        const st=ap?'approved':f('status'),rl=f('role'),ps=f('position').trim();
        const{error}=await sb.rpc('admin_update_user',{p_id:id,p_status:st,p_role:rl,p_position:ps});
        if(error)return toast('บันทึกไม่สำเร็จ: '+error.message);
        if(id!=me.id){u.status=st;u.role=rl}u.position=ps;toast('บันทึกแล้ว');draw()};
      const rp=row.querySelector('[data-rp]');if(rp)rp.onclick=async()=>{if(!confirm('ส่งลิงก์ตั้งรหัสผ่านใหม่ไปที่ '+u.email+' ?'))return;const e2=await sendReset(u.email);toast(e2?'ส่งไม่สำเร็จ: '+e2.message:'ส่งลิงก์ไปที่อีเมลแล้ว')};
      const bsv=row.querySelector('[data-sv]');if(bsv)bsv.onclick=()=>save(false);
      const ap=row.querySelector('[data-ap]');if(ap)ap.onclick=()=>save(true)});
  };
  draw();
}

/* ===== ตารางสอน (ตารางกลาง ครูทุกคนเห็น จองช่วงเวลาสอน ห้ามเวลาซ้อนกัน) ===== */
const DN=[['Mon','จันทร์','#f5c518','#1f1650'],['Tue','อังคาร','#f78fc7','#1f1650'],['Wed','พุธ','#9db548','#1f1650'],['Thu','พฤหัสบดี','#ff7a2f','#1f1650'],['Fri','ศุกร์','#4a6fe0','#fff'],['Sat','เสาร์','#a24fd6','#fff'],['Sun','อาทิตย์','#e0303a','#fff']];
const SEM=['🐰','🧋','🐔','🌙','🧧','✨','🐈‍⬛']; /* อิโมจิแทนครูในตาราง (ต้องตรงกับ schedule_set_emoji ใน schema.sql) */
let schMy=null,schTch=[],schGst=[],schMgr=false;
const tmin=t=>{const p=String(t).split(':');return(+p[0])*60+(+p[1])};
const tstr=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
const schErr=m=>/FORBIDDEN/.test(m)?'ไม่มีสิทธิ์ทำรายการนี้':/TARGET_NO_EMOJI/.test(m)?'ครูท่านนี้ยังไม่ได้เลือกอิโมจิในตาราง':/EMOJI_TAKEN/.test(m)?'มีครูท่านอื่นเลือกอิโมจินี้แล้ว':/NO_EMOJI/.test(m)?'เลือกอิโมจิของคุณก่อนลงเวลา':/OVERLAP/.test(m)?'ช่วงเวลานี้มีครูลงไว้แล้ว (ลงเวลาซ้อนกันไม่ได้)':/DAY_MAX/.test(m)?'วันนี้ลงครูครบ 7 คนแล้ว':/OUT_OF_RANGE/.test(m)?'เวลาอยู่นอกช่วงที่เปิดให้ลง':/INVALID/.test(m)?'วันนี้ไม่เปิดให้ลงชื่อ':m;
const freeOf=d=>{let cur=tmin(d.start);const end=tmin(d.end),out=[];
  for(const b of d.bookings.filter(x=>!x.role)){const s=tmin(b.start);if(s>cur)out.push([cur,s]);cur=Math.max(cur,tmin(b.end))}
  if(cur<end)out.push([cur,end]);return out};
async function vSchedule(){
  $('#app').innerHTML=nav('create')+'<main><p style="color:var(--mut)">กำลังโหลด...</p></main>';
  const r=await sb.rpc('schedule_board');
  if(r.error||!r.data){$('#app').innerHTML=nav('create')+'<main><div class="card"><h2 style="margin-top:0">ยังใช้ตารางสอนไม่ได้</h2><p>ต้องรัน schema.sql ใหม่ใน Supabase ก่อน (ดู SETUP.md)</p><a class="btn gh" href="create.html" style="text-decoration:none">← กลับ</a></div></main>';return}
  const days=r.data.days||[],tch=r.data.teachers||[],today=new Date().getDay()||7,dir=isDir(me);
  const mt=tch.find(t=>t.id==me.id);schMy=mt?mt.emoji:null;schTch=tch;schGst=r.data.guests||[];schMgr=!!r.data.manager;
  const badge=x=>`<span class="dbw"><span class="dbg" style="background:${DN[x.day-1][2]};color:${DN[x.day-1][3]}">${DN[x.day-1][0]}</span>${me&&me.status=='approved'?`<button class="dedit noprint" data-e="${x.day}" aria-label="แก้ไขวัน${DN[x.day-1][1]}" title="แก้ไข">✏️</button>`:''}</span>`;
  const card=ds=>{const d=ds[0],rest=ds.every(x=>x.rest);
    if(rest)return `<div class="dc rs ${ds.some(x=>x.day==today)?'today':''}"><div class="dbs">${ds.map(badge).join('')}</div><div class="dsub">${esc(d.subject||'พักผ่อน')}</div></div>`;
    const fr=freeOf(d);
    return `<div class="dc ${d.day==today?'today':''}"><div class="dbs">${badge(d)}</div>
    <div class="dsub ${d.subject?'':'mt'}">${d.subject?esc(d.subject):'ยังไม่ตั้งวิชา'}</div><div class="dtm">🕗 ${d.start}–${d.end} น.</div>
    <div class="bks">${d.bookings.length?d.bookings.map(b=>`<div class="bk ${b.teacher==me.id?'me':''}"><span class="te" title="${esc(b.name)} · ${b.start}–${b.end}" aria-label="${esc(b.name)} ${b.start}–${b.end}">${esc(b.emoji)}</span>${b.role?`<span style="font-size:11px;font-weight:700;background:#ede4ff;color:#5b2fb0;border-radius:8px;padding:1px 6px;margin-left:4px">ครูผู้ช่วย</span>`:''}${b.teacher==me.id||schMgr?`<button class="bx noprint" data-x="${b.id}" aria-label="ยกเลิกการลงชื่อของ ${esc(b.name)}" title="ยกเลิก">✕</button>`:''}</div>`).join(''):'<small style="color:var(--mut)">ยังไม่มีครูลงชื่อ</small>'}</div>
    <small class="fr">${d.bookings.length>=7?'ลงครูครบ 7 คนแล้ว':fr.length?'ว่าง '+fr.map(x=>tstr(x[0])+'–'+tstr(x[1])).join(', '):'เต็มแล้ว'}</small>
    <button class="btn dj noprint" data-j="${d.day}" ${d.bookings.length<7?'':'disabled'}>${d.bookings.length>=7?'ครบ 7 คนแล้ว':'+ ลงเวลาสอน'}</button></div>`};
  const cards=[];for(let k=0;k<days.length;k++){const d=days[k],n=days[k+1];
    if(d.day==6&&n&&n.day==7&&d.rest&&n.rest){cards.push(card([d,n]));k++}else cards.push(card([d]))}
  $('#app').innerHTML=nav('create')+`<main><div class="noprint" style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:8px"><a class="btn gh" href="create.html" style="text-decoration:none">← กลับ</a><h1 style="margin:0">ตารางสอน</h1><button class="btn gh" id="pr" style="margin-left:auto">🖨️ พิมพ์</button></div>
  ${schMgr?'':`<div class="card noprint" style="margin-bottom:16px;max-width:520px"><b>อิโมจิของคุณในตาราง</b> <span style="color:var(--mut);font-size:14px">${schMy?'· กดตัวอื่นที่ว่างเพื่อเปลี่ยน':'· ยังไม่ได้เลือก เลือก 1 ตัวก่อนลงเวลา'}</span>
  <div class="avs" style="margin-top:10px">${SEM.map(e=>{const o=tch.find(t=>t.emoji==e)||schGst.find(g=>g.emoji==e),mine=o&&o.id==me.id;return `<button class="avp ${mine?'on':''}" data-em="${e}" ${o&&!mine?'disabled':''} title="${o?esc(o.name):'ว่าง'}" aria-label="อิโมจิ ${e} ${o?(mine?'ของคุณ':'ถูกเลือกแล้ว'):'ว่าง'}">${e}</button>`}).join('')}</div></div>`}
  <div class="dgrid">${cards.join('')}</div>
  <h1 class="ptt">ตารางสอน · My Space School</h1>
  <table class="ptbl"><thead><tr>${days.map(x=>`<th style="background:${DN[x.day-1][2]};color:${DN[x.day-1][3]}">${DN[x.day-1][1]}</th>`).join('')}</tr></thead>
  <tbody><tr>${days.map(x=>x.rest?`<td class="prs">${esc(x.subject||'พักผ่อน')}</td>`:`<td><div class="psj">${esc(x.subject||'—')}</div><div class="ptm">${x.start}–${x.end} น.</div>${x.bookings.map(b=>`<div class="pb"><span class="pe">${esc(b.emoji)}</span>${b.role?'<small>ผู้ช่วย</small>':''}</div>`).join('')}</td>`).join('')}</tr></tbody></table></main>`;
  $('#pr').onclick=()=>window.print();
  document.querySelectorAll('[data-em]').forEach(b=>b.onclick=async()=>{if(b.classList.contains('on'))return;b.disabled=true;
    const x=await sb.rpc('schedule_set_emoji',{p_emoji:b.dataset.em});if(x.error){b.disabled=false;return toast(schErr(x.error.message))}vSchedule()});
  document.querySelectorAll('[data-j]').forEach(b=>b.onclick=()=>bookModal(days.find(x=>x.day==b.dataset.j)));
  document.querySelectorAll('[data-x]').forEach(b=>b.onclick=async()=>{if(!confirm('ยกเลิกการลงเวลาสอนช่วงนี้?'))return;b.disabled=true;
    const x=await sb.rpc('schedule_cancel',{p_id:b.dataset.x});if(x.error){b.disabled=false;return toast('ไม่สำเร็จ: '+x.error.message)}vSchedule()});
  document.querySelectorAll('[data-e]').forEach(b=>b.onclick=()=>dayModal(days.find(x=>x.day==b.dataset.e)));
}
function schDialog(html){
  const m=document.createElement('div');m.className='modal';m.innerHTML=`<div class="card mbox" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(m);
  const esk=e=>{if(e.key=='Escape')close()};const close=()=>{document.removeEventListener('keydown',esk);m.remove()};
  document.addEventListener('keydown',esk);m.onclick=e=>{if(e.target==m)close()};
  return{q:s=>m.querySelector(s),close};
}
const SCH_NAMES=[['ครูต๊อกแต๊ก','🐰'],['ครูชานม','🧋'],['ครูที','🐔'],['ครูมิดไนท์','🌙'],['ครูเป่าเปา','🧧'],['ครูตาหวาน','✨'],['ครูคิตตี้','🐈‍⬛']]; /* ชื่อครู + อิโมจิประจำตัว (ลงเวลาแทนได้ทันที) */
function bookModal(d,gm){
  if(!schMy&&!schMgr)return toast('เลือกอิโมจิของคุณก่อนลงเวลาสอน');
  if(d.bookings.length>=7)return toast('วันนี้ลงครูครบ 7 คนแล้ว');
  const fr=freeOf(d),lo=tmin(d.start),hi=tmin(d.end),opt=(a,b,sel)=>{let o='';for(let t=a;t<=b;t+=30)o+=`<option value="${tstr(t)}" ${t==sel?'selected':''}>${tstr(t)}</option>`;return o};
  const s0=fr[0]?fr[0][0]:lo,e0=fr[0]?Math.min(s0+60,fr[0][1]):lo+30;
  const{q,close}=schDialog(`<h2 style="margin-top:0">ลงเวลาสอน วัน${DN[d.day-1][1]} · ${esc(d.subject)}</h2>
  <p style="color:var(--mut);margin:0">ช่วงที่ว่าง: ${fr.map(x=>tstr(x[0])+'–'+tstr(x[1])).join(', ')||'ไม่มี'}</p>
  ${schMgr?`<label for="bt">ลงเวลาให้</label><select id="bt">${schTch.map(t=>`<option value="${t.id}" ${!gm&&(t.id==me.id||(!schMy&&t==schTch[0]))?'selected':''}>${esc(t.emoji)} ${esc(t.name)}${t.id==me.id?' (ฉัน)':''}</option>`).join('')}${SCH_NAMES.filter(([n,e])=>!schTch.some(t=>t.name==n||t.emoji==e)).map(([n,e])=>`<option value="__n:${esc(n)}">${e} ${esc(n)}</option>`).join('')}<option value="__g" ${gm?'selected':''}>➕ ครูคนอื่น (พิมพ์ชื่อเอง)</option></select>
  <div id="bgw" style="display:none"><div id="bnw"><label for="bg">ชื่อครู</label><input id="bg" maxlength="30" list="bgl" placeholder="เช่น ครูต๊อกแต๊ก" autocomplete="off"><datalist id="bgl">${schGst.map(g=>`<option value="${esc(g.name)}">`).join('')}</datalist></div>
  <label for="bge">อิโมจิ (ไม่บังคับ)</label><select id="bge"><option value="">ไม่ใช้อิโมจิ</option>${SEM.filter(e=>!schTch.some(t=>t.emoji==e)&&!schGst.some(g=>g.emoji==e)).map(e=>`<option value="${e}">${e}</option>`).join('')}</select></div>`:''}
  <label for="br">ตำแหน่ง</label><select id="br"><option value="">ครูผู้สอน</option><option value="ผู้ช่วย">ครูผู้ช่วย (ลงซ้อนเวลากับครูผู้สอนได้)</option></select>
  <div class="addr" style="margin-top:0"><div><label for="bs">เริ่ม</label><select id="bs">${opt(lo,hi-30,s0)}</select></div><div><label for="be">สิ้นสุด</label><select id="be">${opt(lo+30,hi,e0)}</select></div></div>
  <div class="err" id="er"></div><div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn gh" id="bcx">ยกเลิก</button><button class="btn" id="bsv">ลงเวลา</button></div>`);
  q('#bcx').onclick=close;q('#bs').focus();
  const gName=()=>{const v=q('#bt').value;return v=='__g'?q('#bg').value.trim():v.slice(4)};
  if(schMgr){const sel=q('#bt'),gw=q('#bgw'),gi=q('#bg'),ge=q('#bge'),nw=q('#bnw');
    const fill=()=>{const g=schGst.find(x=>x.name.toLowerCase()==gName().toLowerCase()),pe=sel.value.startsWith('__n:')?(SCH_NAMES.find(x=>x[0]==gName())||[])[1]:null,em=(g&&g.emoji)||pe;
      if(em){if(![...ge.options].some(o=>o.value==em))ge.add(new Option(em,em));ge.value=em;ge.disabled=true}else ge.disabled=false};
    const sync=()=>{const gs=sel.value=='__g'||sel.value.startsWith('__n:');gw.style.display=gs?'block':'none';nw.style.display=sel.value=='__g'?'block':'none';if(gs)fill()};
    sel.onchange=()=>{sync();if(sel.value=='__g')gi.focus()};sync();gi.oninput=fill}
  q('#bsv').onclick=async()=>{const er=q('#er'),st=q('#bs').value,en=q('#be').value;er.textContent='';
    if(tmin(en)<=tmin(st))return er.textContent='เวลาสิ้นสุดต้องหลังเวลาเริ่ม';
    const rl=q('#br').value,x=rl?null:d.bookings.find(b=>!b.role&&tmin(st)<tmin(b.end)&&tmin(b.start)<tmin(en));
    if(x)return er.textContent='ชนกับ '+x.emoji+' '+x.name+' ('+x.start+'–'+x.end+')';
    const gst=schMgr&&(q('#bt').value=='__g'||q('#bt').value.startsWith('__n:')),gn=gst?gName():'';
    if(gst&&!gn)return er.textContent='กรอกชื่อครู';
    const b=q('#bsv');b.disabled=true;const r=await sb.rpc('schedule_book',{p_day:d.day,p_start:st,p_end:en,p_teacher:schMgr&&!gst?q('#bt').value:null,p_guest:gst?gn:null,p_guest_emoji:gst&&q('#bge').value||null,p_role:rl});
    if(r.error){b.disabled=false;er.textContent=schErr(r.error.message);return}close();vSchedule()};
}
function dayModal(d){
  const{q,close}=schDialog(`<h2 style="margin-top:0">แก้ไขวัน${DN[d.day-1][1]}</h2>
  <label for="dsj">วิชา / กิจกรรม</label><input id="dsj" maxlength="60" value="${esc(d.subject)}">
  <label style="display:flex;gap:8px;align-items:center;font-weight:600"><input type="checkbox" id="drs" style="width:auto" ${d.rest?'checked':''}> วันหยุด / พักผ่อน (ไม่เปิดให้ลงเวลา)</label>
  <div class="addr" style="margin-top:0"><div><label for="dst">เวลาเริ่ม</label><input id="dst" type="time" value="${d.start}"></div><div><label for="den">เวลาสิ้นสุด</label><input id="den" type="time" value="${d.end}"></div></div>
  <div style="margin:4px 0 8px"><button type="button" class="btn gh" id="dadd">➕ เพิ่มชื่อครู</button><small style="color:var(--mut);margin-left:8px">พิมพ์ชื่อครูลงช่วงเวลาของวันนี้</small></div>
  <div class="err" id="er"></div><div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn gh" id="dcx">ยกเลิก</button><button class="btn" id="dsv">บันทึก</button></div>`);
  q('#dcx').onclick=close;q('#dsj').focus();
  q('#dadd').onclick=()=>{if(d.rest||q('#drs').checked)return q('#er').textContent='วันนี้เป็นวันหยุด เอาติ๊กวันหยุดออกแล้วกดบันทึกก่อน จึงจะเพิ่มชื่อครูได้';close();bookModal(d,true)};
  q('#dsv').onclick=async()=>{const er=q('#er'),sj=q('#dsj').value.trim(),rs=q('#drs').checked,st=q('#dst').value,en=q('#den').value;er.textContent='';
    if(!sj&&!rs)return er.textContent='กรอกวิชาหรือกิจกรรม (หรือติ๊กวันหยุด)';
    if(!st||!en||tmin(en)<=tmin(st))return er.textContent='เวลาสิ้นสุดต้องหลังเวลาเริ่ม';
    const lost=d.bookings.filter(b=>rs||tmin(b.start)<tmin(st)||tmin(b.end)>tmin(en)).length;
    if(lost&&!confirm('การลงเวลาของครู '+lost+' รายการอยู่นอกช่วงใหม่/วันหยุด จะถูกลบ ดำเนินการต่อ?'))return;
    const b=q('#dsv');b.disabled=true;
    const x=await sb.rpc('schedule_set_day',{p_day:d.day,p_subject:sj,p_rest:rs,p_start:st,p_end:en});
    if(x.error){b.disabled=false;return er.textContent='บันทึกไม่สำเร็จ: '+x.error.message}close();vSchedule()};
}

/* ===== คลังแบบฝึกหัดของโรงเรียน ===== */
function exPrint(x,wa){
  let e=document.getElementById('expr');if(!e){e=document.createElement('div');e.id='expr';e.className='expr';document.body.appendChild(e)}
  e.innerHTML=`<h1>${esc(x.title)}</h1><div class="exm">${esc([x.subject,x.level].filter(Boolean).join(' · '))}</div>
  <div class="exn">ชื่อ-สกุล ................................................ ชั้น ........ เลขที่ ........</div>
  <div class="exb">${esc(x.body)}</div>${wa&&x.answers?`<h2>เฉลย</h2><div class="exb">${esc(x.answers)}</div>`:''}`;
  document.body.classList.add('pex');
  const done=()=>{document.body.classList.remove('pex');window.removeEventListener('afterprint',done)};
  window.addEventListener('afterprint',done);window.print();
}
async function exOpen(x){
  const r=await sb.rpc('exercise_html',{p_id:x.id});
  if(r.error||!r.data)return toast('เปิดแบบฝึกหัดไม่สำเร็จ');
  /* เปิดใน iframe แบบ sandbox (ไม่ให้หน้าของครูคนอื่นเข้าถึงบัญชีของเรา) + ตัวแทน localStorage ในหน่วยความจำ */
  const shim='<script>try{localStorage.getItem("x")}catch(e){var _m={};Object.defineProperty(window,"localStorage",{value:{getItem:function(k){return k in _m?_m[k]:null},setItem:function(k,v){_m[k]=String(v)},removeItem:function(k){delete _m[k]},clear:function(){_m={}}}})}</script>';
  let h=r.data;const m=h.match(/<head[^>]*>/i);h=m?h.replace(m[0],m[0]+shim):shim+h;
  const o=document.createElement('div');o.style.cssText='position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;background:#000';
  o.innerHTML='<div style="display:flex;gap:10px;align-items:center;padding:8px 12px;background:#1e1b4b;color:#fff"><b style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" id="xot"></b><button class="btn gh" id="xoc">✕ ปิด</button></div><iframe style="flex:1;border:0;width:100%;background:#fff" sandbox="allow-scripts allow-modals allow-popups allow-downloads"></iframe>';
  o.querySelector('#xot').textContent=x.title;o.querySelector('iframe').srcdoc=h;document.body.appendChild(o);
  const esk=e=>{if(e.key=='Escape')close()},close=()=>{document.removeEventListener('keydown',esk);o.remove()};
  document.addEventListener('keydown',esk);o.querySelector('#xoc').onclick=close;
}
function exView(x){
  const{q,close}=schDialog(`<h2 style="margin-top:0">${esc(x.title)}</h2>
  <div style="color:var(--mut);font-size:14px;margin-bottom:8px">${esc([x.subject,x.level].filter(Boolean).join(' · '))}${x.subject||x.level?' · ':''}โดย ${esc(x.author)}</div>
  <div style="white-space:pre-wrap;max-height:50vh;overflow:auto">${esc(x.body)||'<i>ยังไม่มีเนื้อหา</i>'}</div>
  ${x.answers?`<details style="margin-top:10px"><summary style="cursor:pointer;font-weight:700">ดูเฉลย</summary><div style="white-space:pre-wrap;margin-top:6px">${esc(x.answers)}</div></details>`:''}
  <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:14px"><button class="btn gh" id="xc">ปิด</button><button class="btn gh" id="xp">🖨️ พิมพ์โจทย์</button>${x.answers?'<button class="btn" id="xpa">🖨️ พิมพ์พร้อมเฉลย</button>':''}</div>`);
  q('#xc').onclick=close;q('#xp').onclick=()=>{close();exPrint(x,false)};
  if(q('#xpa'))q('#xpa').onclick=()=>{close();exPrint(x,true)};
}
function exEdit(x,subs){
  const{q,close}=schDialog(`<h2 style="margin-top:0">${x?'แก้ไข':'เพิ่ม'}แบบฝึกหัด</h2>
  <label for="et">ชื่อแบบฝึกหัด</label><input id="et" maxlength="100" value="${esc(x?x.title:'')}">
  <div class="addr"><div><label for="es">วิชา</label><input id="es" maxlength="40" list="esl" value="${esc(x?x.subject:'')}"><datalist id="esl">${subs.map(s=>`<option value="${esc(s)}">`).join('')}</datalist></div>
  <div><label for="el">ระดับชั้น</label><input id="el" maxlength="30" placeholder="เช่น ป.4" value="${esc(x?x.level:'')}"></div></div>
  <label for="eb">โจทย์</label><textarea id="eb" maxlength="8000" style="width:100%;min-height:180px">${esc(x?x.body:'')}</textarea>
  <label for="ea">เฉลย (ไม่บังคับ)</label><textarea id="ea" maxlength="8000" style="width:100%;min-height:90px">${esc(x?x.answers:'')}</textarea>
  <label for="ef">หน้า HTML แบบฝึกหัด (ไม่บังคับ)</label><input id="ef" type="file" accept=".html,.htm,text/html">
  ${x&&x.has_html?'<small style="color:var(--mut)">มีไฟล์ HTML แนบอยู่แล้ว เลือกไฟล์ใหม่เพื่อแทนที่</small><label style="display:flex;gap:8px;align-items:center;font-weight:600"><input type="checkbox" id="erm" style="width:auto"> ลบไฟล์ HTML เดิม</label>':''}
  <div class="err" id="er"></div><div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn gh" id="ecx">ยกเลิก</button><button class="btn" id="esv">บันทึก</button></div>`);
  q('#ecx').onclick=close;q('#et').focus();
  q('#esv').onclick=async()=>{const er=q('#er'),t=q('#et').value.trim();er.textContent='';
    if(!t)return er.textContent='กรอกชื่อแบบฝึกหัด';
    let ht=null;const fl=q('#ef').files[0];
    if(fl){if(fl.size>1400000)return er.textContent='ไฟล์ใหญ่เกิน 1.4 MB';try{ht=await fl.text()}catch(e){return er.textContent='อ่านไฟล์ไม่ได้'}}
    else if(q('#erm')&&q('#erm').checked)ht='';
    const b=q('#esv');b.disabled=true;
    const r=await sb.rpc('exercise_save',{p_id:x?x.id:null,p_title:t,p_subject:q('#es').value,p_level:q('#el').value,p_body:q('#eb').value,p_answers:q('#ea').value,p_html:ht});
    if(r.error){b.disabled=false;return er.textContent=/FORBIDDEN/.test(r.error.message)?'ไม่มีสิทธิ์แก้ไขรายการนี้':'บันทึกไม่สำเร็จ: '+r.error.message}
    close();vExercises()};
}
async function vExercises(){
  $('#app').innerHTML=nav('create')+'<main><p style="color:var(--mut)">กำลังโหลด...</p></main>';
  const r=await sb.rpc('exercise_list');
  if(r.error||!r.data){$('#app').innerHTML=nav('create')+'<main><div class="card"><h2 style="margin-top:0">ยังใช้คลังแบบฝึกหัดไม่ได้</h2><p>ต้องรัน exercises.sql ใน Supabase ก่อน (ดู SETUP.md)</p><a class="btn gh" href="create.html" style="text-decoration:none">← กลับ</a></div></main>';return}
  const all=r.data.items||[],subs=[...new Set(all.map(x=>x.subject).filter(Boolean))].sort();
  let fq='',fs='';
  $('#app').innerHTML=nav('create')+`<main><div class="noprint" style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:12px"><a class="btn gh" href="create.html" style="text-decoration:none">← กลับ</a><h1 style="margin:0">คลังแบบฝึกหัด</h1><button class="btn" id="xn" style="margin-left:auto">+ เพิ่มแบบฝึกหัด</button></div>
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px"><input id="xq" placeholder="ค้นหา ชื่อ วิชา หรือเนื้อหา" style="flex:1;min-width:200px"><select id="xs"><option value="">ทุกวิชา</option>${subs.map(s=>`<option value="${esc(s)}">${esc(s)}</option>`).join('')}</select></div>
  <div id="xl"></div></main>`;
  const BIS=[['practice.html','✍️','ฝึกเขียนภาษาจีน','แบบฝึกหัดคัดจีนและพินอิน พร้อมเสียงอ่าน','จีน พินอิน'],['thai.html','🔤','ฝึกเขียนภาษาไทย','คัดพยัญชนะ สระ วรรณยุกต์ และเลขไทย','ไทย พยัญชนะ สระ วรรณยุกต์ เลขไทย'],['math.html','🧮','แบบฝึกหัดคณิตศาสตร์','บวก ลบ คูณ หาร โจทย์สุ่มใหม่ ตรวจให้ทันที พิมพ์เป็นใบงานได้','คณิต คณิตศาสตร์ บวก ลบ คูณ หาร ใบงาน'],['japanese.html','🎌','ฝึกเขียนภาษาญี่ปุ่น','คัดฮิรางานะ คาตาคานะ และคันจิพื้นฐาน','ญี่ปุ่น ฮิรางานะ คาตาคานะ คันจิ'],['korean.html','한','ฝึกเขียนภาษาเกาหลี','คัดพยัญชนะ สระ พยางค์ และคำพื้นฐานฮันกึล','เกาหลี ฮันกึล พยัญชนะ สระ พยางค์'],['indonesian.html','Aa','ฝึกเขียนภาษาอินโดนีเซีย','คัดตัวอักษร ตัวเลข คำทักทาย และวันในสัปดาห์','อินโดนีเซีย อินโด ตัวอักษร ละติน ตัวเลข วัน']];
  const BIH=k=>fs?'':BIS.filter(b=>!k||(b[2]+' '+b[4]).includes(k)).map(b=>`<button class="type" data-xb="${b[0]}" style="width:100%;text-align:left;margin-bottom:10px"><span class="ico">${b[1]}</span><div><b>${b[2]}</b><span>${b[3]}</span></div></button>`).join('');
  const list=()=>{const k=fq.toLowerCase(),f=all.filter(x=>(!fs||x.subject==fs)&&(!k||(x.title+' '+x.subject+' '+x.level+' '+x.body).toLowerCase().includes(k)));
    $('#xl').innerHTML=BIH(k)+(f.length?f.map(x=>`<div class="card" style="margin-bottom:10px"><div style="display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap"><div style="flex:1;min-width:200px"><b style="font-size:17px">${esc(x.title)}</b>
    <div style="color:var(--mut);font-size:14px">${esc([x.subject,x.level].filter(Boolean).join(' · '))}${x.subject||x.level?' · ':''}โดย ${esc(x.author)}${x.answers?' · มีเฉลย':''}${x.has_html?' · 🧩 หน้าเว็บ':''}</div></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" data-xv="${x.id}">${x.has_html?'▶ เปิดทำ':'เปิดดู'}</button>${x.has_html?'':`<button class="btn gh" data-xp="${x.id}">🖨️ พิมพ์</button>`}${x.can_edit?`<button class="btn gh" data-xe="${x.id}">แก้ไข</button><button class="btn gh" data-xd="${x.id}">ลบ</button>`:''}</div></div></div>`).join(''):'<p style="color:var(--mut)">'+(all.length?'ไม่พบแบบฝึกหัดที่ค้นหา':'ยังไม่มีแบบฝึกหัด กด “เพิ่มแบบฝึกหัด” เพื่อเพิ่มอันแรก')+'</p>');
    document.querySelectorAll('[data-xb]').forEach(b=>b.onclick=()=>go(b.dataset.xb+'?from=ex'));
    const by=id=>all.find(x=>x.id==id);
    document.querySelectorAll('[data-xv]').forEach(b=>b.onclick=()=>{const x=by(b.dataset.xv);x.has_html?exOpen(x):exView(x)});
    document.querySelectorAll('[data-xp]').forEach(b=>b.onclick=()=>exPrint(by(b.dataset.xp),true));
    document.querySelectorAll('[data-xe]').forEach(b=>b.onclick=()=>exEdit(by(b.dataset.xe),subs));
    document.querySelectorAll('[data-xd]').forEach(b=>b.onclick=async()=>{if(!confirm('ลบแบบฝึกหัดนี้?'))return;b.disabled=true;
      const d=await sb.rpc('exercise_delete',{p_id:b.dataset.xd});if(d.error){b.disabled=false;return toast('ลบไม่สำเร็จ: '+d.error.message)}vExercises()})};
  $('#xq').oninput=e=>{fq=e.target.value.trim();list()};$('#xs').onchange=e=>{fs=e.target.value;list()};
  $('#xn').onclick=()=>exEdit(null,subs);list();
}

/* ===== คะแนนและผลการเล่นย้อนหลัง ===== */
async function fetchAll(mk){let out=[],from=0;for(;;){const{data,error}=await mk().range(from,from+999);if(error)throw error;out=out.concat(data||[]);if(!data||data.length<1000)break;from+=1000}return out}
async function vScores(){
  $('#app').innerHTML=nav('scores')+'<main><p style="color:var(--mut)">กำลังโหลด...</p></main>';
  const fmt=x=>new Date(x).toLocaleString('th-TH',{dateStyle:'medium',timeStyle:'short'});
  let rooms,players,ctitle={};
  try{
    rooms=await fetchAll(()=>sb.from('rooms').select('pin,title,questions,created_at,closed_at,course_id').order('created_at',{ascending:false}).order('pin'));
    const cr=await sb.from('courses').select('id,title');ctitle=Object.fromEntries((cr.data||[]).map(c=>[c.id,c.title]));
    const pins=rooms.map(r=>r.pin);players=[];
    for(let i=0;i<pins.length;i+=100){const sl=pins.slice(i,i+100);players=players.concat(await fetchAll(()=>sb.from('players').select('pin,score').in('pin',sl).order('id')))}
  }catch(e){
    $('#app').innerHTML=nav('scores')+`<main><div class="card"><h2 style="margin-top:0">ยังดูคะแนนไม่ได้</h2><p style="color:var(--mut)">${/closed_at/.test(e.message||'')?'ต้องรัน schema.sql ใหม่ใน Supabase ก่อน (ดู SETUP.md หัวข้อ คะแนน)':esc(e.message||'โหลดไม่สำเร็จ')}</p></div></main>`;return}
  const by={};players.forEach(p=>(by[p.pin]=by[p.pin]||[]).push(p.score));
  const list=()=>{
    $('#app').innerHTML=nav('scores')+`<main><h1>📊 คะแนนและผลการเล่น</h1><p style="color:var(--mut);margin-top:-8px">ผลจากห้องเกมที่ครูเริ่ม และควิซที่นักเรียนเล่นในคอร์ส</p>
    <div class="card">${rooms.length?rooms.map(r=>{const a=by[r.pin]||[],n=a.length;return `<div class="row"><div><b>${esc(r.title||'ไม่มีชื่อ')}</b> ${r.course_id?'<span class="rk">🎓 '+esc(ctitle[r.course_id]||'คอร์ส')+'</span>':r.closed_at?'':'<span class="rk">เปิดอยู่</span>'}<div style="color:var(--mut);font-size:14px">${fmt(r.created_at)} · ${r.course_id?'':'PIN '+r.pin+' · '}ผู้เล่น ${n} คน${n?` · เฉลี่ย ${Math.round(a.reduce((x,y)=>x+y,0)/n)} · สูงสุด ${Math.max(...a)}`:''}</div></div><button class="btn" data-v="${r.pin}">ดูคะแนน</button></div>`}).join(''):'<p style="color:var(--mut)">ยังไม่มีผลการเล่น กดปุ่ม “เริ่มเกม” ในหน้าสร้าง แล้วให้นักเรียนเข้าห้องด้วยรหัส PIN</p>'}</div></main>`;
    document.querySelectorAll('[data-v]').forEach(b=>b.onclick=()=>detail(b.dataset.v));
  };
  async function detail(pin){
    const r=rooms.find(x=>x.pin==pin);if(!r)return list();
    history.replaceState(null,'','scores.html?pin='+pin);
    $('#app').innerHTML=nav('scores')+`<main><div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:16px"><button class="btn gh" id="bk">← กลับ</button><h1 style="margin:0">${esc(r.title||'ไม่มีชื่อ')}</h1></div><div class="card" id="det" style="color:var(--mut)">กำลังโหลดคะแนน...</div></main>`;
    $('#bk').onclick=()=>{history.replaceState(null,'','scores.html');list()};
    let ps,ans=[];
    try{
      ps=await fetchAll(()=>sb.from('players').select('id,nickname,score').eq('pin',pin).order('score',{ascending:false}).order('id'));
      for(let i=0;i<ps.length;i+=100){const sl=ps.slice(i,i+100).map(p=>p.id);ans=ans.concat(await fetchAll(()=>sb.from('answers').select('player_id,q_index,choice').in('player_id',sl).order('player_id').order('q_index')))}
    }catch(e){$('#det').textContent='โหลดไม่สำเร็จ: '+(e.message||'');return}
    const qs=r.questions||[],N=qs.length,ok={},qa=qs.map(()=>({a:0,c:0}));
    const ch={};
    ans.forEach(a=>{if(a.choice==null||!qs[a.q_index])return;(ch[a.player_id]=ch[a.player_id]||{})[a.q_index]=a.choice;const good=a.choice===qs[a.q_index].c;(ok[a.player_id]=ok[a.player_id]||{})[a.q_index]=good;qa[a.q_index].a++;if(good)qa[a.q_index].c++});
    const cc=p=>Object.values(ok[p.id]||{}).filter(Boolean).length;
    let rk=0;const rows=ps.map((p,i)=>{if(i==0||p.score!=ps[i-1].score)rk=i+1;return{rk,p}});
    const n=ps.length,avg=n?Math.round(ps.reduce((x,p)=>x+p.score,0)/n):0;
    $('#det').style.color='';
    $('#det').innerHTML=`<div style="display:flex;gap:16px;flex-wrap:wrap;margin-bottom:12px"><span>ผู้เล่น <b>${n}</b> คน</span><span>คะแนนเฉลี่ย <b>${avg}</b></span><span>สูงสุด <b>${n?ps[0].score:0}</b></span><span>${N} คำถาม</span><span style="color:var(--mut)">${fmt(r.created_at)} · ${r.course_id?'คอร์ส '+esc(ctitle[r.course_id]||''):'PIN '+r.pin+' · '+(r.closed_at?'ปิดแล้ว':'ยังเปิดอยู่')}</span></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px"><button class="btn" id="csv"${n?'':' disabled'}>⬇ ดาวน์โหลด CSV</button><button class="btn gh" id="rf">รีเฟรช</button>${r.closed_at||r.course_id?'':'<button class="btn gh" id="cl">ปิดห้อง</button>'}<button class="btn rd" id="del">ลบผลนี้</button></div>
    <h2 style="margin:0 0 4px">อันดับ</h2><p style="margin:0 0 8px;font-size:14px;color:var(--mut)">✓ ถูก · ✗ ผิด/หมดเวลา · – ไม่ได้ตอบ (เอาเมาส์ชี้เลขข้อเพื่อดูคำถาม · กดชื่อนักเรียนเพื่อดูรายละเอียดรายข้อ)</p>${n?`<div style="overflow-x:auto"><table class="tb"><thead><tr><th>#</th><th>นักเรียน</th><th>คะแนน</th><th>ตอบถูก</th>${qs.map((q,i)=>`<th title="${esc(String(q.q||'').slice(0,80))}" style="text-align:center">${i+1}</th>`).join('')}</tr></thead><tbody>${rows.map(({rk,p})=>`<tr><td>${rk}</td><td><a href="#" class="pl" data-pl="${p.id}" style="font-weight:700">${esc(p.nickname)}</a></td><td><b>${p.score}</b></td><td>${cc(p)}/${N}</td>${qs.map((_,i)=>{const v=(ok[p.id]||{})[i];return `<td style="text-align:center;font-weight:700;color:${v?'#1f9d7a':'#d02a7e'}">${v==null?'<span style="color:var(--mut)">–</span>':v?'✓':'✗'}</td>`}).join('')}</tr>`).join('')}</tbody></table></div>`:'<p style="color:var(--mut)">ยังไม่มีนักเรียนเข้าห้องนี้</p>'}`;
    const pdlg=p=>{const{q,close}=schDialog(`<h2 style="margin-top:0">${esc(p.nickname)}</h2><p style="color:var(--mut);margin:0 0 12px">คะแนน <b>${p.score}</b> · ตอบถูก <b>${cc(p)}/${N}</b></p>
      <div style="max-height:60vh;overflow:auto">${qs.map((qq,i)=>{const c=(ch[p.id]||{})[i],v=(ok[p.id]||{})[i],opt=k=>esc(String((qq.a||[])[k]??''));
        return `<div style="padding:10px 0;border-top:1px solid var(--bd);display:flex;gap:10px"><b style="min-width:20px;color:${v==null?'var(--mut)':v?'#1f9d7a':'#d02a7e'}">${v==null?'–':v?'✓':'✗'}</b><div style="flex:1;min-width:0"><b>${i+1}. ${esc(String(qq.q||''))}</b>
          <div style="font-size:14px;margin-top:4px;color:${v?'#1f9d7a':'#d02a7e'}">${c==null?'ไม่ได้ตอบ':'ตอบ: '+opt(c)}</div>${v?'':`<div style="font-size:14px;color:#1f9d7a">เฉลย: ${opt(qq.c)}</div>`}</div></div>`}).join('')}</div>
      <div style="text-align:right;margin-top:12px"><button class="btn gh" id="pcx">ปิด</button></div>`);q('#pcx').onclick=close};
    document.querySelectorAll('[data-pl]').forEach(a=>a.onclick=e=>{e.preventDefault();const p=ps.find(x=>x.id==a.dataset.pl);if(p)pdlg(p)});
    $('#rf').onclick=()=>detail(pin);
    if($('#csv'))$('#csv').onclick=()=>{const cell=v=>{v=String(v??'');return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
      const out=[['อันดับ','ชื่อ','คะแนน','ตอบถูก','จำนวนข้อ',...qs.map((_,i)=>'ข้อ '+(i+1))],...rows.map(({rk,p})=>[rk,p.nickname,p.score,cc(p),N,...qs.map((_,i)=>{const v=(ok[p.id]||{})[i];return v==null?'':v?1:0})])];
      const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\uFEFF'+out.map(x=>x.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
      a.download=(r.title||'scores').replace(/[\\/:*?"<>|]/g,'_')+'-'+pin+'.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
    if($('#cl'))$('#cl').onclick=async()=>{const t=new Date().toISOString(),{error}=await sb.from('rooms').update({closed_at:t}).eq('pin',pin);if(error)return toast('ปิดห้องไม่สำเร็จ: '+error.message);r.closed_at=t;if(hostPin==pin){hostPin=null;sv('qr_host',null)}detail(pin)};
    $('#del').onclick=async()=>{if(!confirm('ลบผลคะแนนของห้องนี้ถาวร? (กู้คืนไม่ได้)'))return;const{error}=await sb.from('rooms').delete().eq('pin',pin);if(error)return toast('ลบไม่สำเร็จ: '+error.message);if(hostPin==pin){hostPin=null;sv('qr_host',null)}toast('ลบแล้ว');vScores()};
  }
  const q=new URLSearchParams(location.search).get('pin');
  if(q&&rooms.some(r=>r.pin==q))detail(q);else list();
}

async function route(){try{await route0()}catch(e){console.error(e);showErr((e&&e.message)||String(e))}}
async function route0(){
  clearInterval(tm);
  const h=document.body.dataset.page;
  if(!READY){$('#app').innerHTML='<div class="center"><div class="card auth"><h1>ยังไม่ได้ตั้งค่า</h1><p>เปิดไฟล์ <b>config.js</b> แล้วใส่ Project URL และ anon key จาก Supabase (ดูขั้นตอนใน <b>SETUP.md</b>)</p></div></div>';return}
  if(!sb)return showErr(INITERR||'เชื่อมต่อ Supabase ไม่สำเร็จ ตรวจ config.js');
  if(h=='register'&&/[?&]reset\b/.test(location.search))return vReset();
  await loadMe();
  if((h=='create'||h=='editor'||h=='files'||h=='courses'||h=='schedule'||h=='board'||h=='scores'||h=='exercises'||h=='profile')&&!me)return go('register.html?login');
  if(h=='admin'){if(!me)return go('register.html?login');if(me.status!='approved')return vGate();if(!isAdm(me))return go('create.html')}
  if(me&&['create','editor','files','courses','schedule','board','scores','exercises'].includes(h)&&me.status!='approved')return vGate();
  if(h=='editor'){cur=ld('qr_cur',null);if(!cur)return go('create.html')}
  if(h=='register')mode=location.search.includes('login')?'login':'register';
  ({register:vRegister,create:vCreate,editor:vEditor,files:vFiles,courses:vCourses,schedule:vSchedule,exercises:vExercises,board:vBoard,scores:vScores,course:vCourse,profile:vProfile,admin:vAdmin,join:vJoin})[h]();
}
document.addEventListener('click',async e=>{const o=e.target.closest&&e.target.closest('#out');if(o){e.preventDefault();clearInterval(tm);await sb.auth.signOut();hostPin=null;sv('qr_host',null);go('register.html')}});
document.addEventListener('input',()=>{if(cur&&document.body.dataset.page=='editor')sv('qr_cur',cur)});
document.addEventListener('change',()=>{if(cur&&document.body.dataset.page=='editor')sv('qr_cur',cur)});
route();
