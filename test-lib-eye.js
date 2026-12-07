const { spawn } = require('child_process');
const http=require('http'); const WebSocket=require('ws'); const fs=require('fs');
const url=process.argv[2], tag=process.argv[3]||'lb';
const W=1366,H=768;
const CHROME=process.env.HOME+'/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT=9300+Math.floor(Math.random()*600);
const chrome=spawn(CHROME,['--headless=new','--no-sandbox','--disable-gpu',`--remote-debugging-port=${PORT}`,`--user-data-dir=/tmp/cdpl-${Date.now()}`,`--window-size=${W},${H}`,'about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const getJSON=p=>new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>res(JSON.parse(d)))}).on('error',rej)});
(async()=>{
  let tabs; for(let i=0;i<60;i++){try{tabs=await getJSON('/json/list'); if(tabs.length)break;}catch(_){} await sleep(250);}
  const ws=new WebSocket(tabs[0].webSocketDebuggerUrl,{perMessageDeflate:false,maxPayload:5e8});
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
  // ===== خريطة ثلاثية المستويات =====
  await ev(`(()=>{document.querySelector('.tool[data-tool="map"]').click();
    const t=tab(); const mk=(id,text)=>({id,x:0,y:0,w:184,h:66,text,shape:'rect',color:null,rel:''});
    t.nodes=[mk('a','الخلية'),mk('b','النواة'),mk('c','النوية'),mk('d','الميتوكوندريا')];
    t.links=[{a:'a',b:'b'},{a:'b',b:'c'},{a:'a',b:'d'}];
    autoLayout('tree'); document.querySelector('#hint').style.display='none'; return true;})()`);
  await sleep(700);
  out.before=await ev(`({dom:document.querySelectorAll('#nodes .node').length, links:tab().links.length})`);
  // اخفِ فرع النواة (فهرس 1)
  let r=await ev(`(()=>{const b=document.querySelectorAll('#nodes .node')[1].querySelector('.ne'); if(!b) return 'no-eye'; b.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:3})); return true;})()`);
  await sleep(500);
  out.hide={btn:r, dom:await ev(`document.querySelectorAll('#nodes .node').length`), col:await ev(`tab().nodes.map(n=>!!n.col)`)};
  await shot('1-hidden');
  // أظهره
  await ev(`(()=>{const b=document.querySelectorAll('#nodes .node .ne'); const t=tab().nodes.find(n=>n.id==='b'); const el=document.querySelector('.node[data-id="b"] .ne'); el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:4})); return true;})()`);
  await sleep(500);
  out.show={dom:await ev(`document.querySelectorAll('#nodes .node').length`), col:await ev(`tab().nodes.map(n=>!!n.col)`)};

  // ===== المكتبة =====
  await ev(`window.prompt=()=>'خريطة الخلية'; document.querySelector('#libOpenBtn').click();`); await sleep(400);
  await ev(`document.querySelector('#libSaveBtn').click()`); await sleep(500);
  out.lib1=await ev(`({stored:(JSON.parse(localStorage.getItem('sci-library')||'[]')).map(x=>[x.name,(x.data.nodes||[]).length]), rows:document.querySelectorAll('#libList .lrow').length, hidden:document.querySelector('#libView').hidden})`);
  await ev(`document.querySelector('#libClose').click()`); await sleep(200);
  // فتح بتبويب جديد
  await ev(`document.querySelector('#libOpenBtn').click()`); await sleep(300);
  await ev(`document.querySelectorAll('#libList .lrow button')[0].click()`); await sleep(700);
  out.open=await ev(`({tabs:TABS.length, nodes:tab().nodes.length, name:tab().name, libHidden:document.querySelector('#libView').hidden})`);
  await shot('2-opened');
  // تصدير ملف (اعتراض التنزيل)
  await ev(`window.__dl=null; const _d=window.downloadBlob; window.downloadBlob=(b,n)=>{ b.text().then(t=>window.__dl={n, len:t.length, txt:t}); return b; }; true`);
  await ev(`document.querySelector('#libOpenBtn').click()`); await sleep(300);
  await ev(`document.querySelectorAll('#libList .lrow button')[1].click()`); await sleep(600);
  out.exportFile=await ev(`window.__dl? {name:window.__dl.n, len:window.__dl.len} : null`);
  // حذف
  await ev(`window.confirm=()=>true; document.querySelectorAll('#libList .lrow button')[2].click()`); await sleep(400);
  out.afterDel=await ev(`({stored:(JSON.parse(localStorage.getItem('sci-library')||'[]')).length, rows:document.querySelectorAll('#libList .lrow').length})`);
  await ev(`document.querySelector('#libClose').click()`); await sleep(200);

  // ===== نسخة تعمل مباشرة =====
  await ev(`document.querySelector('#libOpenBtn').click()`); await sleep(200);
  await ev(`document.querySelector('#libSaveBtn').click()`); await sleep(400);
  await ev(`document.querySelector('#libClose').click()`); await sleep(200);
  await ev(`window.__dl=null; window.downloadBlob=(b,n)=>{ b.text().then(t=>window.__dl={n,len:t.length,txt:t}); return b; }; true`);
  await ev(`document.querySelector('#fileCard').click()`); await sleep(400);
  await ev(`document.querySelector('#expStandalone').click()`); await sleep(2500);
  out.standalone=await ev(`window.__dl? {name:window.__dl.n, len:window.__dl.len, hasSeed:window.__dl.txt.indexOf('lessonSeed')>0, seedTabs:(()=>{try{const m=window.__dl.txt.match(/<script id="lessonSeed"[^>]*>([\\s\\S]*?)<\\/script>/); return JSON.parse(m[1]).tabs.length;}catch(e){return 'parse-fail'}})()} : null`);
  if(out.standalone && out.standalone.len){
    const txt=await ev(`window.__dl.txt`);
    fs.writeFileSync('/tmp/standalone-test.html', txt);
    out.standaloneFile=fs.statSync('/tmp/standalone-test.html').size;
  }
  console.log(JSON.stringify({out, logs},null,1));
  ws.close(); chrome.kill(); process.exit(0);
})().catch(e=>{console.error('ERR',e);chrome.kill();process.exit(1)});
