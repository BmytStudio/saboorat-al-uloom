// فحص جولة الواجهة: أماكن الأدوات، الزووم، اليد، حجم الخط، ترقيم الطبقات، توازن زر الأدوات
const { spawn } = require('child_process');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const url = process.argv[2];
const prefix = process.argv[3] || 'uir';
const W = 1366, H = 768;
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT = 9300 + Math.floor(Math.random() * 600);
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${PORT}`, `--user-data-dir=/tmp/cdpui-${Date.now()}`, `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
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
  const drag = async (x1, y1, x2, y2, n = 10) => { const a = await P(x1, y1), b = await P(x2, y2);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: a.x, y: a.y, button: 'left', buttons: 1, clickCount: 1 });
    for (let i = 1; i <= n; i++) await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n, button: 'left', buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', buttons: 0, clickCount: 1 }); await sleep(150); };
  await new Promise(r => ws.on('open', r));
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url }); await sleep(6000);

  // ===== أماكن الأدوات =====
  const loc = await ev(`(()=>{const q=s=>document.querySelector(s);
    const rail=[...document.querySelectorAll('.rail .tool, .rail [id]')].map(e=>e.id).filter(Boolean);
    return {railHas:{hand:!!q('.rail [data-tool="hand"]'),text:!!q('.rail #hwCard'),icons:!!q('.rail #iconsCard'),img:!!q('.rail #imgCard'),calc:!!q('.rail #calcCard')},
      dockHas:{text:!!q('#dock #hwCard'),icons:!!q('#dock #iconsCard'),img:!!q('#dock #imgCard'),calc:!!q('#dock #calcCard'),file:!!q('#dock #fileCard')},
      headFile:!!q('header #fileCard'), dockCards:document.querySelectorAll('#dock .dock-card').length,
      dockIds:[...document.querySelectorAll('#dock .dock-card')].map(e=>e.id)}})()`);
  ok('أدوات التحرير انتقلت للشريط الجانبي', loc.railHas.hand && loc.railHas.text && loc.railHas.icons && loc.railHas.img && loc.railHas.calc, loc.railHas);
  ok('الدرج السفلي لأدوات إدارة الصف فقط', loc.dockIds.join(',') === 'wheelCard,timerCard,noiseCard,sigCard,grpCard', loc.dockIds);
  ok('الملف (حفظ/استيراد/تصدير) في الشريط العلوي', loc.headFile === true, loc.headFile);

  // ===== الزووم =====
  const zi = await ev(`(()=>{const b=document.querySelector('#zIn');return {has:!!b, svg:!!b.querySelector('svg'), z:tab().view.z}})()`);
  await ev(`document.querySelector('#zIn').click()`); await sleep(250);
  const z1 = await ev(`tab().view.z`);
  await ev(`document.querySelector('#zOut').click()`); await sleep(250);
  const z2 = await ev(`tab().view.z`);
  ok('زرّا الزووم أيقونتان بعدسة', zi.svg === true, zi);
  ok('تكبير ثم تصغير السبورة', z1 > zi.z && z2 < z1, { start: +zi.z.toFixed(3), in: +z1.toFixed(3), out: +z2.toFixed(3) });
  await ev(`document.querySelector('#zFit').click()`); await sleep(200);

  // ===== أداة اليد =====
  await ev(`document.querySelector('.rail [data-tool="hand"]').click()`); await sleep(200);
  const hand = await ev(`({tool:S.tool, cls:document.body.classList.contains('handmode')})`);
  const v0 = await ev(`JSON.stringify(tab().view)`);
  await drag(0, 0, 80, 50, 8);
  const v1 = await ev(`JSON.stringify(tab().view)`);
  const a = JSON.parse(v0), b = JSON.parse(v1);
  ok('أداة اليد تفعّل مؤشر السحب', hand.tool === 'hand' && hand.cls === true, hand);
  ok('سحب اليد يحرّك مساحة العمل', Math.abs(b.x - a.x) > 40 && Math.abs(b.y - a.y) > 20, { before: a, after: b });

  // ===== حجم الخط =====
  await ev(`document.querySelector('#hwCard').click()`); await sleep(250);
  const pop = await ev(`(()=>{const p=document.querySelector('#textPop');const r=p.getBoundingClientRect();return {open:!p.hidden, size:document.querySelector('#tpSize').textContent, inside:r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight}})()`);
  ok('زر T يفتح نافذة حجم الخط', pop.open === true && pop.inside === true, pop);
  await ev(`document.querySelector('#tpPlus').click()`); await ev(`document.querySelector('#tpPlus').click()`); await sleep(150);
  const s1 = await ev(`({fs:TXT_FS, lbl:document.querySelector('#tpSize').textContent})`);
  ok('تكبير الخط يعمل', s1.fs === 32 && s1.lbl === '32', s1);
  await ev(`document.querySelector('#tpMinus').click()`); await sleep(120);
  ok('تصغير الخط يعمل', (await ev(`TXT_FS`)) === 28, await ev(`TXT_FS`));
  await ev(`document.querySelector('#tpAdd').click()`); await sleep(300);
  const tx = await ev(`(()=>{const x=tab().texts[0];return {n:tab().texts.length, fs:x&&x.fs}})()`);
  ok('النص يُضاف بالحجم المختار', tx.n === 1 && tx.fs === 28, tx);
  await shot('1-text');

  // ===== ترقيم الطبقات =====
  await ev(`document.querySelector('#layersBtn').click()`); await sleep(250);
  for (let i = 0; i < 3; i++) { await ev(`document.querySelector('#layersPanel .add').click()`); await sleep(120); }
  const ln = await ev(`tab().layers.map(l=>l.name)`);
  ok('أسماء الطبقات متسلسلة بلا 11/21', ln.join('|') === 'طبقة 1|طبقة 2|طبقة 3|طبقة 4', ln);
  await shot('2-layers');
  await ev(`document.querySelector('#lyrClose') && document.querySelector('#lyrClose').click()`);

  // ===== توازن زر الأدوات =====
  const fab = await ev(`(()=>{const w=document.querySelector('#fabWrap').getBoundingClientRect();
    const A=document.querySelector('#fabWrap .ic.all').getBoundingClientRect(), P=document.querySelector('#fabWrap .ic.pen').getBoundingClientRect();
    const ca=(A.left+A.width/2)-(w.left+w.width/2), cp=(P.left+P.width/2)-(w.left+w.width/2);
    return {ca:+ca.toFixed(1), cp:+cp.toFixed(1), sym:+Math.abs(Math.abs(ca)-Math.abs(cp)).toFixed(2)}})()`);
  ok('أيقونتا زر الأدوات متوازنتان حول المركز', fab.sym <= 1.5, fab);

  ok('صفر أخطاء JS', logs.length === 0, logs.slice(0, 4));
  console.log(fails ? 'RESULT FAIL' : 'RESULT ALL PASS');
  ws.close(); chrome.kill();
})().catch(e => { console.log('ERR ' + e.message); try { chrome.kill(); } catch (_) { } process.exit(1); });
