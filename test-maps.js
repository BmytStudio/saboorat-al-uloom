// فحص خريطة المفاهيم v2
const { spawn } = require('child_process');
const http = require('http'); const WebSocket = require('ws'); const fs=require('fs');
const url=process.argv[2], tag=process.argv[3]||'mp';
const W=+(process.env.W||1366), H=+(process.env.H||768);
const CHROME=process.env.HOME+'/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT=9300+Math.floor(Math.random()*600);
const chrome=spawn(CHROME,['--headless=new','--no-sandbox','--disable-gpu',`--remote-debugging-port=${PORT}`,`--user-data-dir=/tmp/cdpm-${Date.now()}`,`--window-size=${W},${H}`,'about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const getJSON=p=>new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>res(JSON.parse(d)))}).on('error',rej)});
(async()=>{
  let tabs; for(let i=0;i<60;i++){try{tabs=await getJSON('/json/list'); if(tabs.length)break;}catch(_){} await sleep(250);}
  const ws=new WebSocket(tabs[0].webSocketDebuggerUrl,{perMessageDeflate:false,maxPayload:2e8});
  let id=0; const pending=new Map(); const logs=[];
  ws.on('message',m=>{const s=JSON.parse(m); if(s.id&&pending.has(s.id)){pending.get(s.id)(s);pending.delete(s.id);}
    if(s.method==='Runtime.exceptionThrown') logs.push('EXC '+(s.params.exceptionDetails.exception?.description||'').split('\n')[0]);});
  const send=(me,pa={})=>new Promise(r=>{const i=++id;pending.set(i,r);ws.send(JSON.stringify({id:i,method:me,params:pa}))});
  const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});
    if(r.result?.exceptionDetails) return {ERR:r.result.exceptionDetails.text+' '+(r.result.exceptionDetails.exception?.description||'')};
    return r.result?.result?.value;};
  const shot=async n=>{const s=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(`${tag}-${n}.png`,Buffer.from(s.result.data,'base64'));};
  await new Promise(r=>ws.on('open',r)); await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url}); await sleep(7000);

  await ev(`window.__t={
    node:(i)=>document.querySelectorAll('#nodes .node')[i],
    click:(i)=>{const el=__t.node(i); const r=el.getBoundingClientRect();
      const x=r.left+r.width/2, y=r.top+r.height/2;
      el.dispatchEvent(new PointerEvent('pointerdown',{clientX:x,clientY:y,bubbles:true,pointerId:7,isPrimary:true,pointerType:'pen',buttons:1}));
      document.dispatchEvent(new PointerEvent('pointerup',{clientX:x,clientY:y,bubbles:true,pointerId:7,isPrimary:true,pointerType:'pen',buttons:0}));},
    nc:(i)=>{const b=__t.node(i).querySelector('.nc'); __t.click(i); b.dispatchEvent(new MouseEvent('pointerdown',{bubbles:true})); },
    blur:()=>{ if(document.activeElement && document.activeElement.blur) document.activeElement.blur(); },
    type:(t)=>{const a=document.activeElement; if(a&&a.isContentEditable){a.textContent=t; a.dispatchEvent(new Event('input',{bubbles:true})); return true;} return false;},
    clickCanvas:(x,y)=>{ document.querySelector('#viewport').dispatchEvent(new MouseEvent('click',{clientX:x,clientY:y,bubbles:true})); },
    setPanel:(t,r)=>{const i=document.querySelector('#mpText'); i.value=t; i.dispatchEvent(new Event('input',{bubbles:true}));
      if(r!=null){const q=document.querySelector('#mpRel'); q.value=r; q.dispatchEvent(new Event('input',{bubbles:true}));} },
    state:()=>({n:tab().nodes.length, links:tab().links.length, sel:S.mapSel,
      nodes:tab().nodes.map(n=>({id:n.id,x:Math.round(n.x),y:Math.round(n.y),w:Math.round(n.w),h:Math.round(n.h),shape:n.shape,rel:n.rel||'',text:n.text})),
      linksArr:tab().links.map(l=>[l.a,l.b]),
      panel:document.querySelector('#mapPanel').classList.contains('on')})
  }; true`);

  await ev(`document.querySelector('.tool[data-tool="map"]').click()`); await sleep(400);
  const st0=await ev(`__t.state()`);

  // 1) الجذر
  await ev(`__t.clickCanvas(430,250)`); await sleep(500);
  const typedRoot=await ev(`__t.type('الخلية')`); await ev(`__t.blur()`); await sleep(250);
  const root=await ev(`__t.state()`);

  // 2) الجذر: نقرة تحديد + نقرة إضافة
  await ev(`__t.click(0)`); await sleep(250);
  await ev(`__t.click(0)`); await sleep(450);
  const typed1=await ev(`__t.type('النواة')`); await ev(`__t.blur()`); await sleep(200);
  const c1=await ev(`__t.state()`);

  // 3) ابنة ثانية للجذر
  await ev(`__t.click(0)`); await sleep(250);
  await ev(`__t.click(0)`); await sleep(450);
  const typed2=await ev(`__t.type('الميتوكوندريا')`); await ev(`__t.blur()`); await sleep(200);
  const c2=await ev(`__t.state()`);

  // 4) حفيدة تحت النواة (فهرس 1)
  await ev(`__t.click(1)`); await sleep(250);
  await ev(`__t.click(1)`); await sleep(450);
  const typed3=await ev(`__t.type('النوية')`); await ev(`__t.blur()`); await sleep(200);
  const c3=await ev(`__t.state()`);

  // 4ب) كلمات الربط عبر اللوحة
  const relFor=async(i,rel)=>{ await ev(`(()=>{S.mapSel=tab().nodes[${i}].id; renderNodes();})()`); await sleep(200);
    await ev(`(()=>{const q=document.querySelector('#mpRel'); q.value=${JSON.stringify(rel)}; q.dispatchEvent(new Event('input',{bubbles:true}));})()`); await sleep(150); };
  await relFor(1,'تحتوي'); await relFor(2,'تنتج'); await relFor(3,'بداخلها');
  const rels=await ev(`tab().nodes.map(n=>n.rel)`);

  // 5) الأشكال: الجذر سحابة، الميتوكوندريا بيضاوي
  await ev(`(()=>{S.mapSel=tab().nodes[0].id; renderNodes();})()`); await sleep(150);
  await ev(`Array.from(document.querySelectorAll('#mpShapes button')).find(b=>b.dataset.sh==='cloud').click()`); await sleep(300);
  await ev(`(()=>{S.mapSel=tab().nodes[2].id; renderNodes();})()`); await sleep(150);
  await ev(`Array.from(document.querySelectorAll('#mpShapes button')).find(b=>b.dataset.sh==='oval').click()`); await sleep(300);
  const shapes=await ev(`tab().nodes.map(n=>n.shape)`);

  // 6) لون المستوى + إطار فقط
  await ev(`(()=>{const ins=document.querySelectorAll('#mpPal input'); if(ins[1]){ins[1].value='#7B4BEA'; ins[1].dispatchEvent(new Event('input',{bubbles:true}));}
     const c=document.querySelector('#mpFill'); c.checked=false; c.dispatchEvent(new Event('change',{bubbles:true}));})()`); await sleep(400);
  const pal=await ev(`mapCfg().palette.slice(0,3)`);
  const fill=await ev(`mapCfg().fill`);
  await shot('1-built');

  const info=await ev(`(()=>{const svg=document.querySelectorAll('#nodes .node .shp path')[0];
     return {d:svg.getAttribute('d').slice(0,20), fill:svg.getAttribute('fill'), stroke:svg.getAttribute('stroke')};})()`);
  // عيّنة ألوان الخطوط: نصوّر قيم الألوان والسمك من دالة العرض
  const widths=await ev(`[lvlWidth(0),lvlWidth(1),lvlWidth(2),lvlWidth(3)]`);

  const layout=async m=>{ await ev(`autoLayout('${m}')`); await sleep(450); return ev(`__t.state()`); };
  const t1=await layout('tree'); await shot('2-tree');
  const t2=await layout('waterfall'); await shot('3-waterfall');
  const t3=await layout('radial'); await shot('4-radial');
  const t4=await layout('balanced'); await shot('5-balanced');

  const overlap=s=>{let c=0; for(let i=0;i<s.nodes.length;i++)for(let j=i+1;j<s.nodes.length;j++){
    const a=s.nodes[i],b=s.nodes[j]; if(a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y)c++;} return c;};
  const below=s=>{const by={}; s.nodes.forEach(n=>by[n.id]=n); let ok=0,bad=0;
    s.linksArr.forEach(([a,b])=>{ if(by[a]&&by[b]){ (by[b].y>by[a].y?ok++:bad++); }}); return {ok,bad};};

  console.log(JSON.stringify({
    panelOnMap:st0.panel, typed:{typedRoot,typed1,typed2,typed3},
    root:{n:root.n,text:root.nodes[0].text,shape:root.nodes[0].shape},
    afterClickChild:{n:c1.n,links:c1.links,texts:c1.nodes.map(n=>n.text)},
    afterSecondChild:{n:c2.n,links:c2.links,texts:c2.nodes.map(n=>n.text)},
    grandchild:{n:c3.n,links:c3.links,texts:c3.nodes.map(n=>n.text),rels},
    shapes, pal, fill, svg:info, widths,
    tree:{overlap:overlap(t1),below:below(t1),n:t1.n}, waterfall:{overlap:overlap(t2),below:below(t2)},
    radial:{overlap:overlap(t3)}, balanced:{overlap:overlap(t4),below:below(t4)},
    positions:t4.nodes.map(n=>[n.text,n.x,n.y]), logs
  },null,1));
  ws.close(); chrome.kill(); process.exit(0);
})().catch(e=>{console.error('ERR',e);chrome.kill();process.exit(1)});
