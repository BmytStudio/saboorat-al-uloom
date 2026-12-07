// فحص وضع «بطاقات: منطقة الإجابة»: الزر يبقى مضغوطاً، كل نقرة تضيف بطاقة، والضغط مرة أخرى يوقف.
const { spawn } = require('child_process');
const http = require('http'); const WebSocket = require('ws'); const fs=require('fs');
const url=process.argv[2], tag=process.argv[3]||'zn';
const W=+(process.env.W||1366), H=+(process.env.H||768);
const CHROME=process.env.HOME+'/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT=9300+Math.floor(Math.random()*600);
const chrome=spawn(CHROME,['--headless=new','--no-sandbox','--disable-gpu',`--remote-debugging-port=${PORT}`,`--user-data-dir=/tmp/cdpz-${Date.now()}`,`--window-size=${W},${H}`,'about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const getJSON=p=>new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>res(JSON.parse(d)))}).on('error',rej)});
(async()=>{
  let tabs; for(let i=0;i<60;i++){try{tabs=await getJSON('/json/list'); if(tabs.length)break;}catch(_){} await sleep(250);}
  const ws=new WebSocket(tabs[0].webSocketDebuggerUrl,{perMessageDeflate:false,maxPayload:2e8});
  let id=0; const pending=new Map(); const logs=[];
  ws.on('message',m=>{const s=JSON.parse(m); if(s.id&&pending.has(s.id)){pending.get(s.id)(s);pending.delete(s.id);}
    if(s.method==='Runtime.exceptionThrown') logs.push('EXC '+(s.params.exceptionDetails.exception?.description||'').split('\n')[0]);});
  const send=(me,pa={})=>new Promise(r=>{const i=++id;pending.set(i,r);ws.send(JSON.stringify({id:i,method:me,params:pa}))});
  const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});
    if(r.result?.exceptionDetails) return {err:r.result.exceptionDetails.text}; return r.result?.result?.value;};
  const shot=async n=>{const s=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(`${tag}-${n}.png`,Buffer.from(s.result.data,'base64'));};
  await new Promise(r=>ws.on('open',r)); await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url}); await sleep(7000);

  const state=()=>ev(`(()=>({tool:S.tool, active:document.querySelector('.tool[data-tool="zone"]').classList.contains('active'),
     grab:!document.querySelector('#zoneGrab').hidden, zones:(tab().zones||[]).length,
     dialog:!!document.querySelector('#zoneDialog'), labels:(tab().zones||[]).map(z=>z.label)}))()`);
  const tap=async(x,y)=>ev(`(()=>{const g=document.querySelector('#zoneGrab'),r=g.getBoundingClientRect();
     const opt={clientX:${x},clientY:${y},bubbles:true,pointerId:1,pointerType:'pen',isPrimary:true,pressure:.5,buttons:1};
     g.dispatchEvent(new PointerEvent('pointerdown',opt));
     g.dispatchEvent(new PointerEvent('pointerup',{...opt,buttons:0}));})()`);
  const typeLabel=async txt=>{ await sleep(350);
    await ev(`(()=>{const i=document.querySelector('#zLab'); i.value=${JSON.stringify(txt)};
      document.querySelector('#zOk').click(); return true;})()`); await sleep(300); };

  const s0=await state();
  await ev(`document.querySelector('.tool[data-tool="zone"]').click()`); await sleep(350);
  const s1=await state();
  await tap(420,300); await typeLabel('الميتوكوندريا');
  const s2=await state();
  await tap(760,420); await typeLabel('النواة');
  const s3=await state();
  await shot('1-sticky');
  // سحب مستطيل ما زال يعمل
  await ev(`(()=>{const g=document.querySelector('#zoneGrab');
    const mk=(t,x,y)=>new PointerEvent(t,{clientX:x,clientY:y,bubbles:true,pointerId:2,pointerType:'pen',isPrimary:true,pressure:.5,buttons:t==='pointerup'?0:1});
    g.dispatchEvent(mk('pointerdown',300,560)); g.dispatchEvent(mk('pointermove',480,640)); g.dispatchEvent(mk('pointerup',480,640));})()`);
  await typeLabel('الغشاء');
  const s4=await state();
  await ev(`document.querySelector('.tool[data-tool="zone"]').click()`); await sleep(350);
  const s5=await state();
  await tap(500,500); await sleep(300);
  const s6=await state();
  await shot('2-off');
  console.log(JSON.stringify({before:s0, on:s1, afterFirst:s2, afterSecond:s3, afterDrag:s4, off:s5, tapWhenOff:s6, logs},null,1));
  ws.close(); chrome.kill(); process.exit(0);
})().catch(e=>{console.error('ERR',e);chrome.kill();process.exit(1)});
