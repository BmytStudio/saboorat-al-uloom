const { spawn } = require('child_process');
const http=require('http'); const WebSocket=require('ws'); const fs=require('fs');
const url=process.argv[2], tag=process.argv[3]||'demo';
const CHROME=process.env.HOME+'/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT=9300+Math.floor(Math.random()*600);
const chrome=spawn(CHROME,['--headless=new','--no-sandbox','--disable-gpu',`--remote-debugging-port=${PORT}`,`--user-data-dir=/tmp/cdpdm-${Date.now()}`,'--window-size=1366,768','about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const getJSON=p=>new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>res(JSON.parse(d)))}).on('error',rej)});
(async()=>{
  let tabs; for(let i=0;i<60;i++){try{tabs=await getJSON('/json/list'); if(tabs.length)break;}catch(_){} await sleep(250);}
  const ws=new WebSocket(tabs[0].webSocketDebuggerUrl,{perMessageDeflate:false,maxPayload:2e8});
  let id=0; const pending=new Map(); const logs=[];
  ws.on('message',m=>{const s=JSON.parse(m); if(s.id&&pending.has(s.id)){pending.get(s.id)(s);pending.delete(s.id);}
    if(s.method==='Runtime.exceptionThrown') logs.push(String(s.params.exceptionDetails.exception&&s.params.exceptionDetails.exception.description||'').split('\n')[0]);});
  const send=(me,pa={})=>new Promise(r=>{const i=++id;pending.set(i,r);ws.send(JSON.stringify({id:i,method:me,params:pa}))});
  const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});
    if(r.result?.exceptionDetails) return {ERR:r.result.exceptionDetails.exception?.description}; return r.result?.result?.value;};
  const shot=async n=>{const s=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(`${tag}-${n}.png`,Buffer.from(s.result.data,'base64'));};
  await new Promise(r=>ws.on('open',r)); await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url}); await sleep(7000);
  await ev(`(()=>{document.querySelector('.tool[data-tool="map"]').click();
    const t=tab(); mapCfg().fill=true;
    const mk=(id,text,shape,rel)=>({id,x:0,y:0,w:188,h:86,text,shape,color:null,rel:rel||''});
    t.nodes=[
      Object.assign(mk('a','الخلية','cloud'),{w:220,h:104}),
      mk('b','النواة','oval','تحتوي'),
      mk('c','السيتوبلازم','hex','يحيط'),
      mk('d','الغشاء البلازمي','rect','يحدّ'),
      Object.assign(mk('e','الميتوكوندريا','hex'),{w:210,h:92,rel:'تنتج الطاقة'}),
      mk('f','النوية','oval','بداخلها'),
      mk('g','الرايبوسومات','diamond','تبني البروتين')
    ];
    t.links=[{a:'a',b:'b'},{a:'a',b:'c'},{a:'a',b:'d'},{a:'b',b:'f'},{a:'c',b:'e'},{a:'c',b:'g'}];
    S.mapSel=null; autoLayout('tree'); document.querySelector('#hint').style.display='none'; return true;})()`);
  await ev(`(()=>{const st=document.createElement('style'); st.textContent='.node .nl,.node .nx,.node .nc{opacity:0!important}'; document.head.appendChild(st); return true;})()`);
  await sleep(300); await shot('tree');
  await ev(`(()=>{autoLayout('radial'); return true;})()`); await sleep(800); await shot('radial');
  await ev(`(()=>{autoLayout('waterfall'); return true;})()`); await sleep(800); await shot('fall');
  console.log(JSON.stringify({logs}));
  ws.close(); chrome.kill(); process.exit(0);
})();
