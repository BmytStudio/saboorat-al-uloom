const {spawn}=require('child_process');const http=require('http');const WebSocket=require('ws');const fs=require('fs');
const CHROME=process.env.HOME+'/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT=9300+Math.floor(Math.random()*500);
const chrome=spawn(CHROME,['--headless=new','--no-sandbox','--disable-gpu','--remote-debugging-port='+PORT,'--user-data-dir=/tmp/cim'+Date.now(),'--window-size=1366,768','about:blank'],{stdio:'ignore'});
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
  await new Promise(r=>ws.on('open',r)); await send('Page.enable'); await send('Runtime.enable'); await send('DOM.enable');
  await send('Page.navigate',{url:process.argv[2]}); await sleep(7000);
  // أنشئ درساً واحفظه كملف
  const data=await ev(`(()=>{document.querySelector('.tool[data-tool="map"]').click();
    const t=tab(); t.nodes=[{id:'a',x:300,y:200,w:184,h:66,text:'الخلية',shape:'rect',color:null,rel:'',def:'وحدة بناء'}];
    t.links=[]; renderNodes(); redraw(); return JSON.stringify(lessonData());})()`);
  fs.writeFileSync('/tmp/lesson-import.json', data);
  const doc=await send('DOM.getDocument',{depth:1});
  const q=await send('DOM.querySelector',{nodeId:doc.result.root.nodeId, selector:'#fileLesson'});
  await send('DOM.setFileInputFiles',{nodeId:q.result.nodeId, files:['/tmp/lesson-import.json']});
  const t0=Date.now();
  await ev(`document.querySelector('#fileLesson').dispatchEvent(new Event('change',{bubbles:true}))`);
  await sleep(1500);
  console.log('wall',Date.now()-t0, await ev(`({tabs:TABS.length, nodes:tab().nodes.length, texts:tab().nodes.map(n=>n.text), def:tab().nodes[0]&&tab().nodes[0].def})`), logs.slice(0,2));
  ws.close(); chrome.kill(); process.exit(0);
})().catch(e=>{console.error('ERR',e);process.exit(1)});
