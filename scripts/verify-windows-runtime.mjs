import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createServer as portServer } from 'node:net';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { launch, identity } from './start.mjs';
import { connectCdp, delay } from './cdp-client.mjs';
const report={startedAt:new Date().toISOString()},sentinels=[];let session,cdp;
try{
  for(const port of [1420,4000]){
    const s=createServer((_req,res)=>{res.setHeader('Content-Type','application/json');res.setHeader('Access-Control-Allow-Origin','*');res.end('{"service":"unrelated-test"}');});
    try{await new Promise((yes,no)=>{s.once('error',no);s.listen(port,'127.0.0.1',yes);});sentinels.push(s);}catch(error){if(error.code!=='EADDRINUSE')throw error;}
  }
  const reserve=portServer().listen(0,'127.0.0.1');await once(reserve,'listening');const port=reserve.address().port;await new Promise(r=>reserve.close(r));
  process.env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=`--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`;
  session=await launch({target:'windows',quiet:true,noWatch:true});report.devUrl=session.devUrl;report.endpoint=session.endpoint;
  assert.notEqual(new URL(session.devUrl).port,'1420');console.log('Coordinated Windows dev server ready; waiting for native build/window');
  let page;for(let n=0;n<1200;n++){try{page=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t=>t.type==='page'&&t.url.startsWith(session.devUrl));}catch{}if(page)break;if(session.children.at(-1).exitCode!==null)throw Error('Tauri exited before its window was ready');await delay(250);}
  if(!page)throw Error('Native development window did not open');
  cdp=await connectCdp(page.webSocketDebuggerUrl);await cdp.waitFor('!!document.querySelector("form")',240);
  report.pageUrl=page.url;report.runtime=await cdp.evaluate(`window.__TAURI_INTERNALS__.invoke('runtime_info')`);
  assert.equal(report.runtime.brokerHttpUrl,session.endpoint.httpUrl);assert.equal(report.runtime.brokerInstanceId,session.endpoint.instanceId);assert.equal(report.runtime.brokerMode,'remote');
  const submit=broker=>`(()=>{const u=document.querySelector('input[type=url]');u.value=${JSON.stringify(broker)};u.dispatchEvent(new Event('input',{bubbles:true}));const t=document.querySelectorAll('input[type=text]');t[0].value='RUNTIME-GATE';t[0].dispatchEvent(new Event('input',{bubbles:true}));t[1].value='Windows Phase3';t[1].dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('form').requestSubmit();})()`;
  if(sentinels.some(s=>s.address().port===4000)){
    await cdp.evaluate(submit('http://127.0.0.1:4000'));
    await cdp.waitFor(`document.body.innerText.includes('compatible SyncVoice broker')`);
    report.wrongServiceUi=await cdp.evaluate('document.body.innerText');assert(!await cdp.evaluate('!!document.querySelector("video")'));
  }
  await cdp.evaluate(submit(session.endpoint.httpUrl));await cdp.waitFor('!!document.querySelector("video")');
  report.joinedCorrectBroker=true;await identity(session.endpoint.httpUrl,report.runtime.brokerInstanceId);
  await cdp.evaluate(`document.querySelector('button[title="Leave Room"]').click()`);await cdp.waitFor('!!document.querySelector("form")');
  const screenshot=await cdp.send('Page.captureScreenshot',{format:'png'});mkdirSync('test-artifacts/phase3',{recursive:true});writeFileSync('test-artifacts/phase3/windows-runtime-lobby.png',Buffer.from(screenshot.data,'base64'));
  report.passed=true;
}catch(error){report.failure=String(error.stack||error);if(cdp){report.body=await cdp.evaluate('document.body.innerText').catch(()=>null);report.console=cdp.events;}process.exitCode=1;}
finally{
  cdp?.close();await session?.stop();
  for(const s of sentinels){assert.equal((await(await fetch(`http://127.0.0.1:${s.address().port}`)).json()).service,'unrelated-test');await new Promise(r=>s.close(r));}
  report.ownedCleanupComplete=true;mkdirSync('test-artifacts/phase3',{recursive:true});writeFileSync('test-artifacts/phase3/windows-runtime-gate.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}
