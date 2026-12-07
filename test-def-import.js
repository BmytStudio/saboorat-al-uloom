const { spawn } = require('child_process');
const http=require('http'); const WebSocket=require('ws'); const fs=require('fs');
const url=process.argv[2], tag=process.argv[3]||'fx';
const CHROME=process.env.HOME+'/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT=9300+Math.floor(Math.random()*500);
const chrome=spawn(CHROME,['--headless=new','--no-sandbox','--disable-gpu',`--remote-debugging-port=${PORT}`,`--user-data-dir=/tmp/cdpfx-${Date.now()}`,'--window-size=1366,768','about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const getJSON=p=>new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>res(JSON.parse(d)))}).on('error',rej)});
(async()=>{
  let tabs; for(let i=0;i<60;i++){try{tabs=await getJSON('/json/list'); if(tabs.length)break;}catch(_){} await sleep(250);}
  const ws=new WebSocket(tabs[0].webSocketDebuggerUrl,{perMessageDeflate:false,maxPayload:3e8});
  let id=0; const pending=new Map(); const logs=[];
  ws.on('message',m=>{const s=JSON.parse(m); if(s.id&&pending.has(s.id)){pending.get(s.id)(s);pending.delete(s.id);}
    if(s.method==='Runtime.exceptionThrown') logs.push(String(s.params.exceptionDetails.exception?.description||'').split('\n')[0]);});
  const send=(me,pa={})=>new Promise(r=>{const i=++id;pending.set(i,r);ws.send(JSON.stringify({id:i,method:me,params:pa}))});
  const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});
    if(r.result?.exceptionDetails) return {ERR:r.result.exceptionDetails.exception?.description}; return r.result?.result?.value;};
  const shot=async n=>{const s=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(`${tag}-${n}.png`,Buffer.from(s.result.data,'base64'));};
  await new Promise(r=>ws.on('open',r)); await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url}); await sleep(7000);

  const out={};
  // خريطة بأشكال مختلفة وكلها بسطر تعريف
  await ev(`(()=>{document.querySelector('.tool[data-tool="map"]').click();
    const t=tab(); mapCfg().fill=true;
    const mk=(id,text,shape,def,w,h)=>({id,x:0,y:0,w:w||190,h:h||80,text,shape,color:null,rel:'',def});
    t.nodes=[mk('a','الخلية','rect','أصغر وحدة بناء'),mk('b','النواة','oval','مركز التحكم'),mk('c','السيتوبلازم','cloud','وسط الخلية',215,98),
      mk('d','الغشاء','hex','حدود الخلية',200,90),mk('e','الميتوكوندريا','tri','تنتج الطاقة',190,120),mk('f','الرايبوسومات','diamond','تبني البروتين',190,116)];
    t.links=[{a:'a',b:'b'},{a:'a',b:'c'},{a:'a',b:'d'},{a:'d',b:'e'},{a:'d',b:'f'}];
    S.mapSel=null; MAP_PICK=[]; autoLayout('tree'); document.querySelector('#hint').style.display='none'; return true;})()`);
  await sleep(800);
  out.geom=await ev(`Array.from(document.querySelectorAll('#nodes .node')).map(el=>{
     const r=el.getBoundingClientRect(), d=el.querySelector('.dfn').getBoundingClientRect();
     return {sh:el.className.split('s-')[1].split(' ')[0], cardBottom:Math.round(r.bottom*10)/10, dfnCenter:Math.round((d.top+d.height/2)*10)/10, diff:Math.round(((d.top+d.height/2)-r.bottom)*10)/10};})`);
  await shot('1-defs');
  // العين عند التحديد
  await ev(`(()=>{const n=tab().nodes.find(x=>x.text==='الغشاء'); S.mapSel=n.id; MAP_PICK=[n.id]; renderNodes(); return true;})()`); await sleep(300);
  out.eye=await ev(`(()=>{const el=document.querySelector('.node[data-id="'+S.mapSel+'"]');
    const ne=el.querySelector('.ne'); return {has:!!ne, op:ne&&getComputedStyle(ne).opacity, btn:document.querySelector('#mpEye').textContent, dis:document.querySelector('#mpEye').disabled};})()`);
  await shot('2-eye-sel');
  // اضغط العين
  await ev(`document.querySelector('.node[data-id="'+S.mapSel+'"] .ne').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:5}))`); await sleep(500);
  out.afterHide=await ev(`({dom:document.querySelectorAll('#nodes .node').length, col:tab().nodes.filter(n=>n.col).map(n=>n.text)})`);
  await shot('3-eye-hidden');
  await ev(`document.querySelector('#mpEye').click()`); await sleep(400);
  out.afterShow=await ev(`({dom:document.querySelectorAll('#nodes .node').length})`);

  // الاستيراد: حفظ ثم تحميل داخل الصفحة مع قياس الزمن
  const t0=Date.now();
  out.importTest=await ev(`(()=>{const d=lessonData(); const t=performance.now(); loadLessonObj(JSON.parse(JSON.stringify(d)));
     return {ms:Math.round(performance.now()-t), tabs:TABS.length, nodes:tab().nodes.length};})()`);
  out.importWall=Date.now()-t0;
  await sleep(400);
  out.afterImport=await ev(`({tabs:TABS.length, nodes:tab().nodes.length, texts:tab().nodes.map(n=>n.text).slice(0,6)})`);
  console.log(JSON.stringify({out, logs},null,1));
  ws.close(); chrome.kill(); process.exit(0);
})().catch(e=>{console.error('ERR',e);chrome.kill();process.exit(1)});
