// فحص الحاسبة: جمع/ضرب/قسمة/تربيع/جذر/أقواس/نسبة/ذاكرة/كسر
const { spawn } = require('child_process');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const url=process.argv[2], tag=process.argv[3]||'calc';
const W=+(process.env.W||1366), H=+(process.env.H||768);
const CHROME=process.env.HOME+'/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT=9300+Math.floor(Math.random()*600);
const chrome=spawn(CHROME,['--headless=new','--no-sandbox','--disable-gpu',`--remote-debugging-port=${PORT}`,`--user-data-dir=/tmp/cdpc-${Date.now()}`,`--window-size=${W},${H}`,'about:blank'],{stdio:'ignore'});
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
  await new Promise(r=>ws.on('open',r));
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url}); await sleep(7000);

  const press=async keys=>{ for(const k of keys){ await ev(`document.querySelector('#calcPanel [data-k="${k}"]').click()`); await sleep(60);} 
    return ev(`({expr:document.querySelector('#calcExpr').value, out:document.querySelector('#calcOut').textContent, mem:document.querySelector('#calcMemVal').textContent})`); };
  const open=async()=>{ await ev(`document.querySelector('#calcCard').click()`); await sleep(400); };
  const clr=async()=>{ await press(['C']); };

  await open();
  const geo=await ev(`(()=>{const p=document.querySelector('#calcPanel'),r=p.getBoundingClientRect();return {rect:[Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)],btns:p.querySelectorAll('.calc-grid button').length,memBtns:p.querySelectorAll('.calc-memrow button').length,inView:r.left>=0&&r.top>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1};})()`);
  await shot('1-open');

  const r1=await press(['7','×','8','=']);                 // 56
  await clr(); const r2=await press(['9','−','1','2','=']); // -3
  await clr(); const r3=await press(['(','2','+','3',')','×','4','=']); // 20
  await clr(); const r4=await press(['7','sq','=']);        // 49
  await clr(); const r5=await press(['sqrt','8','1','=']);  // 9
  await clr(); const r6=await press(['5','0','pct']);       // 0.5
  await clr(); const r7=await press(['2','÷','0','=']);     // تعبير غير مكتمل → يبقى
  await clr(); const r8=await press(['1','2','m+','C','5','m-','C','mr']); // mem=12-5=7 → expr 7
  await clr(); const r9=await press(['3','÷','4','=']);     // 0.75
  const r10=await press(['frac']);                          // 3/4
  const r11=await press(['frac']);                          // 0.75
  await clr(); const r12=await ev(`(()=>{const i=document.querySelector('#calcExpr'); i.focus(); i.value='2+2*3'; i.dispatchEvent(new Event('input',{bubbles:true})); return document.querySelector('#calcOut').textContent;})()`);
  await shot('2-worked');
  console.log(JSON.stringify({geo, mul:r1, sub:r2, parens:r3, sq:r4, sqrt:r5, pct:r6, divZero:r7, mem:r8, fracDec:r9, decFrac:r10, back:r11, live:r12, logs},null,1));
  ws.close(); chrome.kill(); process.exit(0);
})().catch(e=>{console.error('ERR',e);chrome.kill();process.exit(1)});
