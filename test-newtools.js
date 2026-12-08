// فحص: ورق الأسطر + تنعيم الرسم + عجلة الألوان
const { spawn } = require('child_process');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const url = process.argv[2] || `file://${process.cwd()}/science-board-v3.html`;
const prefix = process.argv[3] || 'nt';
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT = 9300 + Math.floor(Math.random() * 600);
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${PORT}`, `--user-data-dir=/tmp/cdpnt-${Date.now()}`, 'about:blank'], { stdio: 'ignore' });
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
    if (s.method === 'Log.entryAdded' && s.params.entry.level === 'error' && !/404|favicon/i.test(s.params.entry.text)) logs.push('LOG ' + s.params.entry.text); });
  const send = (me, pa = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method: me, params: pa })); });
  const ev = async x => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.result?.value;
  const shot = async n => { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${prefix}-${n}.png`, Buffer.from(s.result.data, 'base64')); };
  const mouse = (type, x, y, extra = {}) => send('Input.dispatchMouseEvent', Object.assign({ type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, pointerType: 'mouse' }, extra));
  // يرسم مساراً عبر نقاط [x,y] بإرسال أحداث فأرة حقيقية
  async function draw(pts) {
    await mouse('mousePressed', pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) await mouse('mouseMoved', pts[i][0], pts[i][1]);
    await mouse('mouseReleased', pts[pts.length - 1][0], pts[pts.length - 1][1]);
    await sleep(180);
  }
  const wob = (x1, y1, x2, y2, n = 26, amp = 5) => { const a = []; for (let i = 0; i <= n; i++) { const t = i / n; a.push([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t + Math.sin(t * Math.PI * 3) * amp]); } return a; };
  const circle = (cx, cy, r, n = 40, amp = 4) => { const a = []; for (let i = 0; i <= n; i++) { const t = i / n * Math.PI * 2; const rr = r + Math.sin(t * 4) * amp; a.push([cx + Math.cos(t) * rr, cy + Math.sin(t) * rr]); } return a; };

  await new Promise(r => ws.on('open', r));
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url }); await sleep(4200);

  ok('الصفحة أقلعت بلا أخطاء', logs.length === 0, logs.slice(0, 3));

  /* ---------- ١) ورق الأسطر ---------- */
  const pop = await ev(`(()=>{const b=document.querySelector('#gridBtn');b.click();
    const p=document.querySelector('#gridPop');return {open:!p.hidden, btns:p.querySelectorAll('button').length, labels:[...p.querySelectorAll('button')].map(x=>x.textContent.trim()), rect:(r=>[r.left,r.top,r.width,r.height])(p.getBoundingClientRect())};})()`);
  ok('زر الورق يفتح خيارين (مربعات/أسطر/بلا ورق)', pop && pop.open && pop.btns === 3 && pop.labels.includes('ورق أسطر'), pop);

  const lines = await ev(`(()=>{document.querySelector('#gridPop button[data-g="lines"]').click();
    const g=document.querySelector('#gridCanvas'), c=g.getContext('2d');
    const d=c.getImageData(0,0,g.width,g.height).data; let n=0; for(let i=3;i<d.length;i+=4) if(d[i]>8) n++;
    // هل الخطوط أفقية فقط؟ نقيس عموداً واحداً: عدد الحدود الملوّنة
    const x0=Math.round(g.width*0.5), rows=[];
    for(let y=0;y<g.height;y++){ const a=c.getImageData(x0,y,1,1).data[3]; if(a>8) rows.push(y); }
    return {mode:String(S.grid), painted:n, inkRows:rows.length, closed:document.querySelector('#gridPop').hidden, primary:document.querySelector('#gridBtn').classList.contains('primary'), onBtn:document.querySelector('#gridPop button[data-g="lines"]').classList.contains('on')};})()`);
  ok('اختيار «أسطر» يرسم ورق أسطر ويغلق القائمة', lines && lines.mode === 'lines' && lines.painted > 500 && lines.closed && lines.primary, lines);
  ok('الورق أسطر فعلية (وليست شبكة)', lines && lines.inkRows > 0, { rows: lines && lines.inkRows });

  const grid2 = await ev(`(()=>{document.querySelector('#gridBtn').click();document.querySelector('#gridPop button[data-g="grid"]').click();
    const g=document.querySelector('#gridCanvas'), c=g.getContext('2d');
    const y0=Math.round(g.height*0.3), cols=[]; for(let x=0;x<g.width;x++){ if(c.getImageData(x,y0,1,1).data[3]>8) cols.push(x); }
    return {mode:String(S.grid), inkCols:cols.length};})()`);
  ok('التبديل إلى «مربعات» يرسم أعمدة أيضاً', grid2 && grid2.mode === 'grid' && grid2.inkCols > 0, grid2);
  await ev(`document.querySelector('#gridPop button[data-g=""]').click()`);
  await shot('1-paper');

  /* ---------- ٢) تنعيم الرسم ---------- */
  const r = await ev(`(()=>{const b=document.querySelector('#inkCanvas').getBoundingClientRect();return [b.left,b.top,b.width,b.height];})()`);
  await ev(`document.querySelector('#snapBtn').click()`);
  const snapOn = await ev(`({on:S.snap, cls:document.querySelector('#snapBtn').classList.contains('on')})`);
  ok('زر التنعيم يشتغل ويظهر مفعّلاً', snapOn.on === true && snapOn.cls === true, snapOn);

  await draw(wob(r[0] + 300, r[1] + 200, r[0] + 700, r[1] + 230, 30, 5));
  const ln = await ev(`(()=>{const t=tab();const s=t.strokes[t.strokes.length-1]||{};return {t:s.t,shape:s.shape,pts:(s.pts||[]).length};})()`);
  ok('الخط الحر يصبح خطاً مستقيماً', ln.t === 'shape' && ln.shape === 'line' && ln.pts === 2, ln);

  await draw(circle(r[0] + 480, r[1] + 470, 95));
  const cr = await ev(`(()=>{const t=tab();const s=t.strokes[t.strokes.length-1]||{};return {t:s.t,shape:s.shape,pts:(s.pts||[]).length, dbg:window.__snapDbg};})()`);
  ok('الدائرة المرسومة بيدٍ حرة تصبح دائرة', cr.t === 'shape' && cr.shape === 'circle', cr);

  const rectPts = (()=>{ const a=[]; const c=[[250,330],[420,322],[425,470],[255,476],[250,332]];
    for(let i=1;i<c.length;i++){ const [x1,y1]=c[i-1], [x2,y2]=c[i];
      for(let k=0;k<10;k++){ const t=k/10; a.push([r[0]+x1+(x2-x1)*t, r[1]+y1+(y2-y1)*t]); } }
    a.push([r[0]+250, r[1]+332]); return a; })();
  await draw(rectPts);
  const rct = await ev(`(()=>{const t=tab();const s=t.strokes[t.strokes.length-1]||{};return {t:s.t,shape:s.shape,dbg:window.__snapDbg};})()`);
  ok('المستطيل المرسوم بيدٍ حرة يصبح مستطيلاً', rct.t === 'shape' && rct.shape === 'rect', rct);

  await draw([[r[0] + 900, r[1] + 300], [r[0] + 906, r[1] + 306], [r[0] + 900, r[1] + 312], [r[0] + 906, r[1] + 318]]);
  const sm = await ev(`(()=>{const t=tab();const s=t.strokes[t.strokes.length-1]||{};return {t:s.t,shape:s.shape||null,n:(s.pts||[]).length};})()`);
  ok('الخط الصغير (كتابة) لا يتحول إلى شكل', sm.t === 'pen', sm);
  await shot('2-snap');
  await ev(`document.querySelector('#snapBtn').click()`);
  ok('التنعيم يُطفأ بزر آخر', (await ev(`S.snap`)) === false, {});

  /* ---------- ٣) عجلة الألوان ---------- */
  const wheel = await ev(`(()=>{document.querySelector('#wheelBtn').click();
    const p=document.querySelector('#wheelPop'), c=document.querySelector('#wheelC');
    return {open:!p.hidden, rect:(r=>[r.left,r.top,r.width,r.height])(p.getBoundingClientRect()), cw:c.width,
            src:c.toDataURL().length, inside:(r=>r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight)(p.getBoundingClientRect())};})()`);
  ok('عجلة الألوان تُفتح وتُرسم فعلياً', wheel && wheel.open && wheel.src > 20000 && wheel.cw > 0, { open: wheel.open, kb: Math.round(wheel.src / 1024), cw: wheel.cw });
  ok('العجلة داخل الشاشة عند الفتح', wheel && wheel.inside === true, wheel && wheel.rect);

  const before = await ev(`(()=>{const c=document.querySelector('#wheelC').getBoundingClientRect();return {x:c.left+c.width/2, y:c.top+c.height/2, w:c.width, color:S.color, rot:wrot};})()`);
  // نقرة على حلقة التدرّج (يمين المركز بمقدار 110px)
  await mouse('mousePressed', before.x + 112, before.y);
  await mouse('mouseReleased', before.x + 112, before.y);
  await sleep(200);
  const picked = await ev(`({color:S.color, dot:getComputedStyle(document.querySelector('#wheelDot')).backgroundColor, hex:document.querySelector('#wheelHex').textContent, rec:document.querySelectorAll('#wheelRec .rc').length})`);
  ok('نقرة على الحلقة تغيّر لون القلم فعلاً', picked.color !== before.color, { before: before.color, after: picked.color, hex: picked.hex });
  ok('زر العجلة والرقم يعرضان اللون الجديد', picked.hex.toLowerCase() === picked.color.toLowerCase(), picked);
  ok('اللون الجديد يُضاف إلى «الأخيرة»', picked.rec >= 1, { rec: picked.rec });

  // سحب عمودي = تدوير العجلة (الموشن)
  const rot0 = await ev(`wrot`);
  await mouse('mousePressed', before.x, before.y - 40);
  for (let i = 1; i <= 12; i++) await mouse('mouseMoved', before.x, before.y - 40 + i * 9);
  await mouse('mouseReleased', before.x, before.y - 40 + 108);
  await sleep(120);
  const rot1 = await ev(`wrot`);
  const spun = await ev(`(()=>new Promise(res=>{let a=wrot;setTimeout(()=>res({from:a,to:wrot,vel:Math.abs(wvel)}),260)}))()`);
  ok('السحب العمودي يدوّر العجلة', Math.abs(rot1 - rot0) > 5, { from: +rot0.toFixed(1), to: +rot1.toFixed(1) });
  ok('العجلة تستمر بعد رفع الإصبع (عزم)', spun && (spun.to !== rot1 || spun.vel > 0.3), { rot1: +rot1.toFixed(1), after: +spun.to.toFixed(1), v: +(spun.vel || 0).toFixed(2) });

  // قرص القيمة: نقرة قريبة من المركز = فاتح جداً
  await mouse('mousePressed', before.x + 8, before.y);
  await mouse('mouseReleased', before.x + 8, before.y);
  await sleep(150);
  const light = await ev(`(()=>{const h=hexToHsl(S.color);return {l:Math.round(h.l),color:S.color}})()`);
  ok('قرص الوسط يعطي درجة فاتحة', light.l > 80, light);

  const dark = await (async () => { await mouse('mousePressed', before.x + 62, before.y); await mouse('mouseReleased', before.x + 62, before.y); await sleep(150);
    return ev(`(()=>{const h=hexToHsl(S.color);return {l:Math.round(h.l),color:S.color}})()`); })();
  ok('حافة القرص تعطي درجة غامقة', dark.l < 22, dark);

  ok('بلا أخطاء JS بعد كل التجارب', logs.length === 0, logs.slice(0, 4));

  // لقطات للجوال أيضاً
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(600);
  await ev(`document.querySelector('#wheelPop').hidden=true; document.querySelector('#wheelBtn').click()`);
  await sleep(300);
  const m = await ev(`(()=>{const p=document.querySelector('#wheelPop').getBoundingClientRect();return {x:p.left,y:p.top,w:p.width,h:p.height,vw:innerWidth,vh:innerHeight, inside:p.left>=0&&p.top>=0&&p.right<=innerWidth&&p.bottom<=innerHeight}})()`);
  ok('الجوال: العجلة كاملة داخل الشاشة', m.inside === true, m);
  await shot('3-wheel-mobile');
  await ev(`document.querySelector('#wheelPop').hidden=true`);
  await ev(`document.querySelector('#gridBtn').click()`);
  await sleep(250);
  await shot('4-paper-mobile');

  console.log('RESULT ' + (fails ? 'FAILS ' + fails : 'ALL PASS'));
  chrome.kill();
  process.exit(0);
})().catch(e => { console.log('ERR', e.message); chrome.kill(); process.exit(1); });
