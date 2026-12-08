// فحص أداة التحديد (رأس المؤشر): تحديد كل كائن، تحريكه، تكبيره، تلوينه، شفافيته، حذفه
const { spawn } = require('child_process');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const url = process.argv[2] || 'http://127.0.0.1:8771/science-board-v3.html';
const prefix = process.argv[3] || 'selb';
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
    if (s.method === 'Runtime.exceptionThrown') logs.push('EXC ' + (s.params.exceptionDetails.exception?.description || '').split('\n')[0]);
    if (s.method === 'Runtime.consoleAPICalled' && s.params.type === 'error') logs.push('ERR ' + s.params.args.map(a => a.value || a.description || '').join(' ').slice(0, 160)); });
  const send = (me, pa = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method: me, params: pa })); });
  const ev = async x => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.result?.value;
  const shot = async n => { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${prefix}-${n}.png`, Buffer.from(s.result.data, 'base64')); };
  const P = async (x, y) => JSON.parse(await ev(`JSON.stringify(__P(${x},${y}))`));
  const drag = async (x1, y1, x2, y2, n = 10) => {
    const a = await P(x1, y1), b = await P(x2, y2);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: a.x, y: a.y, button: 'left', buttons: 1, clickCount: 1 });
    for (let i = 1; i <= n; i++) await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n, button: 'left', buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(120);
  };
  const clickW = async (x, y) => { const a = await P(x, y);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: a.x, y: a.y, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: a.x, y: a.y, button: 'left', buttons: 0, clickCount: 1 }); await sleep(150); };
  await new Promise(r => ws.on('open', r));
  await send('Page.enable'); await send('Runtime.enable'); await send('DOM.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url }); await sleep(6000);
  await ev(`window.__P=(x,y)=>{const r=document.querySelector('#viewport').getBoundingClientRect(),v=tab().view;return {x:r.left+v.x+x*v.z,y:r.top+v.y+y*v.z}};`);

  const bar = await ev(`(()=>{const b=document.querySelector('[data-tool="sel"]');return {has:!!b, tools:document.querySelectorAll('.rail .tool').length, tip:b?b.title:''}})()`);
  ok('زر رأس المؤشر موجود في الشريط', bar.has && bar.tools === 15, bar);

  // ارسم خطاً بالقلم
  await drag(250, 120, 400, 200, 12);
  ok('رُسم كائن أول (خط قلم)', (await ev('tab().strokes.length')) === 1, await ev('tab().strokes.length'));

  // نص
  await ev(`addText('تجربة التحديد')`);
  // صورة
  await ev(`addImageObj('data:image/svg+xml;base64,'+btoa('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="#9CC9D1"/></svg>'),200,100,350,-140)`);
  const made = await ev(`({strokes:tab().strokes.length,texts:tab().texts.length,imgs:tab().imgs.length})`);
  ok('ثلاثة كائنات مستقلة (رسمة + نص + صورة)', made.strokes === 1 && made.texts === 1 && made.imgs === 1, made);

  // فعّل أداة التحديد
  await ev(`document.querySelector('[data-tool="sel"]').click()`);
  ok('الأداة فعّالة ومؤشرها تغيّر', (await ev('S.tool') ) === 'sel' && (await ev(`document.body.classList.contains('selmode')`)) === true, await ev('S.tool'));

  // انقر على الخط
  await clickW(325, 160);
  const s1 = await ev(`(()=>{const b=selBoxOf();return {kind:SEL&&SEL.kind,bar:!document.querySelector('#selBar').hidden,sw:document.querySelectorAll('#sbSw button').length,box:b&&{x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.w),h:Math.round(b.h)}}})()`);
  ok('النقر على الرسمة يحددها ويظهر شريط الخصائص', s1.kind === 'stroke' && s1.bar && s1.sw === 8, s1);
  await shot('1-stroke');

  const before = await ev(`JSON.stringify(tab().strokes[0].pts[0])`);
  await drag(325, 160, 385, 190, 10);
  const after = await ev(`JSON.stringify(tab().strokes[0].pts[0])`);
  const b1 = JSON.parse(before), a1 = JSON.parse(after);
  ok('سحب الكائن يحرّكه مستقلاً', Math.abs((a1[0] - b1[0]) - 60) < 14 && Math.abs((a1[1] - b1[1]) - 30) < 14, { before: b1, after: a1 });

  const bb = await ev(`(()=>{const b=selBoxOf();return {x:b.x,y:b.y,w:b.w,h:b.h}})()`);
  await drag(bb.x + bb.w, bb.y + bb.h, bb.x + bb.w + 70, bb.y + bb.h + 35, 8);
  const bb2 = await ev(`(()=>{const b=selBoxOf();return {w:Math.round(b.w),h:Math.round(b.h)}})()`);
  ok('مقبض الزاوية يكبّر الكائن', bb2.w > Math.round(bb.w) + 30, { before: Math.round(bb.w), after: bb2.w });

  await ev(`document.querySelector('#sbSw button[data-c="#C2455E"]').click()`);
  const col = await ev(`tab().strokes[0].c`);
  ok('تغيير لون الرسمة', col === '#C2455E', col);

  await ev(`(()=>{const r=document.querySelector('#sbOp');r.value=50;r.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  const op1 = await ev(`tab().strokes[0].op`);
  ok('تغيير شفافية الرسمة', Math.abs(op1 - 0.5) < 0.01, op1);

  const nBefore = await ev('tab().strokes.length');
  await ev(`document.querySelector('#sbDel').click()`);
  ok('حذف الرسمة من الشريط', (await ev('tab().strokes.length')) === nBefore - 1 && (await ev('SEL')) === null, await ev('tab().strokes.length'));

  // النص
  const tx = await ev(`(()=>{const x=tab().texts[0];return {x:x.x+20,y:x.y+16}})()`);
  await clickW(tx.x, tx.y);
  const s2 = await ev(`({kind:SEL&&SEL.kind,bar:!document.querySelector('#selBar').hidden})`);
  ok('تحديد النص', s2.kind === 'text' && s2.bar, s2);
  await ev(`tab().texts[0].x`);
  const tx0 = await ev('tab().texts[0].x');
  await drag(tx.x, tx.y, tx.x + 100, tx.y + 40, 8);
  ok('تحريك النص', Math.abs((await ev('tab().texts[0].x')) - (tx0 + 100)) < 14, { before: tx0, after: await ev('tab().texts[0].x') });
  const fs0 = await ev('tab().texts[0].fs');
  await ev(`document.querySelector('#sbPlus').click()`);
  ok('تكبير النص بالزر', (await ev('tab().texts[0].fs')) > fs0, { before: fs0, after: await ev('tab().texts[0].fs') });
  await ev(`document.querySelector('#sbSw button[data-c="#2F9E6B"]').click()`);
  ok('تلوين النص', (await ev('tab().texts[0].c')) === '#2F9E6B', await ev('tab().texts[0].c'));
  await shot('2-text');

  // الصورة
  const im = await ev(`(()=>{const o=tab().imgs[0];return {x:o.x+o.w/2,y:o.y+o.w*(o.ar||.75)/2}})()`);
  await clickW(im.x, im.y);
  const s3 = await ev(`(()=>{return {kind:SEL&&SEL.kind,colrow:document.querySelector('#sbColRow').style.display}})()`);
  ok('تحديد الصورة (بلا صفّ لون)', s3.kind === 'img' && s3.colrow === 'none', s3);
  const w0 = await ev('tab().imgs[0].w');
  await ev(`document.querySelector('#sbPlus').click()`);
  ok('تكبير الصورة', (await ev('tab().imgs[0].w')) > w0, { before: w0, after: await ev('tab().imgs[0].w') });
  await ev(`document.querySelector('#sbSw') && (()=>{const r=document.querySelector('#sbOp');r.value=40;r.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  ok('شفافية الصورة', Math.abs((await ev('tab().imgs[0].op')) - 0.4) < 0.01, await ev('tab().imgs[0].op'));
  await ev(`document.querySelector('#sbDel').click()`);
  ok('حذف الصورة', (await ev('tab().imgs.length')) === 0, await ev('tab().imgs.length'));
  await shot('3-done');

  // النقر على فراغ يلغي التحديد
  await clickW(-420, 200);
  ok('النقر على الفراغ يلغي التحديد', (await ev('SEL')) === null, await ev('SEL'));


  ok('صفر أخطاء JS', logs.length === 0, logs);
  console.log(fails ? 'RESULT FAIL' : 'RESULT ALL PASS');
  ws.close(); chrome.kill();
})().catch(e => { console.log('ERR ' + e.message); try { chrome.kill(); } catch (_) { } process.exit(1); });
