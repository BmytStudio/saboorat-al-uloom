const { spawn } = require('child_process');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const url = process.argv[2];
const pdf = process.argv[3];
const W = 1366, H = 768;
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT = 9300 + Math.floor(Math.random() * 600);
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${PORT}`, `--user-data-dir=/tmp/cdpc-${Date.now()}`, `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const getJSON = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res(JSON.parse(d))); }).on('error', rej); });
(async () => {
  let tabs; for (let i = 0; i < 80; i++) { try { tabs = await getJSON('/json/list'); if (tabs.length) break; } catch (_) { } await sleep(250); }
  const ws = new WebSocket(tabs[0].webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 2e8 });
  let id = 0; const pending = new Map(); const logs = [];
  ws.on('message', m => { const s = JSON.parse(m); if (s.id && pending.has(s.id)) { pending.get(s.id)(s); pending.delete(s.id); }
    if (s.method === 'Runtime.exceptionThrown') logs.push('EXC ' + (s.params.exceptionDetails.exception?.description || '').split('\n')[0]);
    if (s.method === 'Runtime.consoleAPICalled' && s.params.type === 'error') logs.push('ERR ' + s.params.args.map(a => a.value || a.description || '').join(' ').slice(0, 200)); });
  const send = (me, pa = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method: me, params: pa })); });
  const ev = async x => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.result?.value;
  await new Promise(r => ws.on('open', r));
  await send('Page.enable'); await send('Runtime.enable'); await send('DOM.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url }); await sleep(6000);
  const doc = await send('DOM.getDocument', { depth: -1 });
  const q = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#filePdf' });
  await send('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files: [pdf] });
  await sleep(9000);
  await ev('goPage(1)'); await sleep(3000);
  const info = await ev(`(()=>{const t=tab();const cs=[...t.pageEl.querySelectorAll('canvas')];
    return {n:cs.length, sizes:cs.map(c=>[c.width,c.height,c.style.width,c.style.height]), pe:[t.pageEl.style.width,t.pageEl.style.height],
      url:cs[0].toDataURL('image/png').length}})()`);
  console.log('INFO ' + JSON.stringify(info));
  const b64 = await ev(`tab().pageEl.querySelector('canvas').toDataURL('image/png')`);
  fs.writeFileSync('dgc-canvas.png', Buffer.from(b64.split(',')[1], 'base64'));
  const s = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dgc-screen.png', Buffer.from(s.result.data, 'base64'));
  console.log('LOGS ' + JSON.stringify(logs));
  ws.close(); chrome.kill();
})().catch(e => { console.log('ERR ' + e.message); try { chrome.kill(); } catch (_) { } process.exit(1); });
