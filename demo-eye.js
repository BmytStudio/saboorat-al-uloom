const {spawn}=require('child_process');const http=require('http');const WebSocket=require('ws');const fs=require('fs');
const CHROME=process.env.HOME+'/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT=9300+Math.floor(Math.random()*500);
const chrome=spawn(CHROME,['--headless=new','--no-sandbox','--disable-gpu','--remote-debugging-port='+PORT,'--user-data-dir=/tmp/dm'+Date.now(),'--window-size=1366,768','about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const getJSON=p=>new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>res(JSON.parse(d)))}).on('error',rej)});
(async()=>{
  let tabs; for(let i=0;i<60;i++){try{tabs=await getJSON('/json/list'); if(tabs.length)break;}catch(_){} await sleep(250);}
  const ws=new WebSocket(tabs[0].webSocketDebuggerUrl,{perMessageDeflate:false,maxPayload:3e8});
  let id=0; const pending=new Map();
  ws.on('message',m=>{const s=JSON.parse(m); if(s.id&&pending.has(s.id)){pending.get(s.id)(s);pending.delete(s.id);}});
  const send=(me,pa={})=>new Promise(r=>{const i=++id;pending.set(i,r);ws.send(JSON.stringify({id:i,method:me,params:pa}))});
  const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});
    if(r.result?.exceptionDetails) return 'EXC'; return r.result?.result?.value;};
  const shot=async n=>{const s=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(n,Buffer.from(s.result.data,'base64'));};
  await new Promise(r=>ws.on('open',r)); await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url:process.argv[2]}); await sleep(7000);
  await ev(`document.querySelector('.tool[data-tool="map"]').click()`); await sleep(300);
  await ev(`(()=>{const t=tab(); mapCfg().fill=false;
    const mk=(id,text,shape,def)=>({id,x:0,y:0,w:190,h:86,text,shape,color:null,rel:'',def});
    t.nodes=[Object.assign(mk('a','الخلية','cloud','أصغر وحدة بناء'),{w:230,h:104}),
      mk('b','النواة','oval','مركز التحكم'),mk('c','السيتوبلازم','hex','وسط الخلية'),mk('d','الغشاء','rect','حدود الخلية'),
      mk('e','الميتوكوندريا','hex','تنتج الطاقة'),mk('f','النوية','oval','داخل النواة')];
    t.links=[{a:'a',b:'b'},{a:'a',b:'c'},{a:'a',b:'d'},{a:'b',b:'f'},{a:'c',b:'e'}];
    S.mapSel=null; MAP_PICK=[]; autoLayout('tree'); document.querySelector('#hint').style.display='none'; return true;})()`);
  await sleep(900);
  await ev(`(()=>{const st=document.createElement('style'); st.textContent='.node .nl,.node .nx,.node .nc,.node .ne{opacity:.9}'; document.head.appendChild(st); return true;})()`);
  await ev(`(()=>{const n=tab().nodes.find(x=>x.text==='السيتوبلازم'); n.col=true; renderNodes(); redraw(); return true;})()`);
  await sleep(600); await shot('dv-1-eye.png');
  await ev(`(()=>{const n=tab().nodes.find(x=>x.text==='السيتوبلازم'); n.col=false; renderNodes(); redraw();
    document.querySelector('#wheelCard').click(); return true;})()`);
  await ev(`(()=>{window.prompt=()=>'الصف الثالث أ';
    if(!S.classes.some(c=>c.name==='الصف الثالث أ')){S.classes.push({id:'c2',name:'الصف الثالث أ',names:['سلمان','عبدالله','ريم','لمى','خالد','نورة','فهد','جواهر']});}
    S.classId='c2'; syncNamesFromClass(); renderClassSelect(); updateWheelCount(); drawWheel();
    document.querySelector('#namesEditor').hidden=true; return true;})()`);
  await sleep(700); await shot('dv-2-classes.png');
  console.log('ok');
  ws.close(); chrome.kill(); process.exit(0);
})();
