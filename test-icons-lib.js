// فحص مكتبة الأيقونات داخل السبورة: اللوحة، الإضافة، نافذة الألوان، التكبير، الحذف
const { spawn } = require('child_process');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const url = process.argv[2], tag = process.argv[3] || 'ic';
const W = +(process.env.W || 1366), H = +(process.env.H || 768);
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT = 9300 + Math.floor(Math.random() * 600);
const chrome = spawn(CHROME, ['--headless=new','--no-sandbox','--disable-gpu',`--remote-debugging-port=${PORT}`,`--user-data-dir=/tmp/cdpic-${Date.now()}`,`--window-size=${W},${H}`,'about:blank'],{stdio:'ignore'});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const getJSON = p => new Promise((res, rej) => { http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>res(JSON.parse(d)))}).on('error',rej); });
(async () => {
  let tabs; for (let i=0;i<60;i++){ try{ tabs = await getJSON('/json/list'); if(tabs.length) break; }catch(_){ } await sleep(250); }
  const ws = new WebSocket(tabs[0].webSocketDebuggerUrl,{perMessageDeflate:false,maxPayload:2e8});
  let id=0; const pending=new Map(); const logs=[];
  ws.on('message', m => { const s = JSON.parse(m);
    if (s.id && pending.has(s.id)) { pending.get(s.id)(s); pending.delete(s.id); }
    if (s.method === 'Runtime.exceptionThrown') logs.push('EXC ' + (s.params.exceptionDetails.exception?.description||'').split('\n')[0]);
    if (s.method === 'Runtime.consoleAPICalled' && s.params.type === 'error') logs.push('CON ' + (s.params.args[0]?.value||''));
  });
  const send = (me,pa={}) => new Promise(r => { const i=++id; pending.set(i,r); ws.send(JSON.stringify({id:i,method:me,params:pa})); });
  const ev = async x => { const r = await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});
    if (r.result?.exceptionDetails) return {err:r.result.exceptionDetails.text, d:r.result.exceptionDetails.exception?.description};
    return r.result?.result?.value; };
  const shot = async n => { const s = await send('Page.captureScreenshot',{format:'png'});
    fs.writeFileSync(`${tag}-${n}.png`, Buffer.from(s.result.data,'base64')); };
  await new Promise(r => ws.on('open', r));
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url}); await sleep(3500);

  const lib = await ev(`(()=>({lib: SCI_LIB.length, doms: [...new Set(SCI_LIB.map(i=>i.dom))],
     recycle: (SCI_BY.recycle||{}).name || null}))()`);

  await ev(`document.querySelector('#iconsCard').click()`); await sleep(600);
  const panel = await ev(`(()=>{const p=document.querySelector('#iconsPanel'), r=p.getBoundingClientRect();
    return {hidden:p.hidden, rect:[Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)],
      secs:p.querySelectorAll('.libsec').length, chips:p.querySelectorAll('.libchip').length,
      search:!!p.querySelector('#libSearch'), open:[...p.querySelectorAll('.libsec')].map(d=>d.open)};})()`);
  await shot('1-panel');

  // ابحث
  await ev(`(()=>{const s=document.querySelector('#libSearch'); s.value='مغناطيس'; s.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await sleep(300);
  const search = await ev(`(()=>({shown:[...document.querySelectorAll('.libchip')].filter(b=>!b.hidden).map(b=>b.dataset.name),
      secsVisible:[...document.querySelectorAll('.libsec')].filter(d=>!d.hidden).length}))()`);
  await ev(`(()=>{const s=document.querySelector('#libSearch'); s.value=''; s.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await sleep(200);

  // أضف أيقونة المغناطيس
  await ev(`addSticker('magnet')`); await sleep(300);
  await ev(`(()=>{const p=document.querySelector('#iconsPanel'); if(p && !p.hidden) togglePanel('#iconsPanel');})()`); await sleep(400);
  const added = await ev(`(()=>{const t=tab(); const ic=t.icons[t.icons.length-1];
     const el=document.querySelector('.sticker');
     return {n:t.icons.length, k:ic.k, c1:ic.c1, c2:ic.c2, w:Math.round(el.getBoundingClientRect().width),
       fill:getComputedStyle(el.querySelector('path')).fill};})()`);
  await shot('2-added');

  // انقر الأيقونة → نافذة الألوان
  const r = await ev(`(()=>{const b=document.querySelector('.sticker').getBoundingClientRect();return {x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2)};})()`);
  const clickAt = async (x,y) => {
    await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});
    await sleep(350);
  };
  await clickAt(r.x, r.y);
  const pop = await ev(`(()=>{const p=document.querySelector('#icPop'); if(!p) return {none:true};
     const b=p.getBoundingClientRect();
     return {hidden:p.hidden, rect:[Math.round(b.left),Math.round(b.top),Math.round(b.right),Math.round(b.bottom)],
       inputs:p.querySelectorAll('input[type=color]').length, inView:b.top>=0&&b.bottom<=innerHeight&&b.left>=0&&b.right<=innerWidth};})()`);
  await shot('3-popover');

  // غيّر اللون الأول
  await ev(`(()=>{const i=document.querySelector('#ic1'); i.value='#0E7C86'; i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await sleep(300);
  const recol = await ev(`(()=>{const t=tab(); const ic=t.icons[0]; const el=document.querySelector('.sticker');
     return {c1:ic.c1, svgVar: el.querySelector('svg').style.getPropertyValue('--z1'), fill:getComputedStyle(el.querySelector('path')).fill};})()`);
  await shot('4-recolored');

  // ارجع للأصلي
  await ev(`document.querySelector('#icOrig').click()`); await sleep(300);
  const orig = await ev(`(()=>{const ic=tab().icons[0]; return {c1:ic.c1, popup:!document.querySelector('#icPop').hidden};})()`);

  // تكبير بالنقر المزدوج
  await ev(`(()=>{const el=document.querySelector('.sticker'); el.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));})()`);
  await sleep(300);
  const big = await ev(`tab().icons[0].s`);

  // حذف
  await ev(`(()=>{const b=document.querySelector('.sticker .sx'); b.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:1,clientY:1}));})()`);
  await sleep(300);
  const delN = await ev(`tab().icons.length`);

  // اختبار حفظ في ملف الدرس
  const saved = await ev(`(()=>{const d=lessonData(); return {keys:Object.keys(d.tabs[0]).filter(k=>/icon/i.test(k))};})()`);

  console.log(JSON.stringify({lib,panel,search,added,pop,recol,orig,big,delN,saved,logs},null,1));
  ws.close(); chrome.kill(); process.exit(0);
})().catch(e => { console.error('ERR', e); chrome.kill(); process.exit(1); });
