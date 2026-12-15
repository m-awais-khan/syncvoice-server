// Isolated Windows WebView2 relay check. ICE JSON arrives on stdin, stays in
// memory, and is never included in reports. Does not change the live broker.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { connectCdp, delay } from './cdp-client.mjs';
import { summarizeRtcStats, requireSelectedRelay } from './turn-evidence.mjs';
import { parseRtcConfiguration } from '../frontend/src/core/rtcConfig.ts';

let input = '';
for await (const chunk of process.stdin) {
  input += chunk;
  if (input.length > 16384) throw Error('ICE input exceeds the allowed size.');
}
let config;
try { config = parseRtcConfiguration({ iceServers: JSON.parse(input), iceTransportPolicy: 'relay' }); }
catch { throw Error('Invalid ICE input. Supply only the ICE server array on stdin.'); }
input = '';
assert(config, 'ICE configuration is required');
const out = resolve('test-artifacts/turn/express-allocation');
mkdirSync(out, { recursive: true });
const report = { checkedAt: new Date().toISOString(),
  scope: 'Isolated Windows WebView2 relay allocation and bidirectional DataChannel traffic, each transport separately. Not app signaling, Android, cross-network, microphone audibility or physical latency.',
  tests: [] };
let child, client;
try {
  const reserve = createServer().listen(0, '127.0.0.1');
  await once(reserve, 'listening');
  const port = reserve.address().port;
  await new Promise(r => reserve.close(r));
  child = spawn(resolve('frontend/src-tauri/target/debug/syncvoice.exe'), [], {
    windowsHide: true, stdio: 'ignore', env: { ...process.env,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`,
      WEBVIEW2_USER_DATA_FOLDER: resolve(out, `profile-${port}`),
    },
  });
  child.on('error', () => {});
  let page;
  for (let n = 0; n < 120; n++) {
    try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page' && /tauri.localhost/.test(t.url)); } catch {}
    if (page) break;
    if (child.exitCode !== null) throw Error('Owned Windows app exited before readiness.');
    await delay(250);
  }
  assert(page, 'Windows debug WebView available');
  client = await connectCdp(page.webSocketDebuggerUrl);
  for (const transport of ['udp', 'tcp']) {
    const iceServers = config.iceServers.map(server => ({ ...server,
      urls: server.urls.filter(url => url.startsWith('turn:') && url.endsWith(`transport=${transport}`)),
    })).filter(server => server.urls.length);
    assert(iceServers.length, `A ${transport} TURN address is required`);
    // The probe catches errors in-page and returns only sanitized evidence.
    await client.evaluate(`(()=>{
      const summarize=${summarizeRtcStats.toString()};
      const peers=[new RTCPeerConnection(${JSON.stringify({ iceServers, iceTransportPolicy: 'relay' })}),new RTCPeerConnection(${JSON.stringify({ iceServers, iceTransportPolicy: 'relay' })})];
      const received=[0,0],errors=[],queues=[[],[]],channels=[];
      window.__relayCheck={done:false};
      const timer=setTimeout(()=>{window.__relayCheck={done:true,passed:false,error:'Relay connection deadline exceeded',iceErrors:errors};peers.forEach(p=>p.close());},30000);
      peers.forEach((pc,i)=>{pc.onicecandidate=e=>{if(e.candidate){const other=peers[1-i];if(other.remoteDescription)other.addIceCandidate(e.candidate).catch(()=>{});else queues[1-i].push(e.candidate);}};pc.onicecandidateerror=e=>errors.push(e.errorCode);});
      const ready=channel=>new Promise(resolve=>{channels.push(channel);channel.onopen=resolve;});
      const remoteReady=new Promise(resolve=>{peers[1].ondatachannel=e=>{e.channel.onmessage=()=>received[1]++;ready(e.channel).then(resolve);};});
      const channel=peers[0].createDataChannel('isolated-relay-check');channel.onmessage=()=>received[0]++;
      const localReady=ready(channel);
      (async()=>{try{
        await peers[0].setLocalDescription(await peers[0].createOffer());
        await peers[1].setRemoteDescription(peers[0].localDescription);
        for(const c of queues[1].splice(0))await peers[1].addIceCandidate(c);
        await peers[1].setLocalDescription(await peers[1].createAnswer());
        await peers[0].setRemoteDescription(peers[1].localDescription);
        for(const c of queues[0].splice(0))await peers[0].addIceCandidate(c);
        await Promise.all([localReady,remoteReady]);
        for(let n=0;n<10;n++){channels.forEach(c=>c.send('relay-check'));await new Promise(r=>setTimeout(r,100));}
        let connections=[];
        // Connected/open can precede a stable succeeded ICE stats sample.
        // Retain the strict succeeded gate and wait a bounded extra interval.
        for(let n=0;n<8;n++){
          await new Promise(r=>setTimeout(r,1000));
          connections=await Promise.all(peers.map(async pc=>({connectionState:pc.connectionState,policy:pc.getConfiguration().iceTransportPolicy,...summarize([...(await pc.getStats()).values()])})));
          if(connections.every(c=>c.connectionState==='connected'&&c.selectedPairs.some(p=>p.state==='succeeded'&&p.bytesSent>0&&p.bytesReceived>0)))break;
        }
        window.__relayCheck={done:true,passed:received.every(n=>n===10),received,connections,iceErrors:errors};
      }catch{window.__relayCheck={done:true,passed:false,error:'Relay negotiation failed',iceErrors:errors};}
      finally{clearTimeout(timer);peers.forEach(p=>p.close());}})();
      return true;
    })()`);
    await client.waitFor('window.__relayCheck?.done', 140);
    const result = await client.evaluate('window.__relayCheck');
    report.tests.push({ transport, ...result });
    try {
      assert(result.passed, result.error ?? 'Bidirectional DataChannel check failed');
      assert.equal(result.connections.length, 2);
      requireSelectedRelay(result.connections);
    } catch { report.tests.at(-1).passed = false; }
    console.log(`${transport}: ${report.tests.at(-1).passed ? 'passed' : 'failed'}`);
  }
  report.result = report.tests.every(test => test.passed) ? 'passed' : 'failed';
  if (report.result !== 'passed') process.exitCode = 1;
} catch {
  report.result = 'failed'; report.error = 'Windows relay check could not complete; no credential diagnostics are retained.';
  process.exitCode = 1;
} finally {
  config = undefined;
  await client?.evaluate('delete window.__relayCheck').catch(() => {});
  client?.close();
  if (child && child.exitCode === null) child.kill();
  writeFileSync(resolve(out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
}
