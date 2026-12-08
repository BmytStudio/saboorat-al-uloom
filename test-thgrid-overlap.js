// قياس تراكب بطاقات المصغّرات: هل تتقاطع مستطيلات البطاقات؟ على عدة مقاسات وأشكال صفحات.
const { spawn } = require('child_process');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const url = process.argv[2] || `file://${process.cwd()}/science-board-v3.html`;
const pdfs = (process.argv[3] || `${process.cwd()}/gt-test.pdf`).split(',');
const prefix = process.argv[4] || 'ov';
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT = 9300 + Math.floor(Math.random() * 600);
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${PORT}`, `--user-data-dir=/tmp/cdpo-${Date.now()}`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const getJSON = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res(JSON.parse(d))); }).on('error', rej); });
let fails = 0;
const ok = (n, c, g) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + ' :: ' + JSON.stringify(g)); };
const VIEWS = [
  { name: 'سطح 1366', w: 1366, h: 768, mobile: false },
  { name: 'جوال 390', w: 390, h: 844, mobile: true },
  { name: 'جوال 412', w: 412, h: 915, mobile: true },
  { name: 'تابلت 768', w: 768, h: 1024, mobile: true }
];
(async () => {
  let tabs; for (let i = 0; i < 80; i++) { try { tabs = await getJSON('/json/list'); if (tabs.length) break; } catch (_) { } await sleep(250); }
  const ws = new WebSocket(tabs[0].webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 2e8 });
  let id = 0; const pending = new Map(); const logs = [];
  ws.on('message', m => { const s = JSON.parse(m); if (s.id && pending.has(s.id)) { pending.get(s.id)(s); pending.delete(s.id); }
    if (s.method === 'Runtime.exceptionThrown') logs.push('EXC ' + (s.params.exceptionDetails.exception?.description || '').split('\n')[0]); });
  const send = (me, pa = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method: me, params: pa })); });
  const ev = async x => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.result?.value;
  const shot = async n => { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${prefix}-${n}.png`, Buffer.from(s.result.data, 'base64')); };
  await new Promise(r => ws.on('open', r));
  await send('Page.enable'); await send('Runtime.enable'); await send('DOM.enable');

  const MEASURE = `(()=>{
    const cards=[...document.querySelectorAll('.thCard')];
    const R=cards.map(c=>{const r=c.getBoundingClientRect();return {i:+c.dataset.p,x:r.left,y:r.top,w:r.width,h:r.height,ar:(r.width/r.height).toFixed(3)}});
    let worst=null, pairs=[];
    for(let a=0;a<R.length;a++) for(let b=a+1;b<R.length;b++){
      const A=R[a],B=R[b];
      const ox=Math.min(A.x+A.w,B.x+B.w)-Math.max(A.x,B.x);
      const oy=Math.min(A.y+A.h,B.y+B.h)-Math.max(A.y,B.y);
      if(ox>0.5&&oy>0.5){ const area=ox*oy; pairs.push({a:A.i,b:B.i,ox:+ox.toFixed(1),oy:+oy.toFixed(1)}); if(!worst||area>worst.area) worst={a:A.i,b:B.i,area:+area.toFixed(0)}; }
    }
    // أصغر فراغ أفقي بين بطاقتين متجاورتين في صف واحد
    const rows={}; R.forEach(r=>{ const k=Math.round(r.y); (rows[k]=rows[k]||[]).push(r); });
    let minGapX=999, minGapY=999;
    Object.values(rows).forEach(row=>{ row.sort((p,q)=>p.x-q.x); for(let i=1;i<row.length;i++){ const g=row[i].x-(row[i-1].x+row[i-1].w); if(g<minGapX) minGapX=+g.toFixed(1); } });
    const ys=[...new Set(R.map(r=>Math.round(r.y)))].sort((a,b)=>a-b);
    for(let i=1;i<ys.length;i++){ const prev=R.filter(r=>Math.round(r.y)===ys[i-1]); const cur=R.filter(r=>Math.round(r.y)===ys[i]); const bottom=Math.max(...prev.map(r=>r.y+r.h)); const g=ys[i]-bottom; if(g<minGapY) minGapY=+g.toFixed(1); }
    const g=getComputedStyle(document.querySelector('#thGrid'));
    const sample=R[0]||{};
    return {n:R.length, overlaps:pairs.length, worst, minGapX, minGapY, rows:ys.length, perRow:(Object.values(rows)[0]||[]).length,
            ar:sample.ar, h:Math.round(sample.h||0), w:Math.round(sample.w||0), gridGap:g.gap, cols:g.gridTemplateColumns.split(' ').length,
            scrollH:document.querySelector('#thGrid').scrollHeight, clientH:document.querySelector('#thGrid').clientHeight};
  })()`;

  for (const v of VIEWS) {
    for (const pdf of pdfs) {
      await send('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: v.mobile ? 2 : 1, mobile: v.mobile });
      await send('Page.navigate', { url }); await sleep(5500);
      const res = await ev(`(async()=>{
        async function loadPdf(path){
          const blob=await (await fetch(path)).blob();
          const file=new File([blob],'b.pdf',{type:'application/pdf'});
          await openPdfFile(file);
          await new Promise(r=>setTimeout(r,2500));
        }
        try{ await loadPdf(${JSON.stringify(pdf)}); }catch(e){ return {err:String(e)}; }
        if(!TABS.length || !tab().doc) return {err:'no doc', total:tab().total};
        openThumbs();
        for(let i=0;i<60;i++){ if(document.querySelectorAll('.thCard img[src^="data:"]').length>=6) break; await new Promise(r=>setTimeout(r,200)); }
        await new Promise(r=>setTimeout(r,600));
        return ${MEASURE};
      })()`);
      const tag = `${v.name} · ${pdf.split('/').pop()}`;
      if (!res || res.err) { ok('قياس ' + tag, false, res); continue; }
      ok('لا تراكب بين البطاقات — ' + tag, res.overlaps === 0, res);
      await shot(`${v.w}-${pdf.split('/').pop().replace('.pdf', '')}`);
    }
  }
  ok('صفر أخطاء JS', logs.length === 0, logs.slice(0, 5));
  console.log(fails === 0 ? 'RESULT ALL PASS' : 'RESULT FAILS ' + fails);
  ws.close(); chrome.kill(); process.exit(0);
})().catch(e => { console.error('ERR', e); chrome.kill(); process.exit(2); });
