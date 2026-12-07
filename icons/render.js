// يرسم دفعة أيقونات من ملف JSON إلى صورة PNG للمراجعة البصرية.
// الاستخدام: node render.js batch.json out-prefix
const { spawn } = require('child_process');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');
const src = process.argv[2], out = process.argv[3] || 'batch';
const W = 1200, H = 900;
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT = 9300 + Math.floor(Math.random() * 600);

let data;
try { data = JSON.parse(fs.readFileSync(src, 'utf8')); }
catch (e) { console.error('JSON_INVALID', e.message); process.exit(2); }
if (!Array.isArray(data)) { console.error('NOT_ARRAY'); process.exit(2); }

const problems = [];
const ids = new Set();
data.forEach((it, i) => {
  const tag = it && it.id ? it.id : ('#' + i);
  if (!it || !it.id || !it.name || !it.body) problems.push(tag + ': حقول ناقصة');
  if (ids.has(it.id)) problems.push(tag + ': id مكرر');
  ids.add(it.id);
  const b = it.body || '';
  if (!/var\(--z1/.test(b)) problems.push(tag + ': لا يستخدم var(--z1)');
  if (/<svg|<script|<image|xlink:href|https?:/.test(b)) problems.push(tag + ': عنصر ممنوع');
  if (/<text/.test(b)) problems.push(tag + ': نص داخل الأيقونة');
  if (/#[0-9a-fA-F]{3,6}/.test(b)) problems.push(tag + ': لون ثابت بدل var');
});

const cells = data.map(it => `<figure><svg viewBox="0 0 24 24" style="--z1:${it.c1};--z2:${it.c2};--z3:${it.c3}">${it.body}</svg><figcaption>${it.name}</figcaption></figure>`).join('');
const html = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>
body{margin:0;background:#fff;font-family:"Cairo",Tahoma,sans-serif;padding:16px}
.g{display:grid;grid-template-columns:repeat(6,1fr);gap:8px}
figure{margin:0;border:1px solid #E4EAEE;border-radius:12px;padding:8px 4px 4px;text-align:center}
svg{width:76px;height:76px;display:block;margin:0 auto;overflow:visible}
figcaption{font-size:12px;color:#33414D;margin-top:4px}
</style></head><body><div class="g">${cells}</div></body></html>`;

const tmp = '/tmp/batch-' + Date.now() + '.html';
fs.writeFileSync(tmp, html);
fs.writeFileSync(out + '-report.json', JSON.stringify({ count: data.length, problems }, null, 1));

const chrome = spawn(CHROME, ['--headless=new','--no-sandbox','--disable-gpu',`--remote-debugging-port=${PORT}`,`--user-data-dir=/tmp/cdpr-${Date.now()}`,`--window-size=${W},${H}`,'about:blank'],{stdio:'ignore'});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const getJSON = p => new Promise((res, rej) => { http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>res(JSON.parse(d)))}).on('error',rej); });
(async () => {
  let tabs; for (let i=0;i<60;i++){ try{ tabs = await getJSON('/json/list'); if(tabs.length) break; }catch(_){ } await sleep(250); }
  const ws = new WebSocket(tabs[0].webSocketDebuggerUrl, {perMessageDeflate:false, maxPayload:2e8});
  let id=0; const pending=new Map();
  ws.on('message', m => { const s = JSON.parse(m); if (s.id && pending.has(s.id)) { pending.get(s.id)(s); pending.delete(s.id); } });
  const send = (me,pa={}) => new Promise(r => { const i=++id; pending.set(i,r); ws.send(JSON.stringify({id:i,method:me,params:pa})); });
  await new Promise(r => ws.on('open', r));
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:1.5,mobile:false});
  await send('Page.navigate',{url:'file://'+path.resolve(tmp)}); await sleep(1500);
  const metrics = await send('Runtime.evaluate',{expression:'document.documentElement.scrollHeight',returnByValue:true});
  const h = Math.min(4000, metrics.result.result.value + 20);
  const shot = await send('Page.captureScreenshot',{format:'png',clip:{x:0,y:0,width:W,height:h,scale:1},captureBeyondViewport:true});
  fs.writeFileSync(out + '-grid.png', Buffer.from(shot.result.data,'base64'));
  console.log(JSON.stringify({ ok: true, count: data.length, problems, png: path.resolve(out + '-grid.png'), h }));
  ws.close(); chrome.kill(); process.exit(0);
})().catch(e => { console.error('ERR', e.message); chrome.kill(); process.exit(1); });
