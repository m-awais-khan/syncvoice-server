import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { mkdirSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { launch, identity } from './start.mjs';
import { connectCdp, delay } from './cdp-client.mjs';
const report={startedAt:new Date().toISOString(),scope:'bundled Windows runtime; no Vite; local LAN-interface proof only'},sessions=[],clients=[];
mkdirSync('test-artifacts/phase3',{recursive:true});
const checkpoint=step=>{console.log(step);writeFileSync('test-artifacts/phase3/bundled-runtime-progress.json',JSON.stringify({...report,step},null,2));};
let sentinel;
async function port(){const s=createServer().listen(0,'127.0.0.1');await once(s,'listening');const value=s.address().port;await new Promise(r=>s.close(r));return value;}
async function start(options){
  const p=await port();process.env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=`--remote-debugging-port=${p} --remote-debugging-address=127.0.0.1`;
  // Concurrent CDP instances need separate WebView2 profiles/options. This is
  // test-only; normal app launches keep their usual profile and no debug port.
  process.env.WEBVIEW2_USER_DATA_FOLDER=resolve(`test-artifacts/phase3/webview-${p}`);
  process.env.SYNCVOICE_NATIVE_FIXTURE_DIR=resolve('test-artifacts/phase3');
  checkpoint(`Launching ${options.mode}`);
  const session=await launch({...options,target:'app',quiet:false});sessions.push(session);checkpoint(`Endpoint ready ${options.mode}`);
  let page;for(let n=0;n<120;n++){try{page=(await(await fetch(`http://127.0.0.1:${p}/json`)).json()).find(t=>t.type==='page'&&/tauri.localhost/.test(t.url));}catch{}if(page)break;await delay(250);}
  if(!page)throw Error('Bundled native window not found');const cdp=await connectCdp(page.webSocketDebuggerUrl);clients.push(cdp);await cdp.waitFor('!!document.querySelector("form")',160);
  return {session,cdp,runtime:await cdp.evaluate(`window.__TAURI_INTERNALS__.invoke('runtime_info')`),page:page.url};
}
async function closeApp(app){
  const exited=once(app.session.children.at(-1),'exit');
  await app.cdp.evaluate(`window.__TAURI_INTERNALS__.invoke('finish_validation')`).catch(error=>{if(!/CDP disconnected/.test(String(error)))throw error;});
  const [code]=await Promise.race([exited,delay(5000).then(()=>{throw Error('Native graceful exit timed out');})]);
  assert.equal(code,0);app.cdp.close();await app.session.stop();
}
const join=async c=>{await c.evaluate(`(()=>{const t=document.querySelectorAll('input[type=text]');t[0].value='BUNDLED-RUNTIME';t[0].dispatchEvent(new Event('input',{bubbles:true}));t[1].value='Phase3';t[1].dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('form').requestSubmit();})()`);await c.waitFor('!!document.querySelector("video")');};
try{
  sentinel=createServer((_req,res)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify({service:'unrelated-owned-test'}));});try{await new Promise((yes,no)=>{sentinel.once('error',no);sentinel.listen(38471,'127.0.0.1',yes);});}catch(error){if(error.code!=='EADDRINUSE')throw error;sentinel=null;}
  const privateApp=await start({mode:'private',brokerPort:38471});
  assert.equal(privateApp.runtime.brokerMode,'private');assert.notEqual(new URL(privateApp.runtime.brokerHttpUrl).port,'38471');assert.equal(privateApp.runtime.advertisedBrokerHttpUrl,null);
  await identity(privateApp.runtime.brokerHttpUrl,privateApp.runtime.brokerInstanceId);
  report.private={runtime:privateApp.runtime,page:privateApp.page,copy:await privateApp.cdp.evaluate('document.body.innerText')};
  checkpoint('Private window verified; closing owned app');await closeApp(privateApp);checkpoint('Private app stopped');await assert.rejects(identity(privateApp.runtime.brokerHttpUrl));
  const host=Object.values(networkInterfaces()).flat().find(n=>n?.family==='IPv4'&&!n.internal&&/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(n.address))?.address;
  if(host){
    const lan=await start({mode:'lan',host,brokerPort:38471});assert.equal(lan.runtime.brokerMode,'lan');await identity(lan.runtime.advertisedBrokerHttpUrl,lan.runtime.brokerInstanceId);
    const copy=await lan.cdp.evaluate('document.body.innerText');assert(copy.includes(lan.runtime.advertisedBrokerHttpUrl));
    mkdirSync('test-artifacts/phase3',{recursive:true});writeFileSync('test-artifacts/phase3/bundled-lan-lobby.png',Buffer.from((await lan.cdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'));
    const remote=await start({mode:'remote',broker:lan.runtime.advertisedBrokerHttpUrl});assert.equal(remote.runtime.brokerMode,'remote');assert.equal(remote.runtime.brokerHttpUrl,lan.runtime.advertisedBrokerHttpUrl);
    await join(lan.cdp);await join(remote.cdp);
    const socket=new WebSocket(lan.runtime.brokerHttpUrl.replace(/^http/,'ws')+'/ws/BUNDLED-RUNTIME?nickname=Verifier');
    const welcome=await new Promise((yes,no)=>{const timer=setTimeout(()=>no(Error('Roster timeout')),5000);socket.addEventListener('message',event=>{clearTimeout(timer);yes(JSON.parse(event.data));},{once:true});socket.addEventListener('error',()=>{clearTimeout(timer);no(Error('Roster connection failed'));},{once:true});});
    assert.equal(welcome.peers.length,2);socket.close();
    await closeApp(remote);await identity(lan.runtime.brokerHttpUrl,lan.runtime.brokerInstanceId);
    report.lan={runtime:lan.runtime,page:lan.page,copy,localInterfaceReachable:true};report.remote={runtime:remote.runtime,joinedSameRoom:true,clientShutdownPreservedHost:true};
    await closeApp(lan);await assert.rejects(identity(lan.runtime.brokerHttpUrl));
  }
  if(sentinel)assert.equal((await(await fetch('http://127.0.0.1:38471')).json()).service,'unrelated-owned-test');
  report.gracefulNativeShutdown=true;report.unrelatedListenerPreserved=sentinel?sentinel.listening:'pre-existing listener left untouched';report.passed=true;
}catch(error){report.failure=String(error.stack||error);checkpoint('Failure; cleaning owned apps');process.exitCode=1;}
finally{
  clients.forEach(c=>c.close());for(const s of sessions.reverse())await s.stop();if(sentinel){sentinel.closeAllConnections();await new Promise(r=>sentinel.close(r));}
  mkdirSync('test-artifacts/phase3',{recursive:true});writeFileSync('test-artifacts/phase3/bundled-runtime-gate.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}
