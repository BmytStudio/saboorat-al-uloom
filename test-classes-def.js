const { spawn } = require('child_process');
const http=require('http'); const WebSocket=require('ws'); const fs=require('fs');
const url=process.argv[2], tag=process.argv[3]||'cf';
const W=+(process.env.W||1366), H=+(process.env.H||768);
const CHROME=process.env.HOME+'/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT=9300+Math.floor(Math.random()*600);
const chrome=spawn(CHROME,['--headless=new','--no-sandbox','--disable-gpu',`--remote-debugging-port=${PORT}`,`--user-data-dir=/tmp/cdpcf-${Date.now()}`,`--window-size=${W},${H}`,'about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const getJSON=p=>new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>res(JSON.parse(d)))}).on('error',rej)});
(async()=>{
  let tabs; for(let i=0;i<60;i++){try{tabs=await getJSON('/json/list'); if(tabs.length)break;}catch(_){} await sleep(250);}
  const ws=new WebSocket(tabs[0].webSocketDebuggerUrl,{perMessageDeflate:false,maxPayload:2e8});
  let id=0; const pending=new Map(); const logs=[];
  ws.on('message',m=>{const s=JSON.parse(m); if(s.id&&pending.has(s.id)){pending.get(s.id)(s);pending.delete(s.id);}
    if(s.method==='Runtime.exceptionThrown') logs.push(String(s.params.exceptionDetails.exception?.description||'').split('\n')[0]);});
  const send=(me,pa={})=>new Promise(r=>{const i=++id;pending.set(i,r);ws.send(JSON.stringify({id:i,method:me,params:pa}))});
  const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});
    if(r.result?.exceptionDetails) return {ERR:r.result.exceptionDetails.exception?.description}; return r.result?.result?.value;};
  const shot=async n=>{const s=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(`${tag}-${n}.png`,Buffer.from(s.result.data,'base64'));};
  await new Promise(r=>ws.on('open',r)); await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url}); await sleep(7000);

  const out={};
  // ===== العجلة والفصول =====
  await ev(`document.querySelector('#wheelCard').click()`); await sleep(500);
  await ev(`(()=>{const t=document.querySelector('#namesTa'); t.value='أحمد الغامدي\\nسارة العتيبي\\nخالد الشهري'; document.querySelector('#saveNames').click(); return true;})()`); await sleep(400);
  out.classA=await ev(`({names:S.names.slice(), classes:S.classes.map(c=>[c.name,c.names.length]), cls:activeClass().name, stored:JSON.parse(localStorage.getItem('sci-classes')||'null')})`);
  // فصل جديد
  await ev(`window.prompt=()=>'الفصل ب'; window.confirm=()=>true; document.querySelector('#classNew').click()`); await sleep(400);
  await ev(`(()=>{const t=document.querySelector('#namesTa'); t.value='نورة\\nريم'; document.querySelector('#saveNames').click(); return true;})()`); await sleep(400);
  out.afterNew=await ev(`({cls:activeClass().name, names:S.names.slice(), classes:S.classes.map(c=>[c.name,c.names.length]), dock:document.querySelector('#wheelCount').textContent, lbl:document.querySelector('#wheelClassLbl').textContent})`);
  // رجوع للفصل الأول
  await ev(`(()=>{const sel=document.querySelector('#classSel'); sel.value=S.classes[0].id; sel.dispatchEvent(new Event('change',{bubbles:true}));})()`); await sleep(400);
  out.backA=await ev(`({cls:activeClass().name, names:S.names.slice(), dock:document.querySelector('#wheelCount').textContent})`);
  // إعادة تحميل: هل بقي الفصلان؟
  await send('Page.reload'); await sleep(6500);
  out.afterReload=await ev(`({classes:S.classes.map(c=>[c.name,c.names.length]), cls:activeClass().name, names:S.names.slice(), opts:Array.from(document.querySelectorAll('#classSel option')).map(o=>o.textContent)})`);
  // حذف الفصل ب
  await ev(`document.querySelector('#wheelCard').click()`); await sleep(400);
  await ev(`(()=>{const sel=document.querySelector('#classSel'); sel.value=S.classes[1].id; sel.dispatchEvent(new Event('change',{bubbles:true}));})()`); await sleep(300);
  await ev(`window.confirm=()=>true; document.querySelector('#classDel').click()`); await sleep(400);
  out.afterDel=await ev(`({classes:S.classes.map(c=>[c.name,c.names.length]), cls:activeClass().name, names:S.names.slice(), stored:JSON.parse(localStorage.getItem('sci-classes')).classes.map(c=>c.name)})`);

  // ===== سطر التعريف =====
  await ev(`(()=>{document.querySelectorAll('.panel').forEach(p=>p.hidden=true); document.querySelector('.tool[data-tool="map"]').click();
    document.querySelector('#viewport').dispatchEvent(new MouseEvent('dblclick',{clientX:430,clientY:260,bubbles:true})); return true;})()`); await sleep(600);
  await ev(`(()=>{const a=document.activeElement; if(a&&a.isContentEditable){a.textContent='الخلية';a.dispatchEvent(new Event('input',{bubbles:true}));a.blur();} return true;})()`); await sleep(300);
  await ev(`__sel=tab().nodes[0].id; S.mapSel=__sel; MAP_PICK=[__sel]; renderNodes(); true`); await sleep(300);
  await ev(`(()=>{const d=document.querySelector('#mpDef'); d.value='وحدة بناء الكائن الحي'; d.dispatchEvent(new Event('input',{bubbles:true})); return true;})()`); await sleep(400);
  out.def=await ev(`(()=>{const el=document.querySelector('#nodes .node'); const df=el.querySelector('.dfn');
    return {hasDef:el.classList.contains('has-def'), text:df&&df.textContent, color:df&&getComputedStyle(df).color, bg:df&&getComputedStyle(df).backgroundColor,
      blur:df&&getComputedStyle(df).backdropFilter, radius:df&&getComputedStyle(df).borderRadius, defField:document.querySelector('#mpDef').value,
      stored:tab().nodes[0].def};})()`);
  await shot('1-def');
  // لون مخصص
  await ev(`(()=>{const c=document.querySelector('#mpDefColor'); c.value='#0E7C86'; c.dispatchEvent(new Event('input',{bubbles:true})); return true;})()`); await sleep(400);
  out.defColor=await ev(`getComputedStyle(document.querySelector('#nodes .dfn')).color`);
  // تحديد متعدد: حقل التعريف معطل
  await ev(`(()=>{document.querySelector('#viewport').dispatchEvent(new MouseEvent('dblclick',{clientX:760,clientY:420,bubbles:true})); return true;})()`); await sleep(500);
  await ev(`(()=>{const a=document.activeElement; if(a&&a.isContentEditable){a.textContent='النواة';a.dispatchEvent(new Event('input',{bubbles:true}));a.blur();} return true;})()`); await sleep(300);
  await ev(`MAP_PICK=[tab().nodes[0].id,tab().nodes[1].id]; renderNodes(); true`); await sleep(300);
  out.multiDefDisabled=await ev(`document.querySelector('#mpDef').disabled`);
  console.log(JSON.stringify({out, logs},null,1));
  ws.close(); chrome.kill(); process.exit(0);
})().catch(e=>{console.error('ERR',e);chrome.kill();process.exit(1)});
