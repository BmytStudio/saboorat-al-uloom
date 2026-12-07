const { spawn } = require('child_process');
const http=require('http'); const WebSocket=require('ws'); const fs=require('fs');
const url=process.argv[2], tag=process.argv[3]||'z3';
const CHROME=process.env.HOME+'/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT=9300+Math.floor(Math.random()*500);
const chrome=spawn(CHROME,['--headless=new','--no-sandbox','--disable-gpu',`--remote-debugging-port=${PORT}`,`--user-data-dir=/tmp/cdpz3-${Date.now()}`,'--window-size=1366,768','about:blank'],{stdio:'ignore'});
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
  await ev(`(()=>{document.querySelector('.tool[data-tool="map"]').click();
    const t=tab(); mapCfg().fill=true;
    const mk=(id,text,def)=>({id,x:0,y:0,w:196,h:86,text,shape:'rect',color:null,rel:'',def});
    t.nodes=[mk('a','المادة','كل ما يشغل حيزاً'),mk('b','الكتلة','مقدار ما فيه'),mk('c','الحجم','الفراغ الذي يشغله')];
    t.links=[{a:'a',b:'b'},{a:'a',b:'c'}];
    S.mapSel=null; MAP_PICK=[]; autoLayout('tree'); document.querySelector('#hint').style.display='none'; return true;})()`);
  await sleep(800);
  // طبقات: هل البطاقات فوق الحبر؟
  out.layers=await ev(`(()=>{const ink=document.querySelector('#inkCanvas'), nl=document.querySelector('#nodes');
    const a=ink.compareDocumentPosition(nl); return {nodesAfterInk: !!(a & Node.DOCUMENT_POSITION_FOLLOWING), mapLayer: document.querySelector('#mapLayer').style.transform};})()`);
  await shot('1-under');
  // زر الربط: تفعيل ثم إلغاء بالنقر على نفس البطاقة
  await ev(`(()=>{const el=document.querySelector('.node[data-id="a"]'); const b=el.querySelector('.nl');
    b.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:11})); return true;})()`); await sleep(300);
  out.linkOn=await ev(`({from:linkFrom, linking:!!document.querySelector('.node.linking'), n:tab().nodes.length})`);
  await ev(`(()=>{const el=document.querySelector('.node[data-id="a"]');
    el.dispatchEvent(new PointerEvent('pointerdown',{clientX:0,clientY:0,bubbles:true,pointerId:12,buttons:1}));
    document.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:12})); return true;})()`); await sleep(400);
  out.linkCancel=await ev(`({from:linkFrom, n:tab().nodes.length, links:tab().links.length, texts:tab().nodes.map(n=>n.text)})`);
  await shot('2-cancel');
  // حذف ثم تراجع
  await ev(`(()=>{const n=tab().nodes.find(x=>x.text==='الكتلة'); S.mapSel=n.id; MAP_PICK=[n.id]; renderNodes(); return true;})()`); await sleep(250);
  await ev(`document.querySelector('.node[data-id="'+S.mapSel+'"] .nx').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:13}))`); await sleep(400);
  out.afterDel=await ev(`({n:tab().nodes.length, links:tab().links.length, hist:(tab().mhist||[]).length})`);
  await ev(`document.querySelector('#undoBtn').click()`); await sleep(500);
  out.afterUndo=await ev(`({n:tab().nodes.length, links:tab().links.length, texts:tab().nodes.map(n=>n.text), hist:(tab().mhist||[]).length})`);
  await shot('3-undo');
  console.log(JSON.stringify({out, logs},null,1));
  ws.close(); chrome.kill(); process.exit(0);
})().catch(e=>{console.error('ERR',e);chrome.kill();process.exit(1)});
