// فحص زر الأشكال: وجود المثلث ورسمه بالسحب، وبقاء المستطيل والدائرة، وحذف زر التنعيم
const { spawn } = require('child_process');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const url = process.argv[2] || 'http://127.0.0.1:8771/science-board-v3.html';
const prefix = process.argv[3] || 'shp';
const W = 1366, H = 768;
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT = 9300 + Math.floor(Math.random() * 600);
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${PORT}`, `--user-data-dir=/tmp/cdpt-${Date.now()}`, `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const getJSON = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res(JSON.parse(d))); }).on('error', rej); });
let fails = 0;
const ok = (n, c, g) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + ' :: ' + JSON.stringify(g)); };
(async () => {
  let tabs; for (let i = 0; i < 80; i++) { try { tabs = await getJSON('/json/list'); if (tabs.length) break; } catch (_) { } await sleep(250); }
  const ws = new WebSocket(tabs[0].webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 2e8 });
  let id = 0; const pending = new Map(); const logs = [];
  ws.on('message', m => { const s = JSON.parse(m); if (s.id && pending.has(s.id)) { pending.get(s.id)(s); pending.delete(s.id); }
    if (s.method === 'Runtime.exceptionThrown') logs.push('EXC ' + (s.params.exceptionDetails.exception?.description || '').split('\n')[0]);
    if (s.method === 'Runtime.consoleAPICalled' && s.params.type === 'error') logs.push('ERR ' + s.params.args.map(a => a.value || a.description || '').join(' ').slice(0, 160)); });
  const send = (me, pa = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method: me, params: pa })); });
  const ev = async x => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.result?.value;
  const shot = async n => { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${prefix}-${n}.png`, Buffer.from(s.result.data, 'base64')); };
  const drag = async (x1, y1, x2, y2, n = 10) => {
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, button: 'left', buttons: 1, clickCount: 1 });
    for (let i = 1; i <= n; i++) await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1 + (x2 - x1) * i / n, y: y1 + (y2 - y1) * i / n, button: 'left', buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', buttons: 0, clickCount: 1 });
  };
  await new Promise(r => ws.on('open', r));
  await send('Page.enable'); await send('Runtime.enable'); await send('DOM.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url }); await sleep(6000);

  const ui = await ev(`(()=>{
    const pop=document.querySelector('#shapesPop');
    const btns=[...pop.querySelectorAll('button')].map(b=>({s:b.dataset.shape,t:b.title}));
    return {snapBtn:!!document.querySelector('#snapBtn'), btns, rail:document.querySelectorAll('.rail .tool').length};
  })()`);
  ok('زر التنعيم أُزيل من الشريط', ui.snapBtn === false, ui.rail);
  ok('قائمة الأشكال فيها المثلث', ui.btns.some(b => b.s === 'tri'), ui.btns);

  // ارسم مثلثاً بالسحب
  const box = await ev(`(()=>{const b=document.querySelector('#viewport').getBoundingClientRect();return {x:Math.round(b.left),y:Math.round(b.top)}})()`);
  await ev(`(()=>{ document.querySelector('[data-tool="shape"]').click(); document.querySelector('#shapesPop button[data-shape="tri"]').click(); return S.shape })()`);
  await sleep(300);
  await drag(box.x + 300, box.y + 180, box.x + 560, box.y + 420);
  await sleep(500);
  const tri = await ev(`(()=>{const t=tab();const s=t.strokes[t.strokes.length-1];return {n:t.strokes.length, t:s&&s.t, shape:s&&s.shape, pts:s&&s.pts&&s.pts.length}})()`);
  ok('سحبٌ على اللوحة يرسم مثلثاً', tri.t === 'shape' && tri.shape === 'tri', tri);

  // مستطيل ودائرة من القائمة نفسها
  for (const sh of ['rect', 'circle']) {
    await ev(`(()=>{ document.querySelector('[data-tool="shape"]').click(); document.querySelector('#shapesPop button[data-shape="${sh}"]').click(); })()`);
    await sleep(200);
    await drag(box.x + 650, box.y + 180, box.x + 830, box.y + 350);
    await sleep(400);
  }
  const all = await ev(`(()=>tab().strokes.map(s=>s.shape||s.t))()`);
  ok('المستطيل والدائرة يُرسمان من نفس القائمة', all.filter(x => x === 'rect').length >= 1 && all.filter(x => x === 'circle').length >= 1, all);

  // المثلث مرسوم فعلاً (بكسل)
  const painted = await ev(`(()=>{const d=document.querySelector('#inkCanvas').getContext('2d').getImageData(0,0,ink.width,ink.height).data;let n=0;for(let i=3;i<d.length;i+=4) if(d[i]>10) n++; return n})()`);
  ok('الأشكال ظاهرة على اللوحة', painted > 3000, painted);
  await shot('1-shapes');

  ok('صفر أخطاء JS', logs.length === 0, logs.slice(0, 3));
  console.log(fails ? 'RESULT FAILS ' + fails : 'RESULT ALL PASS');
  ws.close(); chrome.kill(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR ' + e.message); try { chrome.kill(); } catch (_) { } process.exit(1); });
