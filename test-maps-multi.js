const { spawn } = require('child_process');
const http=require('http'); const WebSocket=require('ws'); const fs=require('fs');
const url=process.argv[2], tag=process.argv[3]||'mu';
const W=+(process.env.W||1366), H=+(process.env.H||768);
const CHROME=process.env.HOME+'/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT=9300+Math.floor(Math.random()*600);
const chrome=spawn(CHROME,['--headless=new','--no-sandbox','--disable-gpu',`--remote-debugging-port=${PORT}`,`--user-data-dir=/tmp/cdpu-${Date.now()}`,`--window-size=${W},${H}`,'about:blank'],{stdio:'ignore'});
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

  await ev(`window.__u={
    dbl:(x,y)=>document.querySelector('#viewport').dispatchEvent(new MouseEvent('dblclick',{clientX:x,clientY:y,bubbles:true})),
    clk:(x,y)=>document.querySelector('#viewport').dispatchEvent(new MouseEvent('click',{clientX:x,clientY:y,bubbles:true})),
    node:(i)=>document.querySelectorAll('#nodes .node')[i],
    down:(i,opts)=>{const el=__u.node(i),r=el.getBoundingClientRect();const x=r.left+r.width/2,y=r.top+r.height/2;
      el.dispatchEvent(new PointerEvent('pointerdown',Object.assign({clientX:x,clientY:y,bubbles:true,pointerId:9,isPrimary:true,pointerType:'pen',buttons:1},opts||{})));
      return {x,y};},
    move:(x,y)=>document.dispatchEvent(new PointerEvent('pointermove',{clientX:x,clientY:y,bubbles:true,pointerId:9,isPrimary:true,pointerType:'pen',buttons:1})),
    up:(x,y)=>document.dispatchEvent(new PointerEvent('pointerup',{clientX:x,clientY:y,bubbles:true,pointerId:9,isPrimary:true,pointerType:'pen',buttons:0})),
    blur:()=>{if(document.activeElement&&document.activeElement.blur)document.activeElement.blur();},
    type:(t)=>{const a=document.activeElement; if(a&&a.isContentEditable){a.textContent=t;a.dispatchEvent(new Event('input',{bubbles:true}));return true;} return false;},
    st:()=>({n:tab().nodes.length, pick:MAP_PICK.slice(), sel:MAP_PICK.length,
      nodes:tab().nodes.map(n=>({x:Math.round(n.x),y:Math.round(n.y),shape:n.shape,color:n.color||null,text:n.text})),
      note:document.querySelector('#mpNote').textContent,
      domSel:Array.from(document.querySelectorAll('#nodes .node.sel')).length})
  }; true`);

  await ev(`document.querySelector('.tool[data-tool="map"]').click()`); await sleep(400);
  // 1) نقرة واحدة لا تُنشئ
  await ev(`__u.clk(420,260)`); await sleep(300);
  const single=await ev(`tab().nodes.length`);
  // 2) نقرتان تُنشئ
  await ev(`__u.dbl(420,260)`); await sleep(500);
  await ev(`__u.type('الخلية')`); await ev(`__u.blur()`); await sleep(250);
  const afterDbl=await ev(`__u.st()`);
  // 3) سحب البطاقة الجديدة مباشرة بعد الإنشاء
  const p=await ev(`__u.down(0)`); await sleep(120);
  await ev(`__u.move(${p.x+60},${p.y+40})`); await sleep(120);
  await ev(`__u.up(${p.x+60},${p.y+40})`); await sleep(300);
  const afterDrag=await ev(`__u.st()`);
  // 4) بطاقة ثانية وثالثة
  await ev(`__u.dbl(760,290)`); await sleep(450); await ev(`__u.blur()`);
  await ev(`__u.dbl(760,470)`); await sleep(450); await ev(`__u.blur()`);
  const three=await ev(`__u.st()`);
  // 5) كنترول + نقرة على الأولى والثانية
  let d1=await ev(`__u.down(0,{ctrlKey:true})`); await ev(`__u.up(${d1.x},${d1.y})`); await sleep(250);
  let d2=await ev(`__u.down(1,{ctrlKey:true})`); await ev(`__u.up(${d2.x},${d2.y})`); await sleep(300);
  const multi=await ev(`__u.st()`);
  // 6) تغيير الشكل واللون للمحدد
  await ev(`Array.from(document.querySelectorAll('#mpShapes button')).find(b=>b.dataset.sh==='hex').click()`); await sleep(400);
  await ev(`(()=>{const c=document.querySelector('#mpColor'); c.value='#E8734A'; c.dispatchEvent(new Event('input',{bubbles:true}));})()`); await sleep(400);
  const styled=await ev(`__u.st()`);
  await shot('1-multi');
  // 7) سحب أحدهما يحرك الاثنين
  const before=await ev(`tab().nodes.map(n=>[Math.round(n.x),Math.round(n.y)])`);
  const pd=await ev(`__u.down(0)`); await ev(`__u.move(${pd.x+50},${pd.y+30})`); await ev(`__u.up(${pd.x+50},${pd.y+30})`); await sleep(300);
  const after=await ev(`tab().nodes.map(n=>[Math.round(n.x),Math.round(n.y)])`);
  // 8) حذف المحدد
  await ev(`document.querySelector('#mpDel').click()`); await sleep(400);
  const afterDel=await ev(`__u.st()`);

  console.log(JSON.stringify({
    singleClickNodes:single, afterDbl:{n:afterDbl.n,pick:afterDbl.pick,text:afterDbl.nodes[0].text},
    afterDrag:{n:afterDrag.n,x:afterDrag.nodes[0].x,y:afterDrag.nodes[0].y},
    three:{n:three.n,pick:three.pick},
    multi:{pick:multi.pick,domSel:multi.domSel,note:multi.note},
    styled:{shapes:styled.nodes.map(n=>n.shape),colors:styled.nodes.map(n=>n.color)},
    moveBoth:{before,after},
    afterDel:{n:afterDel.n,pick:afterDel.pick,texts:afterDel.nodes.map(n=>n.text)},
    logs
  },null,1));
  ws.close(); chrome.kill(); process.exit(0);
})().catch(e=>{console.error('ERR',e);chrome.kill();process.exit(1)});
