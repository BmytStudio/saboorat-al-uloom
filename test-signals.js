// فحص إشارات الصف: ملء الشاشة ← تصغير للزاوية ← إغلاق، وبطاقة مخصصة بلون.
const { spawn } = require('child_process');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const url=process.argv[2], tag=process.argv[3]||'sig';
const W=+(process.env.W||1366), H=+(process.env.H||768);
const CHROME=process.env.HOME+'/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT=9300+Math.floor(Math.random()*600);
const chrome=spawn(CHROME,['--headless=new','--no-sandbox','--disable-gpu',`--remote-debugging-port=${PORT}`,`--user-data-dir=/tmp/cdps-${Date.now()}`,`--window-size=${W},${H}`,'about:blank'],{stdio:'ignore'});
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
    if(r.result?.exceptionDetails) return {err:r.result.exceptionDetails.text};
    return r.result?.result?.value;};
  const shot=async n=>{const s=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(`${tag}-${n}.png`,Buffer.from(s.result.data,'base64'));};
  await new Promise(r=>ws.on('open',r));
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url}); await sleep(7000);

  const info=`(()=>{const v=document.querySelector('#sigView'),r=v.getBoundingClientRect();
    return {hidden:v.hidden, mini:v.classList.contains('mini'), rect:[Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)],
      w:Math.round(r.width),h:Math.round(r.height), big:(v.querySelector('.big')||{}).textContent||'',
      tools:[...v.querySelectorAll('.tbtn')].map(b=>b.textContent+'@'+Math.round(b.getBoundingClientRect().left)+','+Math.round(b.getBoundingClientRect().top)),
      inView:r.left>=0&&r.top>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1};})()`.replace('|0','0');
  const click=async sel=>{await ev(`document.querySelector('${sel}').click()`); await sleep(400);};

  await click('#sigCard');
  const menu=await ev(`(()=>({swatches:document.querySelectorAll('.sw').length, hasInput:!!document.querySelector('#sigText'), go:!!document.querySelector('#sigGo')}))()`);
  await click('.grp[data-i="0"]');
  const full=await ev(info); await shot('1-full');
  await click('#sigMin');
  const mini=await ev(info); await shot('2-mini');
  await click('#sigX');
  const closed=await ev(`document.querySelector('#sigView').hidden`);

  // بطاقة مخصصة: افتح القائمة، اكتب نصاً، اختر الأخضر، اعرض، ثم صغّر
  await click('#sigCard');
  await ev(`(()=>{const i=document.querySelector('#sigText'); i.value='اختبار سريع'; document.querySelector('.sw[data-c="أخضر"]').click();})()`);
  await sleep(200);
  await click('#sigGo');
  const custom=await ev(`(()=>{const v=document.querySelector('#sigView');return {big:v.querySelector('.big').textContent, bg:v.style.background, hidden:v.hidden};})()`);
  await shot('3-custom');
  await click('#sigMin'); await shot('4-custom-mini');
  const customMini=await ev(info);
  console.log(JSON.stringify({menu, fullscreen:full, mini, closed, custom, customMini, logs},null,1));
  ws.close(); chrome.kill(); process.exit(0);
})().catch(e=>{console.error('ERR',e);chrome.kill();process.exit(1)});
