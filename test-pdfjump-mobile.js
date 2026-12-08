// فحص الجوال: شريط الصفحات ملتصق وثابت أثناء التمرير الأفقي + نقر لمسي + كتابة رقم.
const { spawn } = require('child_process');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const url = process.argv[2] || `file://${process.cwd()}/science-board-v3.html`;
const pdf = process.argv[3] || `${process.cwd()}/gt-test.pdf`;
const prefix = process.argv[4] || 'mob';
const W = 390, H = 844;
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT = 9300 + Math.floor(Math.random() * 600);
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${PORT}`, `--user-data-dir=/tmp/cdpm-${Date.now()}`, `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const getJSON = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res(JSON.parse(d))); }).on('error', rej); });
let fails = 0;
const ok = (n, c, g) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + ' :: ' + JSON.stringify(g)); };
(async () => {
  let tabs; for (let i = 0; i < 80; i++) { try { tabs = await getJSON('/json/list'); if (tabs.length) break; } catch (_) { } await sleep(250); }
  if (!tabs) throw new Error('no CDP');
  const ws = new WebSocket(tabs[0].webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 2e8 });
  let id = 0; const pending = new Map(); const logs = [];
  ws.on('message', m => { const s = JSON.parse(m); if (s.id && pending.has(s.id)) { pending.get(s.id)(s); pending.delete(s.id); }
    if (s.method === 'Runtime.exceptionThrown') logs.push('EXC ' + (s.params.exceptionDetails.exception?.description || s.params.exceptionDetails.text || '').split('\n')[0]);
    if (s.method === 'Runtime.consoleAPICalled' && s.params.type === 'error') logs.push('ERR ' + s.params.args.map(a => a.value || a.description || '').join(' ').slice(0, 160)); });
  const send = (me, pa = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method: me, params: pa })); });
  const ev = async x => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.result?.value;
  const shot = async n => { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${prefix}-${n}.png`, Buffer.from(s.result.data, 'base64')); };
  const tap = async (x, y) => { const pt = [{ x, y, radiusX: 8, radiusY: 8, force: 1 }];
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt }); await sleep(60);
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  const key = async (k, code, vk) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }); };
  const geo = async () => ev(`(()=>{const h=document.querySelector('header'),p=document.querySelector('.pager'),i=document.querySelector('#pageIn');
    const hr=h.getBoundingClientRect(),pr=p.getBoundingClientRect(),ir=i.getBoundingClientRect();
    return {hdrH:Math.round(hr.height),scrollW:Math.round(h.scrollWidth),clientW:Math.round(h.clientWidth),scrollLeft:Math.round(h.scrollLeft),
      pager:[Math.round(pr.left),Math.round(pr.top),Math.round(pr.right),Math.round(pr.bottom)],
      input:[Math.round(ir.left),Math.round(ir.top),Math.round(ir.right),Math.round(ir.bottom)],
      inView:ir.left>=0&&ir.right<=innerWidth&&ir.top>=0&&ir.bottom<=innerHeight,
      pagerInView:pr.left>=0&&pr.right<=innerWidth}})()`);
  await new Promise(r => ws.on('open', r));
  await send('Page.enable'); await send('Runtime.enable'); await send('DOM.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.navigate', { url }); await sleep(6000);
  const doc = await send('DOM.getDocument', { depth: -1 });
  const q = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#filePdf' });
  await send('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files: [pdf] });
  await sleep(9000);
  let g = await geo();
  ok('المربع ظاهر بلا تمرير في البداية', g.inView && g.pagerInView, g);
  ok('ارتفاع الشريط ≤ 60px (لا يزاحم السبورة)', g.hdrH <= 60, g.hdrH);
  const touch = await ev(`(()=>{const b=document.querySelector('#pageIn').getBoundingClientRect();return {x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2),w:Math.round(b.width),h:Math.round(b.height)}})()`);
  ok('هدف اللمس ≥ 30×28', touch.w >= 30 && touch.h >= 28, touch);
  await shot('1-start');
  // تمرير الشريط أفقياً إلى أقصى اليسار: يجب أن يبقى شريط الصفحات ملتصقاً
  await ev(`(()=>{const h=document.querySelector('header');h.scrollLeft = -h.scrollWidth; return h.scrollLeft})()`);
  await sleep(500);
  g = await geo();
  ok('بعد التمرير الأفقي الكامل: المربع باقٍ في الشاشة', g.inView && g.pagerInView, g);
  await shot('2-scrolled');
  // نقرة لمسية حقيقية + كتابة 12 + Enter
  await tap(touch.x, touch.y); await sleep(400);
  const focused = await ev(`document.activeElement.id`);
  ok('اللمس يركّز المربع', focused === 'pageIn', focused);
  await send('Input.insertText', { text: '12' }); await sleep(200);
  await key('Enter', 'Enter', 13); await sleep(2500);
  const st = await ev(`(()=>{const t=tab();return {page:t.page,val:document.querySelector('#pageIn').value,lbl:document.querySelector('#pageLbl').textContent}})()`);
  ok('لمس + 12 + Enter ⇒ الصفحة 12', st.page === 11 && st.val === '12', st);
  await shot('3-page12');
  // بعد القفز: هل عاد الشريط للتمرير؟ المربع يجب أن يبقى في مكانه
  const ga = await geo();
  ok('المربع لم يتحرك بعد القفز', Math.abs(ga.input[0] - g.input[0]) <= 2, { before: g.input, after: ga.input });
  ok('صفر أخطاء JS', logs.length === 0, logs.slice(0, 5));
  console.log(fails === 0 ? 'RESULT ALL PASS' : 'RESULT FAILS ' + fails);
  ws.close(); chrome.kill(); process.exit(fails === 0 ? 0 : 1);
})().catch(e => { console.error('ERR', e); chrome.kill(); process.exit(2); });
