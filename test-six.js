// فحص إصلاحات الستة: التنعيم (دائرة/مثلث/مستطيل) · عجلة الألوان وعجلة الأسماء · صندوق النص · تكبير الصورة · تكبير الأيقونة · الحاسبة
const { spawn } = require('child_process');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const url = process.argv[2] || 'http://127.0.0.1:8771/science-board-v3.html';
const prefix = process.argv[3] || 'six';
const W = 1366, H = 768;
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT = 9300 + Math.floor(Math.random() * 600);
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${PORT}`, `--user-data-dir=/tmp/cdps-${Date.now()}`, `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const getJSON = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res(JSON.parse(d))); }).on('error', rej); });
let fails = 0;
const ok = (name, cond, got) => { if (!cond) fails++; console.log((cond ? 'PASS ' : 'FAIL ') + name + ' :: ' + JSON.stringify(got)); };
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
  const down = async (x, y) => send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1, pointerType: 'mouse' });
  const move = async (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1, pointerType: 'mouse' });
  const up   = async (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1, pointerType: 'mouse' });
  const drag = async (x1, y1, x2, y2, steps = 8) => { await down(x1, y1); for (let i = 1; i <= steps; i++) await move(x1 + (x2 - x1) * i / steps, y1 + (y2 - y1) * i / steps); await up(x2, y2); };
  const click = async (x, y) => { await down(x, y); await up(x, y); };

  await new Promise(r => ws.on('open', r));
  await send('Page.enable'); await send('Runtime.enable'); await send('DOM.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url }); await sleep(6500);

  // ---------- ١) التنعيم ----------
  const snap = await ev(`(()=>{
    const j=(v,a)=>(Math.random()-0.5)*2*a;
    const mk=pts=>({t:'pen',c:'#1F2733',s:4,page:0,layer:0,pts});
    const circle=[]; for(let i=0;i<=64;i++){const a=i/64*Math.PI*2, r=95; circle.push([300+r*Math.cos(a)+j(0,2.2),300+r*Math.sin(a)+j(0,2.2)]);}
    const rect=[]; const X=100,Y=100,Wd=200,Hd=140;
    for(let i=0;i<=20;i++) rect.push([X+Wd*i/20+j(0,1.8),Y+j(0,1.8)]);
    for(let i=0;i<=20;i++) rect.push([X+Wd+j(0,1.8),Y+Hd*i/20+j(0,1.8)]);
    for(let i=0;i<=20;i++) rect.push([X+Wd-Wd*i/20+j(0,1.8),Y+Hd+j(0,1.8)]);
    for(let i=0;i<=20;i++) rect.push([X+j(0,1.8),Y+Hd-Hd*i/20+j(0,1.8)]);
    const tri=[]; const A=[200,120],B=[340,340],C=[60,340];
    for(let i=0;i<=20;i++) tri.push([A[0]+(B[0]-A[0])*i/20+j(0,1.6),A[1]+(B[1]-A[1])*i/20+j(0,1.6)]);
    for(let i=0;i<=20;i++) tri.push([B[0]+(C[0]-B[0])*i/20+j(0,1.6),B[1]+(C[1]-B[1])*i/20+j(0,1.6)]);
    for(let i=0;i<=20;i++) tri.push([C[0]+(A[0]-C[0])*i/20+j(0,1.6),C[1]+(A[1]-C[1])*i/20+j(0,1.6)]);
    const line=[]; for(let i=0;i<=20;i++) line.push([80+i*10+j(0,1.5),300+j(0,1.5)]);
    const res={};
    for(const [k,v] of Object.entries({circle,rect,tri,line})){
      const o=snapShape(mk(v)); res[k]={shape:o.shape||'pen', n:(o.pts||[]).length, dbg:window.__snapDbg};
    }
    return res;
  })()`);
  ok('دائرة يدوية ⇒ شكل دائرة', snap.circle.shape === 'circle', snap.circle);
  ok('مستطيل يدوي ⇒ مستطيل', snap.rect.shape === 'rect', snap.rect);
  ok('مثلث يدوي ⇒ مثلث بثلاث زوايا', snap.tri.shape === 'tri' && snap.tri.n === 3, snap.tri);
  ok('خط مستقيم يبقى خطاً', snap.line.shape === 'line', snap.line);

  const drawn = await ev(`(()=>{
    const t=tab();
    const j=(v,a)=>(Math.random()-0.5)*2*a;
    const mk=pts=>({t:'pen',c:'#1F2733',s:5,page:pageKey(),layer:1,pts});
    const tri=[]; const A=[420,150],B=[560,370],C=[280,370];
    for(let i=0;i<=20;i++) tri.push([A[0]+(B[0]-A[0])*i/20+j(0,1.6),A[1]+(B[1]-A[1])*i/20+j(0,1.6)]);
    for(let i=0;i<=20;i++) tri.push([B[0]+(C[0]-B[0])*i/20+j(0,1.6),B[1]+(C[1]-B[1])*i/20+j(0,1.6)]);
    for(let i=0;i<=20;i++) tri.push([C[0]+(A[0]-C[0])*i/20+j(0,1.6),C[1]+(A[1]-C[1])*i/20+j(0,1.6)]);
    const circ=[]; for(let i=0;i<=64;i++){const a=i/64*Math.PI*2; circ.push([760+80*Math.cos(a)+j(0,2),250+80*Math.sin(a)+j(0,2)]);}
    t.strokes.push(snapShape(mk(tri)), snapShape(mk(circ)));
    t.view.x=0; t.view.y=0; t.view.z=1;
    redraw();
    return t.strokes.map(s=>s.shape||s.t);
  })()`);
  ok('المثلث والدائرة يُرسمان فعلاً على اللوحة', drawn.filter(x => x === 'tri' || x === 'circle').length === 2, drawn);
  await shot('1-snap');

  // ---------- ٢) عجلة الألوان ----------
  const wb = await ev(`(()=>{const b=document.querySelector('#wheelBtn').getBoundingClientRect();return {x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2),w:Math.round(b.width)}})()`);
  await click(wb.x, wb.y); await sleep(700);
  const wheel = await ev(`(()=>{const p=document.querySelector('#wheelPop'), c=document.querySelector('#wheelC');
    const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data; let n=0; for(let i=3;i<d.length;i+=4) if(d[i]>10) n++;
    const r=p.getBoundingClientRect();
    return {open:!p.hidden, painted:n, rect:[Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)], rot:Math.round(wrot)}})()`);
  ok('زر العجلة يفتحها فعلاً ويرسمها', wheel.open === true && wheel.painted > 20000, wheel);
  const before = wheel.rot;
  await drag(wheel.rect[0] + 150, wheel.rect[1] + 120, wheel.rect[0] + 150, wheel.rect[1] + 40, 6);
  await sleep(400);
  const after = await ev('Math.round(wrot)');
  ok('السحب يدوّر العجلة', Math.abs(after - before) > 40, { before, after });
  await shot('2-wheel');

  // عجلة الأسماء لم تعد تُغطّى
  await ev(`document.querySelector('#wheelPop').hidden=true`);
  const wcard = await ev(`(()=>{const b=document.querySelector('#wheelCard').getBoundingClientRect();return {x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2)}})()`);
  await click(wcard.x, wcard.y); await sleep(700);
  const nw = await ev(`(()=>{
    const fn=String(drawWheel);
    const c=document.querySelector('#wheel');
    const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data; let n=0; for(let i=3;i<d.length;i+=4) if(d[i]>10) n++;
    return {panel:!document.querySelector('#wheelPanel').hidden, painted:n, isNameWheel:fn.includes('S.names'), names:S.names.length};
  })()`);
  ok('عجلة الأسماء ترسم الآن (لم تُسرق دالتها)', nw.panel === true && nw.painted > 5000, nw);
  await shot('3-namewheel');
  await ev(`document.querySelector('#wheelPanel').hidden=true`);

  // ---------- ٣) صندوق النص ----------
  const txt = await ev(`(()=>{
    addText('نص');
    const t=tab(); t.texts[0].s='بندر التركي'; t.texts[0].x=200; t.texts[0].y=200; renderTexts();
    const el=document.querySelector('.tsticker'); const r=el.getBoundingClientRect();
    return {h:Math.round(r.height), w:Math.round(r.width), lines:Math.round(r.height/32.4), text:el.textContent, n:document.querySelectorAll('.tsticker').length};
  })()`);
  ok('صندوق النص يستوعب السطر كاملاً (لا حرف لكل سطر)', txt.lines <= 1 && txt.w > 90, txt);
  const th = await ev(`(()=>{const el=document.querySelector('.tsticker'); el.classList.add('sel'); const b=el.querySelector('.th').getBoundingClientRect(); return {x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2)}})()`);
  await drag(th.x, th.y, th.x - 90, th.y, 6); await sleep(400);
  const txt2 = await ev(`(()=>{const t=tab();const x=t.texts[0];const el=document.querySelector('.tsticker');const r=el.getBoundingClientRect();
    return {w:x.w||0, h:Math.round(r.height), box:el.classList.contains('box')}})()`);
  ok('مقبض النص يحدد عرضاً مستطيلاً فيلتف النص', txt2.w >= 60 && txt2.box === true && txt2.h > 40, txt2);
  await shot('4-text');

  // ---------- ٤) تكبير الصورة ----------
  const im = await ev(`(()=>{
    const c=document.createElement('canvas'); c.width=400;c.height=300; const x=c.getContext('2d');
    x.fillStyle='#2C7FB8'; x.fillRect(0,0,400,300); x.fillStyle='#fff'; x.font='40px sans-serif'; x.fillText('صورة',40,150);
    const o=addImageObj(c.toDataURL('image/png'),400,300);
    const el=document.querySelector('.isticker[data-id="'+o.id+'"]'); el.classList.add('sel');
    const b=el.querySelector('.ih').getBoundingClientRect();
    return {id:o.id, w:o.w, x:Math.round(b.left+b.width/2), y:Math.round(b.top+b.height/2)};
  })()`);
  // أحداث مؤشر حقيقية داخل الصفحة (الصورة لا تكون قد حُمّلت بعد وقت قياس المقبض)
  const im2 = await ev(`(()=>{
    const el=document.querySelector('.isticker[data-id="${im.id}"]'); const h=el.querySelector('.ih');
    const hb=h.getBoundingClientRect(); const x0=hb.left+hb.width/2, y0=hb.top+hb.height/2;
    h.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:x0,clientY:y0,pointerId:9,pointerType:'mouse',isPrimary:true,buttons:1}));
    for(let i=1;i<=6;i++) document.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:x0+20*i,clientY:y0,pointerId:9,buttons:1}));
    document.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,clientX:x0+120,clientY:y0,pointerId:9,buttons:0}));
    const t=tab(); const o=t.imgs.find(i=>i.id==='${im.id}'); return {w:o.w, before:${im.w}};
  })()`);
  ok('السحب للخارج يكبّر الصورة (لم يعد معكوساً)', im2.w > im2.before + 60, im2);
  const im3 = await ev(`(()=>{
    const el=document.querySelector('.isticker[data-id="${im.id}"]'); const h=el.querySelector('.ih');
    const hb=h.getBoundingClientRect(); const x0=hb.left+hb.width/2, y0=hb.top+hb.height/2;
    h.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:x0,clientY:y0,pointerId:10,pointerType:'mouse',isPrimary:true,buttons:1}));
    for(let i=1;i<=6;i++) document.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:x0-15*i,clientY:y0,pointerId:10,buttons:1}));
    document.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,clientX:x0-90,clientY:y0,pointerId:10,buttons:0}));
    return tab().imgs.find(i=>i.id==='${im.id}').w;
  })()`);
  ok('السحب للداخل يصغّر الصورة', im3 < im2.w - 40, { afterIn: im3, afterOut: im2.w });

  // ---------- ٥) تكبير الأيقونة ----------
  const icn = await ev(`(()=>{
    const k=Object.keys(SCI_BY)[0]; addSticker(k);
    const t=tab(); const ic=t.icons[t.icons.length-1]; selIcon=ic.id; renderIcons();
    const el=document.querySelector('.sticker[data-id="'+ic.id+'"]'); const b=el.querySelector('.ih').getBoundingClientRect();
    return {id:ic.id, s:ic.s, x:Math.round(b.left+b.width/2), y:Math.round(b.top+b.height/2)};
  })()`);
  await ev(`(()=>{
    const el=document.querySelector('.sticker[data-id="${icn.id}"]'); const h=el.querySelector('.ih');
    const hb=h.getBoundingClientRect(); const x0=hb.left+hb.width/2, y0=hb.top+hb.height/2;
    h.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:x0,clientY:y0,pointerId:11,pointerType:'mouse',isPrimary:true,buttons:1}));
    for(let i=1;i<=6;i++) document.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:x0+12*i,clientY:y0+12*i,pointerId:11,buttons:1}));
    document.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,clientX:x0+72,clientY:y0+72,pointerId:11,buttons:0}));
  })()`); await sleep(300);
  const icn2 = await ev(`(()=>{const t=tab();const ic=t.icons.find(i=>i.id==='${icn.id}');const el=document.querySelector('.sticker[data-id="${icn.id}"]');return {s:ic.s, css:el.style.width}})()`);
  ok('مقبض الأيقونة يكبّرها', icn2.s > icn.s + 30, { before: icn.s, after: icn2.s, css: icn2.css });
  await shot('5-icon');

  // ---------- ٦) الحاسبة ----------
  const calc = await ev(`(()=>{
    const cases=['100−20%','100+10%','200*5%','50%','(20+30)%','100-20%-10%'];
    const out={}; for(const c of cases){ $('#calcExpr').value=c; out[c]=calcFmt(calcEval(c)); }
    return out;
  })()`);
  ok('١٠٠ − ٢٠٪ = ٨٠', calc['100−20%'] === '80', calc['100−20%']);
  ok('١٠٠ + ١٠٪ = ١١٠', calc['100+10%'] === '110', calc['100+10%']);
  ok('٢٠٠ × ٥٪ = ١٠', calc['200*5%'] === '10', calc['200*5%']);
  ok('٥٠٪ وحدها = ٠٫٥', calc['50%'] === '0.5', calc['50%']);
  ok('(٢٠+٣٠)٪ = ٠٫٥', calc['(20+30)%'] === '0.5', calc['(20+30)%']);
  ok('١٠٠−٢٠٪−١٠٪ = ٧٢ (كل نسبة على الأساس الجديد)', calc['100-20%-10%'] === '72', calc['100-20%-10%']);

  ok('صفر أخطاء JS', logs.length === 0, logs.slice(0, 4));
  console.log(fails ? 'RESULT FAILS ' + fails : 'RESULT ALL PASS');
  ws.close(); chrome.kill();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR ' + e.message); try { chrome.kill(); } catch (_) { } process.exit(1); });
