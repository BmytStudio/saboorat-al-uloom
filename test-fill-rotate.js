// فحص التعبئة اللونية والتدوير من مقبض الزاوية (حول المركز)
const { spawn } = require('child_process');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const url = process.argv[2];
const prefix = process.argv[3] || 'selfill';
const W = 1366, H = 768;
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT = 9300 + Math.floor(Math.random() * 600);
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${PORT}`, `--user-data-dir=/tmp/cdpf2-${Date.now()}`, `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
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
  const P = async (x, y) => JSON.parse(await ev(`(()=>{const r=document.querySelector('#viewport').getBoundingClientRect(),v=tab().view;return JSON.stringify({x:r.left+v.x+${x}*v.z,y:r.top+v.y+${y}*v.z})})()`));
  const drag = async (x1, y1, x2, y2, n = 8) => { const a = await P(x1, y1), b = await P(x2, y2);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: a.x, y: a.y, button: 'left', buttons: 1, clickCount: 1 });
    for (let i = 1; i <= n; i++) await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n, button: 'left', buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', buttons: 0, clickCount: 1 }); await sleep(180); };
  const click = async (x, y) => { const a = await P(x, y);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: a.x, y: a.y, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: a.x, y: a.y, button: 'left', buttons: 0, clickCount: 1 }); await sleep(220); };
  const px = async (x, y) => ev(`(()=>{const v=tab().view,d=DPR(),X=Math.round((v.x+${x}*v.z)*d),Y=Math.round((v.y+${y}*v.z)*d);const p=ink.getContext('2d').getImageData(X,Y,1,1).data;return [p[0],p[1],p[2],p[3]]})()`);
  await new Promise(r => ws.on('open', r));
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url }); await sleep(6000);

  // ١) مستطيل غير مملوء
  await ev(`document.querySelector('.rail [data-tool="shape"]').click(); document.querySelector('#shapesPop button[data-shape="rect"]').click();`);
  await sleep(250);
  await drag(120, 60, 260, 160, 8);
  const n0 = await ev(`(()=>{const t=tab();const s=t.strokes[t.strokes.length-1];return {n:t.strokes.length,t:s&&s.t,shape:s&&s.shape,fill:s&&s.fill}})()`);
  ok('رُسم مستطيل بلا تعبئة', n0.n === 1 && n0.shape === 'rect' && !n0.fill, n0);

  // ٢) تحديده بالنقر داخل الشكل (لا على حافته)
  await ev(`document.querySelector('.rail [data-tool="sel"]').click()`); await sleep(200);
  await click(190, 110);
  const sel1 = await ev(`({kind:SEL&&SEL.kind, shape:SEL&&SEL.obj.shape})`);
  ok('النقر داخل الشكل يحدده', sel1.kind === 'stroke' && sel1.shape === 'rect', sel1);

  // ٣) زر السطل في الشريط
  const before = await px(190, 110);
  const btn = await ev(`(()=>{const b=document.querySelector('#sbFill');return {has:!!b, hidden:b&&b.hidden, text:b&&b.textContent.trim()}})()`);
  ok('زر التعبئة (السطل) ظاهر في الشريط', btn.has && btn.hidden === false, btn);
  await ev(`document.querySelector('#sbFill').click()`); await sleep(200);
  const after = await px(190, 110);
  ok('التعبئة تملأ داخل الشكل', (await ev(`!!SEL.obj.fill`)) === true && after[3] > before[3] + 20, { before, after });
  const on = await ev(`document.querySelector('#sbFill').classList.contains('on')`);
  ok('الزر يبيّن أنه مفعّل', on === true, on);
  await shot('1-fill');

  // ٤) سطل الشريط للتعبئة عند الإنشاء
  await ev(`document.querySelector('#fillBtn').click()`);
  ok('زر السطل العام (للأشكال الجديدة) يعمل', (await ev(`S.fill`)) === true && (await ev(`document.querySelector('#fillBtn').classList.contains('on')`)) === true, await ev(`S.fill`));
  await ev(`document.querySelector('#fillBtn').click()`);
  ok('يمكن إيقافه', (await ev(`S.fill`)) === false, await ev(`S.fill`));

  // ٥) التدوير حول المركز
  const g = JSON.parse(await ev(`(()=>{const b=selBoxOf(),h=selRotHandle(b);return JSON.stringify({h,cx:b.x+b.w/2,cy:b.y+b.h/2,w:+b.w.toFixed(1),hh:+b.h.toFixed(1)})})()`));
  ok('مقبض التدوير بعيد عن الزاوية وليس فوقها', Math.hypot(g.h[0] - (g.cx + g.w / 2), g.h[1] - (g.cy - g.hh / 2)) > 8, { handle: g.h, w: g.w, h: g.hh });
  const rad = Math.hypot(g.h[0] - g.cx, g.h[1] - g.cy);
  const a0 = Math.atan2(g.h[1] - g.cy, g.h[0] - g.cx) + Math.PI / 4;
  await drag(g.h[0], g.h[1], g.cx + rad * Math.cos(a0), g.cy + rad * Math.sin(a0), 12);
  const g2 = JSON.parse(await ev(`(()=>{const b=selBoxOf();return JSON.stringify({cx:+(b.x+b.w/2).toFixed(1),cy:+(b.y+b.h/2).toFixed(1),w:+b.w.toFixed(1),hh:+b.h.toFixed(1),rot:(s=>s)(0)})})()`));
  ok('التدوير يغيّر اتجاه الشكل', Math.abs(g2.w - g.w) > 8 && Math.abs(g2.hh - g.hh) > 8, { before: { w: g.w, h: g.hh }, after: { w: g2.w, h: g2.hh } });
  ok('التدوير ثابت حول المركز', Math.abs(g2.cx - g.cx) < 8 && Math.abs(g2.cy - g.cy) < 8, { before: [g.cx, g.cy], after: [g2.cx, g2.cy] });
  await shot('2-rotate');

  // ٦) تدوير نص (كائن DOM) والتحقق من بقاء الزاوية
  await ev(`addText('دوران')`); await sleep(200);
  const tp = await ev(`(()=>{const x=tab().texts[0];return {x:x.x+18,y:x.y+14}})()`);
  await click(tp.x, tp.y);
  const tg = JSON.parse(await ev(`(()=>{const b=selBoxOf(),h=selRotHandle(b);return JSON.stringify({h,cx:b.x+b.w/2,cy:b.y+b.h/2})})()`));
  const trad = Math.hypot(tg.h[0] - tg.cx, tg.h[1] - tg.cy);
  const ta0 = Math.atan2(tg.h[1] - tg.cy, tg.h[0] - tg.cx);
  const expect = ((Math.PI / 2 - ta0) * 180 / Math.PI);   // من زاوية المقبض إلى زاوية ٩٠°
  await drag(tg.h[0], tg.h[1], tg.cx + trad * Math.cos(Math.PI * 0.5), tg.cy + trad * Math.sin(Math.PI * 0.5), 10);
  const tr = await ev(`(()=>{const x=tab().texts[0];const d=document.querySelector('.tsticker');return {rot:x.rot, tf:(d&&d.style.transform)||''}})()`);
  ok('تدوير النص يُطبَّق ويُحفظ', Math.abs((tr.rot || 0) - expect) < 8 && /rotate/.test(tr.tf), { got: tr.rot, expect: +expect.toFixed(1) });

  ok('صفر أخطاء JS', logs.length === 0, logs);
  console.log(fails ? 'RESULT FAIL' : 'RESULT ALL PASS');
  ws.close(); chrome.kill();
})().catch(e => { console.log('ERR ' + e.message); try { chrome.kill(); } catch (_) { } process.exit(1); });
