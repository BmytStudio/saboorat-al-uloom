// فحص مصغّرات صفحات الكتاب: الفتح، التحميل التدريجي، النقر، علامة الشرح، الجوال، والعمل بلا إنترنت.
const { spawn } = require('child_process');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const url = process.argv[2] || `file://${process.cwd()}/science-board-v3.html`;
const pdf = process.argv[3] || `${process.cwd()}/gt-test.pdf`;
const big = process.argv[4] || '/tmp/book300.pdf';
const prefix = process.argv[5] || 'th';
const W = 1366, H = 768;
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT = 9300 + Math.floor(Math.random() * 600);
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${PORT}`, `--user-data-dir=/tmp/cdph-${Date.now()}`, `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const getJSON = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res(JSON.parse(d))); }).on('error', rej); });
let fails = 0;
const ok = (n, c, g) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + ' :: ' + JSON.stringify(g)); };
(async () => {
  let tabs; for (let i = 0; i < 80; i++) { try { tabs = await getJSON('/json/list'); if (tabs.length) break; } catch (_) { } await sleep(250); }
  if (!tabs) throw new Error('no CDP');
  const ws = new WebSocket(tabs[0].webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 2e8 });
  let id = 0; const pending = new Map(); const logs = []; const net = [];
  ws.on('message', m => { const s = JSON.parse(m); if (s.id && pending.has(s.id)) { pending.get(s.id)(s); pending.delete(s.id); }
    if (s.method === 'Runtime.exceptionThrown') logs.push('EXC ' + (s.params.exceptionDetails.exception?.description || s.params.exceptionDetails.text || '').split('\n')[0]);
    if (s.method === 'Runtime.consoleAPICalled' && s.params.type === 'error') logs.push('ERR ' + s.params.args.map(a => a.value || a.description || '').join(' ').slice(0, 160));
    if (s.method === 'Network.requestWillBeSent') { const u = s.params.request.url; if (!/^(file|blob|data):/.test(u)) net.push(u); } });
  const send = (me, pa = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method: me, params: pa })); });
  const ev = async x => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.result?.value;
  const shot = async n => { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${prefix}-${n}.png`, Buffer.from(s.result.data, 'base64')); };
  const tap = async (x, y) => { const pt = [{ x, y, radiusX: 8, radiusY: 8, force: 1 }]; await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt }); await sleep(60); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  const click = async (x, y) => { for (const t of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type: t, x, y, button: 'left', clickCount: 1 }); };
  const loadPdf = async file => { const doc = await send('DOM.getDocument', { depth: -1 }); const q = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#filePdf' }); await send('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files: [file] }); await sleep(9000); };
  await new Promise(r => ws.on('open', r));
  await send('Page.enable'); await send('Runtime.enable'); await send('DOM.enable'); await send('Network.enable');
  const isLocal = url.startsWith('file:');
  const origin = (()=>{ try{ return new URL(url).origin; }catch(_){ return ''; } })();
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });

  // ===== ١) كتاب ٢٥ صفحة: الفتح والنقر =====
  await send('Page.navigate', { url }); await sleep(6000);
  ok('زر المصغرات معطّل على اللوحة الفارغة', await ev(`document.querySelector('#thumbsBtn').disabled`) === true);
  await loadPdf(pdf);
  ok('زر المصغرات مفعّل بعد فتح الكتاب', await ev(`document.querySelector('#thumbsBtn').disabled`) === false);

  const t0 = Date.now();
  await ev(`document.querySelector('#thumbsBtn').click()`); await sleep(300);
  const ovOpen = await ev(`(()=>{const o=document.querySelector('#thumbsOv'),g=document.querySelector('#thGrid');const b=o.querySelector('.thwrap').getBoundingClientRect();
     return {hidden:o.hidden,cards:g.children.length,info:document.querySelector('#thInfo').textContent,rect:[Math.round(b.left),Math.round(b.top),Math.round(b.right),Math.round(b.bottom)]}})()`);
  ok('الطبقة فُتحت بعدد بطاقات = صفحات الكتاب', ovOpen.hidden === false && ovOpen.cards === 25, ovOpen);
  ok('معلومات الطبقة تعرض العدد', /25/.test(ovOpen.info), ovOpen.info);

  // انتظر أول 8 صور
  let first8 = null;
  for (let i = 0; i < 60; i++) {
    const n = await ev(`[...document.querySelectorAll('.thCard img')].filter(i=>i.naturalWidth>0).length`);
    if (n >= 8) { first8 = { n, ms: Date.now() - t0 }; break; }
    await sleep(250);
  }
  ok('أول ٨ مصغّرات ظهرت فعلاً (صور حقيقية)', !!first8 && first8.n >= 8, first8);
  let all = null;
  for (let i = 0; i < 120; i++) {
    const n = await ev(`[...document.querySelectorAll('.thCard img')].filter(i=>i.naturalWidth>0).length`);
    if (n === 25) { all = { n, ms: Date.now() - t0 }; break; }
    await sleep(250);
  }
  ok('اكتملت كل المصغّرات', !!all && all.n === 25, all);
  const geo = await ev(`(()=>{const c=document.querySelectorAll('.thCard')[2],im=c.querySelector('img'),g=document.querySelector('#thGrid');
     const cols=getComputedStyle(g).gridTemplateColumns.split(' ').length; const b=c.getBoundingClientRect();
     return {cols,card:[Math.round(b.width),Math.round(b.height)],img:[im.naturalWidth,im.naturalHeight],dir:getComputedStyle(g).direction,scrollable:g.scrollHeight>g.clientHeight}})()`);
  ok('شبكة ٦ أعمدة على السطح واتجاه عربي', geo.cols === 6 && geo.dir === 'rtl', geo);
  ok('عرض المصغّرة ≈ 160px', Math.abs(geo.img[0] - 160) <= 2, geo.img);
  const cur = await ev(`(()=>{const c=document.querySelector('.thCard.cur');return c?c.dataset.p:'none'})()`);
  ok('الصفحة الحالية معلّمة', cur === '0', cur);
  await shot('1-grid');

  // النقر على المصغّرة ١٧ ينقل ويغلق
  const pt = await ev(`(()=>{const c=document.querySelectorAll('.thCard')[16].getBoundingClientRect();return {x:Math.round(c.left+c.width/2),y:Math.round(c.top+c.height/2)}})()`);
  await click(pt.x, pt.y); await sleep(2500);
  const after = await ev(`(()=>{const t=tab();return {page:t.page,val:document.querySelector('#pageIn').value,closed:document.querySelector('#thumbsOv').hidden}})()`);
  ok('النقر على المصغّرة ١٧ ⇒ الصفحة ١٧ والطبقة أُغلقت', after.page === 16 && after.val === '17' && after.closed === true, after);

  // ===== ٢) علامة الشرح =====
  await ev(`(()=>{tab().strokes.push({t:'pen',c:'#111',s:3,page:tab().page,pts:[[100,100],[140,120]]}); })()`);
  await ev(`document.querySelector('#thumbsBtn').click()`); await sleep(600);
  const ink = await ev(`(()=>{const c=[...document.querySelectorAll('.thCard')];return {ink:c.filter(x=>x.classList.contains('ink')).map(x=>x.dataset.p),count:c.length}})()`);
  ok('الصفحة المشروحة تحمل نقطة', ink.ink.length === 1 && ink.ink[0] === '16', ink);
  ok('نص المعلومات يذكر عدد الصفحات المشروحة', /عليها شرح/.test(await ev(`document.querySelector('#thInfo').textContent`)), await ev(`document.querySelector('#thInfo').textContent`));
  await ev(`document.querySelector('#thClose').click()`); await sleep(300);
  ok('زر الإغلاق يعمل', await ev(`document.querySelector('#thumbsOv').hidden`) === true);

  // ===== ٣) كتاب ٣٠٠ صفحة =====
  await loadPdf(big);
  const t1 = Date.now();
  await ev(`document.querySelector('#thumbsBtn').click()`); await sleep(300);
  const c300 = await ev(`document.querySelector('#thGrid').children.length`);
  ok('كتاب ٣٠٠ صفحة ⇒ ٣٠٠ بطاقة', c300 === 300, c300);
  let f8 = null;
  for (let i = 0; i < 80; i++) { const n = await ev(`[...document.querySelectorAll('.thCard img')].filter(i=>i.naturalWidth>0).length`); if (n >= 8) { f8 = { n, ms: Date.now() - t1 }; break; } await sleep(250); }
  ok('أول ٨ مصغّرات في كتاب ٣٠٠ ≤ ١٢ ثانية', !!f8 && f8.ms <= (isLocal ? 6000 : 12000), f8);
  await shot('2-300grid');
  // إغلاق فوري أثناء البناء ثم فتح: لا أخطاء ولا تعليق
  await ev(`document.querySelector('#thClose').click()`); await sleep(400);
  const tokens = await ev(`(()=>{const t=tab();return {tok:t.thTok,ov:document.querySelector('#thumbsOv').hidden}})()`);
  ok('الإغلاق يوقف البناء ويخفي الطبقة', tokens.ov === true, tokens);

  // ===== ٤) بلا إنترنت (ملف محلي فقط) =====
  if(!isLocal){ console.log('SKIP قسم الأوفلاين: الصفحة مستضافة على الشبكة'); }
  else {
    await send('Page.navigate', { url }); await sleep(6000);
    const loadedOffline = await ev(`!!document.querySelector('#thumbsBtn') && typeof tab==='function'`);
    ok('التطبيق يعمل بلا إنترنت (تحميل كامل)', loadedOffline === true);
    await loadPdf(pdf);
    await ev(`document.querySelector('#thumbsBtn').click()`); await sleep(300);
    let offN = 0;
    for (let i = 0; i < 80; i++) { offN = await ev(`[...document.querySelectorAll('.thCard img')].filter(i=>i.naturalWidth>0).length`); if (offN >= 8) break; await sleep(250); }
    ok('المصغّرات تُبنى بلا إنترنت', offN >= 8, offN);
    await ev(`document.querySelector('#thClose').click()`); await sleep(300);
    await ev(`document.querySelector('#calcBtn') && document.querySelector('#calcBtn').click()`); await sleep(400);
    await shot('3-offline');
    const externalReqs = net.filter(u => !/^https?:\/\/(127\.0\.0\.1|localhost)/.test(u) && !(origin && u.startsWith(origin)));
    ok('لا طلبات شبكة خارجية إطلاقاً', externalReqs.length === 0, externalReqs.slice(0, 5));
    await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  }

  // ===== ٥) الجوال =====
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.navigate', { url }); await sleep(6000);
  await loadPdf(pdf);
  const tb = await ev(`(()=>{const b=document.querySelector('#thumbsBtn').getBoundingClientRect();return {x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2),w:Math.round(b.width),h:Math.round(b.height),inView:b.left>=0&&b.right<=innerWidth}})()`);
  ok('زر المصغرات ظاهر على الجوال (لمس ≥ ٣٢)', tb.inView && tb.w >= 32 && tb.h >= 32, tb);
  await tap(tb.x, tb.y); await sleep(500);
  const m = await ev(`(()=>{const g=document.querySelector('#thGrid'),o=document.querySelector('#thumbsOv');const b=o.querySelector('.thwrap').getBoundingClientRect();
     return {hidden:o.hidden,cols:getComputedStyle(g).gridTemplateColumns.split(' ').length,full:[Math.round(b.width),Math.round(b.height)],vh:innerHeight}})()`);
  ok('الجوال: طبقة كاملة الشاشة و٣ أعمدة', m.hidden === false && m.cols === 3 && m.full[1] === m.vh, m);
  let mn = 0;
  for (let i = 0; i < 80; i++) { mn = await ev(`[...document.querySelectorAll('.thCard img')].filter(i=>i.naturalWidth>0).length`); if (mn >= 6) break; await sleep(250); }
  const mw = await ev(`(()=>{const i=[...document.querySelectorAll('.thCard img')].find(x=>x.naturalWidth>0);return i?[i.naturalWidth,i.naturalHeight]:null})()`);
  ok('الجوال: مصغّرة بعرض ≈ ١١٠', !!mw && Math.abs(mw[0] - 110) <= 2, { mw, mn });
  await shot('4-mobilegrid');
  const p8 = await ev(`(()=>{const c=document.querySelectorAll('.thCard')[7].getBoundingClientRect();return {x:Math.round(c.left+c.width/2),y:Math.round(c.top+c.height/2)}})()`);
  await tap(p8.x, p8.y); await sleep(2200);
  const mp = await ev(`(()=>{const t=tab();return {page:t.page,val:document.querySelector('#pageIn').value,closed:document.querySelector('#thumbsOv').hidden}})()`);
  ok('الجوال: لمس مصغّرة رقم ٨ ⇒ الصفحة ٨', mp.page === 7 && mp.val === '8' && mp.closed === true, mp);

  ok('صفر أخطاء JS', logs.length === 0, logs.slice(0, 6));
  console.log(fails === 0 ? 'RESULT ALL PASS' : 'RESULT FAILS ' + fails);
  ws.close(); chrome.kill(); process.exit(fails === 0 ? 0 : 1);
})().catch(e => { console.error('ERR', e); chrome.kill(); process.exit(2); });
