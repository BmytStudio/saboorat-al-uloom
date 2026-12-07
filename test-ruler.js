// فحص دورة المسطرة: أفقية ← طولية ← إخفاء، مع الرسم على الحافة.
const { spawn } = require('child_process');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const url=process.argv[2], tag=process.argv[3]||'rul';
const W=1366,H=768;
const CHROME=process.env.HOME+'/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT=9300+Math.floor(Math.random()*600);
const chrome=spawn(CHROME,['--headless=new','--no-sandbox','--disable-gpu',`--remote-debugging-port=${PORT}`,`--user-data-dir=/tmp/cdpr-${Date.now()}`,`--window-size=${W},${H}`,'about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const getJSON=p=>new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>res(JSON.parse(d)))}).on('error',rej)});
(async()=>{
  let tabs; for(let i=0;i<60;i++){try{tabs=await getJSON('/json/list'); if(tabs.length)break;}catch(_){} await sleep(250);}
  const ws=new WebSocket(tabs[0].webSocketDebuggerUrl,{perMessageDeflate:false,maxPayload:2e8});
  let id=0; const pending=new Map(); const logs=[];
  ws.on('message',m=>{const s=JSON.parse(m); if(s.id&&pending.has(s.id)){pending.get(s.id)(s);pending.delete(s.id);}
    if(s.method==='Runtime.exceptionThrown') logs.push('EXC '+(s.params.exceptionDetails.exception?.description||'').split('\n')[0]);});
  const send=(me,pa={})=>new Promise(r=>{const i=++id;pending.set(i,r);ws.send(JSON.stringify({id:i,method:me,params:pa}))});
  const ev=async x=>(await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true})).result?.result?.value;
  const shot=async n=>{const s=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(`${tag}-${n}.png`,Buffer.from(s.result.data,'base64'));};
  await new Promise(r=>ws.on('open',r));
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url}); await sleep(7000);
  const st=`(()=>({on:S.ruler.on, axis:S.ruler.axis, pos:Math.round(S.ruler.pos), active:document.querySelector('.tool[data-tool="ruler"]').classList.contains('active'), toast:document.querySelector('#toast').textContent}))()`;
  const click=async()=>{ await ev(`document.querySelector('.tool[data-tool="ruler"]').click()`); await sleep(350); return ev(st); };
  const s1=await click(); await shot('1-h');
  const s2=await click(); await shot('2-v');
  const s3=await click(); await shot('3-off');
  // رسم على الحافة الطولية: نعيدها طولية ونرسم خطاً أفقياً
  await click(); const s4=await ev(st);
  await click(); await sleep(300);
  const straight = await ev(`(async()=>{const c=document.querySelector('#inkCanvas'), r=c.getBoundingClientRect();
    const send=(t,x,y)=>c.dispatchEvent(new PointerEvent(t,{clientX:x,clientY:y,bubbles:true,pointerId:1,pointerType:'pen',buttons:t==='pointerup'?0:1,isPrimary:true,pressure:.6}));
    const v=tab().view, X=r.left+v.x+(S.ruler.pos*v.z);
    send('pointerdown',X,r.top+200); for(let i=1;i<=10;i++) send('pointermove',X+ (i%3),r.top+200+i*12); send('pointerup',X,r.top+330);
    await new Promise(z=>setTimeout(z,400));
    const sts=tab().strokes; const s=sts[sts.length-1];
    return {n:sts.length, pts:s.pts.slice(0,3).map(p=>[Math.round(p[0]),Math.round(p[1])]), kind:s.t};})()`);
  console.log(JSON.stringify({first:s1, second:s2, third:s3, fourth:s4, straightDraw:straight, logs},null,1));
  ws.close(); chrome.kill(); process.exit(0);
})().catch(e=>{console.error('ERR',e);chrome.kill();process.exit(1)});
