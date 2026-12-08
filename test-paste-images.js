// فحص إدراج الصور في السبورة: لصق من الحافظة، ملف، سحب، تكبير، حذف، وحفظ في الدرس.
const { spawn } = require('child_process');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const url = process.argv[2] || `file://${process.cwd()}/science-board-v3.html`;
const png = process.argv[3] || `${process.cwd()}/b720-1-default.png`;
const prefix = process.argv[4] || 'im';
const W = 1366, H = 768;
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT = 9300 + Math.floor(Math.random() * 600);
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${PORT}`, `--user-data-dir=/tmp/cdpi-${Date.now()}`, `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const getJSON = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res(JSON.parse(d))); }).on('error', rej); });
let fails = 0;
const ok = (n, c, g) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + ' :: ' + JSON.stringify(g)); };
(async () => {
  let tabs; for (let i = 0; i < 80; i++) { try { tabs = await getJSON('/json/list'); if (tabs.length) break; } catch (_) { } await sleep(250); }
  const ws = new WebSocket(tabs[0].webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 2e8 });
  let id = 0; const pending = new Map(); const logs = [];
  ws.on('message', m => { const s = JSON.parse(m); if (s.id && pending.has(s.id)) { pending.get(s.id)(s); pending.delete(s.id); }
    if (s.method === 'Runtime.exceptionThrown') logs.push('EXC ' + (s.params.exceptionDetails.exception?.description || s.params.exceptionDetails.text || '').split('\n')[0]);
    if (s.method === 'Runtime.consoleAPICalled' && s.params.type === 'error') logs.push('ERR ' + s.params.args.map(a => a.value || a.description || '').join(' ').slice(0, 160)); });
  const send = (me, pa = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method: me, params: pa })); });
  const ev = async x => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.result?.value;
  const shot = async n => { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${prefix}-${n}.png`, Buffer.from(s.result.data, 'base64')); };
  const drag = async (x1, y1, x2, y2) => {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1, y: y1 });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, button: 'left', clickCount: 1 });
    for (let i = 1; i <= 6; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1 + (x2 - x1) * i / 6, y: y1 + (y2 - y1) * i / 6, button: 'left', buttons: 1 }); await sleep(30); }
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', clickCount: 1 });
    await sleep(250);
  };
  await new Promise(r => ws.on('open', r));
  await send('Page.enable'); await send('Runtime.enable'); await send('DOM.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url }); await sleep(6000);

  // ===== ١) لصق صورة من الحافظة (حدث حقيقي بملف داخله) =====
  const pasted = await ev(`(async()=>{
    const c=document.createElement('canvas'); c.width=640; c.height=400;
    const x=c.getContext('2d'); x.fillStyle='#F3E7C8'; x.fillRect(0,0,640,400);
    x.fillStyle='#8B2E2E'; x.font='700 60px system-ui'; x.fillText('خلية',40,120);
    x.strokeStyle='#0E7C86'; x.lineWidth=8; x.strokeRect(20,20,600,360);
    const blob=await new Promise(r=>c.toBlob(r,'image/png'));
    const file=new File([blob],'cell.png',{type:'image/png'});
    const dt=new DataTransfer(); dt.items.add(file);
    document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));
    await new Promise(r=>setTimeout(r,1200));
    const t=tab();
    return {n:(t.imgs||[]).length, id:t.imgs&&t.imgs[0]&&t.imgs[0].id, w:t.imgs&&t.imgs[0]&&t.imgs[0].w, ar:t.imgs&&t.imgs[0]&&t.imgs[0].ar,
            nodes:document.querySelectorAll('.isticker').length};
  })()`);
  ok('اللصق أضاف صورة واحدة للتبويب', pasted && pasted.n === 1 && pasted.nodes === 1, pasted);
  const box = await ev(`(()=>{const e=document.querySelector('.isticker'),i=e.querySelector('img'),r=e.getBoundingClientRect();
     return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2),w:Math.round(r.width),h:Math.round(r.height),
       nat:[i.naturalWidth,i.naturalHeight],sel:e.classList.contains('sel')}})()`);
  ok('الصورة ظاهرة بمقاس معقول وبمقاسها الأصلي', box.w >= 150 && box.w <= 560 && box.nat[0] === 640, box);
  ok('الصورة محدَّدة تلقائياً (مقبض + حذف ظاهران)', box.sel === true, box.sel);
  await shot('1-pasted');

  // ===== ٢) السحب =====
  await drag(box.x, box.y, box.x - 160, box.y - 80);
  const moved = await ev(`(()=>{const o=tab().imgs[0],e=document.querySelector('.isticker').getBoundingClientRect();return {ox:o.x,oy:o.y,left:Math.round(e.left),top:Math.round(e.top)}})()`);
  ok('السحب حرّك الصورة فعلاً', Math.abs(moved.left - (box.x - box.w / 2 - 160)) < 6 && moved.ox !== undefined, moved);

  // ===== ٣) التكبير بالمقبض =====
  const before = await ev(`tab().imgs[0].w`);
  const h = await ev(`(()=>{const h=document.querySelector('.isticker .ih'); if(!h) return null; const r=h.getBoundingClientRect();
     return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)};})()`);
  await drag(h.x, h.y, h.x - 120, h.y);
  const afterW = await ev(`tab().imgs[0].w`);
  ok('مقبض التكبير يزيد العرض', h && afterW > before + 60, { before, afterW });

  // ===== ٤) الحذف من زر ✕ =====
  const del = await ev(`(()=>{const d=document.querySelector('.isticker .idel'); if(!d) return null; const r=d.getBoundingClientRect();
     return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)};})()`);
  for (const t of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type: t, x: del.x, y: del.y, button: 'left', clickCount: 1 });
  await sleep(400);
  const afterDel = await ev(`(()=>({n:(tab().imgs||[]).length,dom:document.querySelectorAll('.isticker').length}))()`);
  ok('زر ✕ يحذف الصورة', afterDel.n === 0 && afterDel.dom === 0, afterDel);

  // ===== ٥) الإدراج من ملف (مسار حقل الملف) =====
  const doc = await send('DOM.getDocument', { depth: -1 });
  const q = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#fileImg' });
  await send('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files: [png] }); await sleep(2500);
  const fromFile = await ev(`(()=>{const t=tab(),o=(t.imgs||[])[0];return {n:t.imgs.length,w:o&&o.w,srcLen:o&&o.src.length,head:o&&o.src.slice(0,22)}})()`);
  ok('حقل الملف يضيف الصورة', fromFile.n === 1 && fromFile.srcLen > 1000, fromFile);

  // ===== ٦) صورة ضخمة تُصغَّر =====
  const big = await ev(`(async()=>{
    const c=document.createElement('canvas'); c.width=3000; c.height=2000;
    const x=c.getContext('2d'); x.fillStyle='#123'; x.fillRect(0,0,3000,2000);
    const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',0.9));
    const dt=new DataTransfer(); dt.items.add(new File([blob],'big.jpg',{type:'image/jpeg'}));
    document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));
    await new Promise(r=>setTimeout(r,2500));
    const t=tab(); const o=t.imgs[t.imgs.length-1];
    const im=new Image(); await new Promise(r=>{im.onload=r; im.src=o.src;});
    return {n:t.imgs.length, dec:[im.naturalWidth,im.naturalHeight], srcKB:Math.round(o.src.length/1024)};
  })()`);
  ok('الصورة الضخمة تُصغَّر إلى ١٤٠٠ بحد أقصى', big.dec[0] <= 1400 && big.dec[1] <= 1400 && big.srcKB < 700, big);

  // ===== ٧) الحفظ والاستعادة =====
  const saved = await ev(`(async()=>{
     const d=JSON.parse(JSON.stringify(lessonData()));
     const tabsImgs=d.tabs.map(t=>(t.imgs||[]).length);
     const t2=tabFromData(d.tabs[0]);
     const ok2={n:(t2.imgs||[]).length, x:t2.imgs[0]&&t2.imgs[0].x};
     return {tabsImgs, restored:ok2, same:(t2.imgs[0]||{}).src===tab().imgs[0].src};
  })()`);
  ok('الصور تُحفظ في ملف الدرس وتُستعاد', saved.tabsImgs[0] === 2 && saved.restored.n === 2 && saved.same === true, saved);

  // ===== ٨) اللصق لا يعترض الكتابة داخل الحقول =====
  const guard = await ev(`(async()=>{
    const inp=document.querySelector('#pageIn'); inp.disabled=false; inp.focus();
    const b=await new Promise(r=>{const c=document.createElement('canvas');c.width=10;c.height=10;c.toBlob(r,'image/png')});
    const dt=new DataTransfer(); dt.items.add(new File([b],'x.png',{type:'image/png'}));
    const n0=(tab().imgs||[]).length;
    inp.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));
    await new Promise(r=>setTimeout(r,600));
    return {added:(tab().imgs||[]).length-n0};
  })()`);
  ok('اللصق داخل حقل نص لا يضيف صورة للسبورة', guard.added === 0, guard);

  // ===== ٩) الجوال: البطاقة موجودة وتعمل =====
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(1000);
  const mob = await ev(`(()=>{const c=document.querySelector('#imgCard'); if(!c) return null; const r=c.getBoundingClientRect();
     return {w:Math.round(r.width),h:Math.round(r.height),inX:r.right>0&&r.left<innerWidth,visible:!!(r.width&&r.height)}})()`);
  ok('بطاقة «صورة» موجودة في درج الجوال', !!mob && mob.visible === true, mob);
  await shot('2-mobile');

  ok('صفر أخطاء JS', logs.length === 0, logs.slice(0, 6));
  console.log(fails === 0 ? 'RESULT ALL PASS' : 'RESULT FAILS ' + fails);
  ws.close(); chrome.kill(); process.exit(fails === 0 ? 0 : 1);
})().catch(e => { console.error('ERR', e); chrome.kill(); process.exit(2); });
