// فحص النسخة التي تعمل مباشرة: تصدير من ملف محلي، ثم فتحها بلا إنترنت.
const { spawn } = require('child_process');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const url = process.argv[2] || `file://${process.cwd()}/science-board-v3.html`;
const pdf = process.argv[3] || `${process.cwd()}/gt-test.pdf`;
const prefix = process.argv[4] || 'sa';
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
  const ws = new WebSocket(tabs[0].webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 4e8 });
  let id = 0; const pending = new Map(); const logs = [];
  ws.on('message', m => { const s = JSON.parse(m); if (s.id && pending.has(s.id)) { pending.get(s.id)(s); pending.delete(s.id); }
    if (s.method === 'Runtime.exceptionThrown') logs.push('EXC ' + (s.params.exceptionDetails.exception?.description || s.params.exceptionDetails.text || '').split('\n')[0]);
    if (s.method === 'Runtime.consoleAPICalled' && s.params.type === 'error') logs.push('ERR ' + s.params.args.map(a => a.value || a.description || '').join(' ').slice(0, 160)); });
  const send = (me, pa = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method: me, params: pa })); });
  const ev = async x => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.result?.value;
  const shot = async n => { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${prefix}-${n}.png`, Buffer.from(s.result.data, 'base64')); };
  await new Promise(r => ws.on('open', r));
  await send('Page.enable'); await send('Runtime.enable'); await send('DOM.enable'); await send('Network.enable');
  await send('Page.navigate', { url }); await sleep(6000);

  // كتاب + حبر + صفحة ٥
  const doc = await send('DOM.getDocument', { depth: -1 });
  const q = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#filePdf' });
  await send('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files: [pdf] }); await sleep(9000);
  await ev(`(()=>{const t=tab(); t.strokes.push({t:'pen',c:'#C0392B',s:4,page:0,pts:[[200,200],[260,240],[320,210]]}); redraw(); goPage(4); return 1})()`);
  await sleep(1500);
  // تصدير: نعترض التنزيل ونقرأ النص
  const cap = await ev(`(async()=>{
     let txt=null,name='';
     const orig=window.downloadBlob;
     window.downloadBlob=async(b,n)=>{ name=n; txt=await b.text(); };
     try{ await exportStandalone(); }catch(e){ return {err:String(e)}; }
     for(let i=0;i<400 && !txt;i++) await new Promise(r=>setTimeout(r,50));
     window.downloadBlob=orig;
     return {name, len:txt?txt.length:0, text:txt};
  })()`);
  if (!cap || cap.err) { ok('التصدير يعمل', false, cap); }
  const html = cap && cap.text ? cap.text : '';
  ok('النسخة صُدّرت', html.length > 1000000, { len: html.length, name: cap && cap.name });
  ok('بها بذرة الدرس', html.includes('lessonSeed'), html.includes('lessonSeed'));
  ok('بها المكتبات المضمّنة', (html.match(/data-gz="1"/g) || []).length >= 2, (html.match(/data-gz="1"/g) || []).length);
  ok('بها الحبر المحفوظ', html.includes('"strokes"'), html.includes('"strokes"'));
  fs.writeFileSync('/tmp/standalone-test.html', html);

  // فتحها بلا إنترنت
  await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await send('Page.navigate', { url: 'file:///tmp/standalone-test.html' }); await sleep(7000);
  const st = await ev(`(()=>{let s=null;try{const t=TABS.find(x=>x.kind==='pdf');
     s={tabs:TABS.length,kind:t?t.kind:'none',page:t?t.page:-1,total:t?t.total:0,strokes:t?t.strokes.length:0,
        thumbsDisabled:document.querySelector('#thumbsBtn').disabled,pager:document.querySelector('#pageLbl').textContent};}catch(e){ s={err:String(e)} } return s})()`);
  ok('النسخة المصدَّرة تُقلع بلا إنترنت وتستعيد الدرس', st && st.tabs >= 2 && st.kind === 'pdf' && st.page === 4 && st.strokes === 1, st);
  ok('لا أرقام صفحات وهمية قبل فتح الملف', st.thumbsDisabled === true && st.pager === '—', st);
  ok('لا أخطاء JS عند الإقلاع', logs.length === 0, logs.slice(0, 4));
  // فعّل تبويب الكتاب: يجب أن تظهر رسالة واضحة لا صفحة فارغة
  await ev(`(()=>{const i=TABS.findIndex(x=>x.kind==='pdf'); if(i>=0) activate(i); return i})()`); await sleep(800);
  const miss = await ev(`(()=>{const m=document.querySelector('.pdfmiss'); if(!m) return {none:true};
     const b=m.querySelector('button'), r=m.getBoundingClientRect();
     return {title:m.querySelector('b').textContent, btn:b.textContent, rect:[Math.round(r.width),Math.round(r.height)]}})()`);
  ok('تبويب الكتاب الناقص يشرح الحالة وزر يفتح الملف', !miss.none && /غير مضمَّن/.test(miss.title) && /افتح/.test(miss.btn), miss);
  await shot('1-opened');
  // فتح الملف من الزر: يُكمل نفس التبويب لا يضيف تبويباً
  const before = await ev(`TABS.length`);
  const doc2 = await send('DOM.getDocument', { depth: -1 });
  const q2 = await send('DOM.querySelector', { nodeId: doc2.result.root.nodeId, selector: '#filePdf' });
  await send('DOM.setFileInputFiles', { nodeId: q2.result.nodeId, files: [pdf] }); await sleep(9000);
  const after2 = await ev(`(()=>{const t=TABS.find(x=>x.kind==='pdf');return {tabs:TABS.length,doc:!!t.doc,total:t.total,
     ph:!!document.querySelector('.pdfmiss'),canvas:!!(t.pageEl&&t.pageEl.querySelector('canvas')),page:t.page,
     lbl:document.querySelector('#pageLbl').textContent,thumbsDisabled:document.querySelector('#thumbsBtn').disabled}})()`);
  ok('فتح الملف يُكمل نفس التبويب (بلا تبويب زائد)', after2.tabs === before && after2.doc === true && after2.total === 25, after2);
  ok('الصفحة والحبر محفوظان بعد إعادة الربط', after2.page === 4 && after2.ph === false && after2.canvas === true, after2);
  ok('المصغّرات صارت متاحة', after2.thumbsDisabled === false, after2);
  await ev(`document.querySelector('#thumbsBtn').click()`); await sleep(600);
  let th = 0;
  for (let i = 0; i < 80; i++) { th = await ev(`[...document.querySelectorAll('.thCard img')].filter(i=>i.naturalWidth>0).length`); if (th >= 8) break; await sleep(250); }
  ok('المصغّرات تعمل في النسخة المحلية', th >= 8, th);
  await shot('2-reopened');
  console.log(fails === 0 ? 'RESULT ALL PASS' : 'RESULT FAILS ' + fails);
  ws.close(); chrome.kill(); process.exit(fails === 0 ? 0 : 1);
})().catch(e => { console.error('ERR', e); chrome.kill(); process.exit(2); });
