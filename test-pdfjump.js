// فحص مربع رقم الصفحة في السبورة: نقر حقيقي + كتابة + Enter + تدقيق القيمة والرسم.
const { spawn } = require('child_process');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const url = process.argv[2] || `file://${process.cwd()}/science-board-v3.html`;
const pdf = process.argv[3] || `${process.cwd()}/gt-test.pdf`;
const prefix = process.argv[4] || 'pj';
const W = 1366, H = 768;
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT = 9300 + Math.floor(Math.random() * 600);
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${PORT}`, `--user-data-dir=/tmp/cdpj-${Date.now()}`, `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const getJSON = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res(JSON.parse(d))); }).on('error', rej); });
let fails = 0;
const ok = (name, cond, got) => { if (!cond) fails++; console.log((cond ? 'PASS ' : 'FAIL ') + name + ' :: ' + JSON.stringify(got)); };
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
  const click = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
  const key = async (k, code, vk) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }); };
  const typeText = async t => send('Input.insertText', { text: t });
  const state = async () => ev(`(()=>{const t=tab(),i=document.querySelector('#pageIn');return {page:t.page,total:t.total,lbl:document.querySelector('#pageLbl').textContent,val:i.value,focus:document.activeElement===i,disabled:i.disabled,canvas:[t.pageEl.querySelector('canvas').width,t.pageEl.querySelector('canvas').height]}})()`);

  await new Promise(r => ws.on('open', r));
  await send('Page.enable'); await send('Runtime.enable'); await send('DOM.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url }); await sleep(6000);

  // لوحة فارغة: المربع معطّل ولا قيمة
  const board = await ev(`(()=>{const i=document.querySelector('#pageIn'),b=i.getBoundingClientRect(),pb=document.querySelector('.pager').getBoundingClientRect();return {disabled:i.disabled,val:i.value,rect:[Math.round(b.left),Math.round(b.top),Math.round(b.right),Math.round(b.bottom)],pager:[Math.round(pb.left),Math.round(pb.top),Math.round(pb.right),Math.round(pb.bottom)],inHdr:b.top>=0&&b.bottom<=innerHeight&&b.left>=0&&b.right<=innerWidth}})()`);
  ok('لوحة فارغة: المربع معطّل وفارغ', board.disabled === true && board.val === '', board);
  ok('مربع الصفحة داخل الشاشة', board.inHdr === true, board.rect);

  // تحميل PDF حقيقي
  const doc = await send('DOM.getDocument', { depth: -1 });
  const q = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#filePdf' });
  await send('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files: [pdf] });
  await sleep(9000);
  let st = await state();
  ok('بعد التحميل: العدد الكلي 25 والمربع يعرض 1', st.total === 25 && st.lbl === '25' && st.val === '1' && st.disabled === false, st);
  const box = await ev(`(()=>{const b=document.querySelector('#pageIn').getBoundingClientRect();return {x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2),w:Math.round(b.width),h:Math.round(b.height),hit:(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2)||{}).id}})()`);
  ok('المربع قابل للنقر فعلاً (hit-test)', box.hit === 'pageIn' && box.w >= 28, box);
  await shot('1-loaded');

  // كتابة 17 + Enter بمسار إدخال حقيقي
  await click(box.x, box.y); await sleep(200);
  await typeText('17'); await sleep(150);
  await key('Enter', 'Enter', 13); await sleep(2500);
  st = await state();
  ok('كتابة 17 + Enter ⇒ الصفحة 17', st.page === 16 && st.val === '17', st);
  ok('لوحة الرسم تغيّرت إلى مقاس الصفحة الجديدة', st.canvas[0] > 100 && st.canvas[1] > 100, st.canvas);
  await shot('2-page17');

  // رقم عربي ٢٠
  await click(box.x, box.y); await sleep(150);
  await typeText('٢٠'); await sleep(150);
  await key('Enter', 'Enter', 13); await sleep(2500);
  st = await state();
  ok('الأرقام العربية ٢٠ ⇒ الصفحة 20', st.page === 19 && st.val === '20', st);
  await shot('3-page20');

  // خارج النطاق: 99 ⇒ 25
  await click(box.x, box.y); await sleep(150);
  await typeText('99'); await sleep(150);
  await key('Enter', 'Enter', 13); await sleep(2000);
  st = await state();
  ok('99 تُقصّ إلى آخر صفحة 25', st.page === 24 && st.val === '25', st);

  // حروف تُرفض أثناء الكتابة
  await click(box.x, box.y); await sleep(150);
  await typeText('abc'); await sleep(200);
  let typed = await ev(`document.querySelector('#pageIn').value`);
  ok('الحروف لا تدخل المربع', typed === '', typed);

  // Escape يعيد القيمة الحقيقية
  await key('Escape', 'Escape', 27); await sleep(200);
  st = await state();
  ok('Escape يعيد رقم الصفحة الحالي 25', st.val === '25' && st.focus === false, st);

  // الأسهم ما زالت تعمل
  await ev(`document.querySelector('#prev').click()`); await sleep(1200);
  st = await state();
  ok('سهم السابق ⇒ 24', st.page === 23 && st.val === '24', st);
  await shot('4-page24');

  // تصغير الشاشة: الجوال
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await sleep(1200);
  const mob = await ev(`(()=>{const b=document.querySelector('#pageIn').getBoundingClientRect(),pb=document.querySelector('.pager').getBoundingClientRect();return {inView:b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight,w:Math.round(b.width),pager:[Math.round(pb.left),Math.round(pb.right)]}})()`);
  ok('الجوال 390: المربع داخل الشاشة', mob.inView === true && mob.w >= 30, mob);
  await shot('5-mobile');

  ok('صفر أخطاء JS', logs.length === 0, logs.slice(0, 6));
  console.log(fails === 0 ? 'RESULT ALL PASS' : 'RESULT FAILS ' + fails);
  ws.close(); chrome.kill(); process.exit(fails === 0 ? 0 : 1);
})().catch(e => { console.error('ERR', e); chrome.kill(); process.exit(2); });
