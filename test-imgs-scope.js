// فحص نطاق الصور: الصورة تخصّ التبويب الذي لُصقت فيه فقط.
const { spawn } = require('child_process');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const url = process.argv[2] || `file://${process.cwd()}/science-board-v3.html`;
const prefix = process.argv[3] || 'scope';
const W = 1366, H = 768;
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT = 9300 + Math.floor(Math.random() * 600);
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${PORT}`, `--user-data-dir=/tmp/cdps-${Date.now()}`, `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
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
  await new Promise(r => ws.on('open', r));
  await send('Page.enable'); await send('Runtime.enable'); await send('DOM.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url }); await sleep(6000);

  // ١) لصق صورة في التبويب الأول
  const a = await ev(`(async()=>{
    const c=document.createElement('canvas'); c.width=600; c.height=380;
    const x=c.getContext('2d'); x.fillStyle='#E8F1EF'; x.fillRect(0,0,600,380);
    x.strokeStyle='#0E7C86'; x.lineWidth=10; x.strokeRect(24,24,552,332);
    x.fillStyle='#8B2E2E'; x.font='700 56px system-ui'; x.fillText('تبويب ١',60,200);
    const b=await new Promise(r=>c.toBlob(r,'image/png'));
    const dt=new DataTransfer(); dt.items.add(new File([b],'t1.png',{type:'image/png'}));
    document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));
    await new Promise(r=>setTimeout(r,1200));
    return {tab:ACT, n:(tab().imgs||[]).length, dom:document.querySelectorAll('.isticker').length};
  })()`);
  ok('التبويب الأول يحمل صورة واحدة', a && a.n === 1 && a.dom === 1, a);
  await shot('1-tab1');

  // ٢) تبويب جديد: لا صورة فيه إطلاقاً
  const b2 = await ev(`(async()=>{
    addTab(newTabObj('board','لوحة ٢'));
    activate(ACT); await new Promise(r=>setTimeout(r,400));
    return {tabs:TABS.length, act:ACT, n:(tab().imgs||[]).length, dom:document.querySelectorAll('.isticker').length, hint:getComputedStyle(document.querySelector('#hint')).display};
  })()`);
  ok('التبويب الثاني نظيف (لا صورة موروثة)', b2 && b2.tabs === 2 && b2.n === 0 && b2.dom === 0, b2);
  await shot('2-tab2');

  // ٣) العودة للتبويب الأول: الصورة ترجع
  const c3 = await ev(`(async()=>{
    activate(0); await new Promise(r=>setTimeout(r,400));
    const r=document.querySelector('.isticker').getBoundingClientRect();
    return {act:ACT, n:(tab().imgs||[]).length, dom:document.querySelectorAll('.isticker').length, w:Math.round(r.width)};
  })()`);
  ok('العودة للتبويب الأول تُظهر صورته', c3 && c3.n === 1 && c3.dom === 1 && c3.w > 100, c3);

  // ٤) لصق في التبويب الثاني: كل تبويب يحتفظ بصوره
  const d4 = await ev(`(async()=>{
    activate(1); await new Promise(r=>setTimeout(r,300));
    const c=document.createElement('canvas'); c.width=420; c.height=420;
    const x=c.getContext('2d'); x.fillStyle='#FBF3DF'; x.fillRect(0,0,420,420);
    x.fillStyle='#1E6E4B'; x.font='700 44px system-ui'; x.fillText('تبويب ٢',40,220);
    const bb=await new Promise(r=>c.toBlob(r,'image/png'));
    const dt=new DataTransfer(); dt.items.add(new File([bb],'t2.png',{type:'image/png'}));
    document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));
    await new Promise(r=>setTimeout(r,1200));
    const d=lessonData();
    return {counts:d.tabs.map(t=>(t.imgs||[]).length), dom:document.querySelectorAll('.isticker').length, srcs:d.tabs.map(t=>(t.imgs||[]).map(i=>i.src.slice(0,22))) };
  })()`);
  ok('كل تبويب يحتفظ بصوره وحدها في ملف الدرس', d4 && JSON.stringify(d4.counts) === '[1,1]' && d4.dom === 1, d4);
  await shot('3-tab2-img');

  // ٥) حذف التبويب الثاني لا يمسّ صورة الأول
  const e5 = await ev(`(async()=>{
    closeTab(1); await new Promise(r=>setTimeout(r,400));
    const d=lessonData();
    return {tabs:d.tabs.length, counts:d.tabs.map(t=>(t.imgs||[]).length), dom:document.querySelectorAll('.isticker').length};
  })()`);
  ok('حذف تبويب لا يحذف صور غيره', e5 && e5.tabs === 1 && e5.counts[0] === 1 && e5.dom === 1, e5);

  ok('صفر أخطاء JS', logs.length === 0, logs.slice(0, 6));
  console.log(fails === 0 ? 'RESULT ALL PASS' : 'RESULT FAILS ' + fails);
  ws.close(); chrome.kill(); process.exit(fails === 0 ? 0 : 1);
})().catch(e => { console.error('ERR', e); chrome.kill(); process.exit(2); });
