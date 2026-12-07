// فحص أشكال البطاقات ووضع التعبئة + الجوال
const { spawn } = require('child_process');
const http=require('http'); const WebSocket=require('ws'); const fs=require('fs');
const url=process.argv[2], tag=process.argv[3]||'ms';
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
    if(r.result?.exceptionDetails) return {ERR:r.result.exceptionDetails.exception?.description}; return r.result?.result?.value;};
  const shot=async n=>{const s=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(`${tag}-${n}.png`,Buffer.from(s.result.data,'base64'));};
  await new Promise(r=>ws.on('open',r)); await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url}); await sleep(7000);

  await ev(`(()=>{document.querySelector('.tool[data-tool="map"]').click();
    const t=tab(); mapCfg().fill=true;
    const shp=['rect','oval','cloud','tri','hex','diamond'];
    const txt=['الخلية','الغشاء البلازمي','السيتوبلازم','النواة','الميتوكوندريا','الرايبوسومات'];
    const sz={rect:[190,64],oval:[196,80],cloud:[214,100],tri:[180,118],hex:[196,88],diamond:[180,112]};
    t.nodes=shp.map((sh,i)=>({id:'n'+i,x:(i%3)*250,y:Math.floor(i/3)*210,w:sz[sh][0],h:sz[sh][1],text:txt[i],shape:sh,color:null,rel:''}));
    t.links=[{a:'n0',b:'n1'},{a:'n0',b:'n2'},{a:'n0',b:'n3'},{a:'n3',b:'n4'},{a:'n3',b:'n5'}];
    autoLayout('tree'); return true;})()`);
  await sleep(700);
  await shot('1-fill');
  const info=await ev(`Array.from(document.querySelectorAll('#nodes .node')).map(el=>{const tx=el.querySelector('.tx');
    return {t:tx.textContent, sh:el.className.replace('node s-','').split(' ')[0], over:tx.scrollHeight>tx.clientHeight+1, sh_text:tx.scrollWidth>tx.clientWidth+1,
      fs:getComputedStyle(tx).fontSize};})`);
  // إطار فقط
  await ev(`(()=>{mapCfg().fill=false; renderNodes(); redraw(); return true;})()`); await sleep(500);
  await shot('2-outline');
  await ev(`(()=>{autoLayout('radial'); return true;})()`); await sleep(600); await shot('3-radial');
  console.log(JSON.stringify({info, logs},null,1));
  ws.close(); chrome.kill(); process.exit(0);
})().catch(e=>{console.error('ERR',e);chrome.kill();process.exit(1)});
