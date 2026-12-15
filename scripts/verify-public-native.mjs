// Actual bundled apps -> public broker. Optional --talk-without-media briefly
// captures the two test devices' microphones; no media or recording is saved.
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { randomUUID, createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import WebSocket from '../frontend/node_modules/ws/wrapper.mjs';
import { connectCdp, delay } from './cdp-client.mjs';
import { installRtcProbe, createRtcProbe, readRtcEvidence, requireSelectedConnection, audioPacketTotal } from './turn-evidence.mjs';
import { verifyPublicMedia } from './verify-public-media.mjs';
import { verifyPhase5Controls } from './verify-phase5-controls.mjs';

const serial = process.argv[2];
const windowsOnly = process.argv.includes('--windows-only');
const talkWithoutMedia = process.argv.includes('--talk-without-media');
const verifyRelay = process.argv.includes('--verify-relay');
const isolatedExpressRelay = process.argv.includes('--isolated-express-relay');
const verifyPath = verifyRelay || isolatedExpressRelay || process.argv.includes('--verify-path');
const expectedPolicy = verifyRelay || isolatedExpressRelay ? 'relay' : 'all';
const rtcProbe = isolatedExpressRelay ? createRtcProbe('free.expressturn.com') : installRtcProbe;
const requirePath = connections => requireSelectedConnection(connections, expectedPolicy);
const listen = process.argv.includes('--listen');
const listenSeconds = Number(process.argv.find(arg => arg.startsWith('--listen-seconds='))?.slice(17) ?? 180);
if (!Number.isInteger(listenSeconds) || listenSeconds < 60 || listenSeconds > 900) throw Error('Listening window must be 60–900 seconds.');
const keepPhoneAwake = process.argv.includes('--keep-phone-awake');
const reuseInstalledApk = process.argv.includes('--reuse-installed-apk');
const realMedia = process.argv.includes('--real-media');
const phase5Controls = process.argv.includes('--phase5-controls');
if (phase5Controls && !realMedia) throw Error('Phase5 native controls require the real-media gate.');
if (realMedia && !verifyPath) throw Error('Public real-media gate requires a path verification mode.');
if (verifyPath && windowsOnly) throw Error('Path device proof requires both native apps.');
if (!serial || !/^[\w.-]+$/.test(serial)) throw Error('Provide the authorized Android serial');
const out = resolve(verifyPath ? 'test-artifacts/turn' : 'test-artifacts/public-server'); mkdirSync(out, { recursive: true });
const endpoint = JSON.parse(readFileSync('config/connection.json', 'utf8')).publicBrokerUrl;
const room = `SV-${randomUUID().slice(0, 8).toUpperCase()}`;
const exe = resolve('frontend/src-tauri/target/debug/syncvoice.exe');
const apk = resolve('frontend/src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk');
const adb = resolve('.tools/android-sdk/platform-tools/adb.exe');
const pkg = 'app.syncvoice.player.debug';
const report = { checkedAt: new Date().toISOString(), endpoint, room,
  scope: 'Bundled Windows and installed native Android default endpoint and room-code/nickname join; no physical audio, media sync, TURN or cross-network claim',
  artifacts: Object.fromEntries((windowsOnly ? [exe] : [exe, apk]).map(path => [path, createHash('sha256').update(readFileSync(path)).digest('hex')])) };
if (windowsOnly) report.scope = 'Actual bundled Windows default public join, room UI and inert avatars; no phone, capture, media sync or cross-network acceptance';
if (verifyPath) report.scope = `Selected WebRTC transports under policy ${expectedPolicy}, real audio RTP and optional local-media controls; audible/physical timing acceptance requires separate observations.`;
if (isolatedExpressRelay) report.configurationOverride = 'Only the owned test apps force relay and filter the broker-delivered ICE list to free.expressturn.com. Live broker policy and ordinary apps remain unchanged.';
let child, desktop, phone, forward, phoneStarted = false, observer;
let originalStayOn;
const joined = new Map();
const checkpoint = step => { report.step = step; writeFileSync(resolve(out, 'native-default-progress.json'), JSON.stringify(report, null, 2)); console.log(step); };
async function device(args, binary = false) {
  return new Promise((yes, no) => {
    const p = spawn(adb, ['-s', serial, ...args], { windowsHide: true }); const chunks = []; let error = '';
    const timer = setTimeout(() => { p.kill(); no(Error(`adb timed out: ${args[0]}`)); }, 180000);
    p.stdout.on('data', d => chunks.push(d)); p.stderr.on('data', d => error += d);
    p.on('error', e => { clearTimeout(timer); no(e); });
    p.on('exit', code => { clearTimeout(timer); const output = Buffer.concat(chunks); code === 0 ? yes(binary ? output : output.toString().trim()) : no(Error(error || output.toString())); });
  });
}
async function publicJoin(client, name) {
  const form = await client.evaluate(`({urlFields:document.querySelectorAll('input[type=url]').length,textFields:document.querySelectorAll('input[type=text]').length,copy:document.body.innerText})`);
  assert.equal(form.urlFields, 0); assert.equal(form.textFields, 3);
  assert(!form.copy.includes('Broker address'));
  await client.evaluate(`(()=>{const r=document.querySelector('#join-room-code'),n=document.querySelector('#join-nickname');r.value=${JSON.stringify(room)};r.dispatchEvent(new Event('input',{bubbles:true}));n.value=${JSON.stringify(name)};n.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('form').requestSubmit();})()`);
  await client.waitFor(`!!document.querySelector('button[title="Leave Room"]')`, 360);
  for (let n = 0; n < 80 && !joined.has(name); n++) await delay(100);
  assert(joined.has(name), `${name} appears in the public broker's test-room roster`);
  return { form, peerId: joined.get(name), joined: true };
}
async function roomScreen(client, platform) {
  await client.waitFor(`!!document.querySelector('header img')&&document.querySelector('header img').complete`);
  const screen = await client.evaluate(`({logo:{src:document.querySelector('header img').currentSrc,width:document.querySelector('header img').naturalWidth},emptyState:[...document.querySelectorAll('h2')].find(h=>h.textContent==='No Media Loaded')?.parentElement.innerText})`);
  assert.equal(screen.logo.width, 512);
  assert(screen.logo.src.includes('syncvoice-logo'));
  assert(screen.emptyState.includes('Choose this device’s copy of the same video.'));
  assert(screen.emptyState.includes('it does not transfer local files.'));
  assert(!screen.emptyState.includes('Google') && !screen.emptyState.includes('Drive'));
  const localName = platform === 'windows' ? 'Windows default' : 'Android default';
  screen.avatars = await client.evaluate(`(()=>{const avatar=document.querySelector('[role="img"][title="${localName}"]');if(!avatar)throw Error('Local named avatar missing');const all=[...avatar.parentElement.querySelectorAll('[role="img"]')];return {localTitle:avatar.title,localIsButton:!!avatar.closest('button'),buttons:avatar.parentElement.querySelectorAll('button').length,names:all.map(a=>({title:a.title,label:a.getAttribute('aria-label')})),cursor:getComputedStyle(avatar).cursor};})()`);
  assert.equal(screen.avatars.localTitle, localName);
  assert.equal(screen.avatars.localIsButton, false); assert.equal(screen.avatars.buttons, 0);
  assert.equal(screen.avatars.cursor, 'default');
  assert(screen.avatars.names.every(a => a.title === a.label));
  await client.evaluate(`(()=>{window.__avatarCaptureAttempts=0;window.__avatarOriginalCapture=navigator.mediaDevices.getUserMedia;navigator.mediaDevices.getUserMedia=async()=>{window.__avatarCaptureAttempts++;throw Error('Avatar safety probe blocks microphone capture');};})()`);
  try {
    const point = await client.evaluate(`(()=>{const r=document.querySelector('[role="img"][title="${localName}"]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
    await client.send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', buttons: 1, clickCount: 1, ...point });
    await delay(300);
    await client.send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', buttons: 0, clickCount: 1, ...point });
    await delay(100);
    screen.avatars.pressResult = await client.evaluate(`({captureAttempts:window.__avatarCaptureAttempts,talkButtonStillMuted:!!document.querySelector('button[title^="Hold to Talk"]')})`);
    assert.equal(screen.avatars.pressResult.captureAttempts, 0);
    assert.equal(screen.avatars.pressResult.talkButtonStillMuted, true);
  } finally {
    await client.evaluate(`navigator.mediaDevices.getUserMedia=window.__avatarOriginalCapture;delete window.__avatarOriginalCapture;`);
  }
  writeFileSync(resolve(out, `${platform}-room-branding.png`), Buffer.from((await client.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  return screen;
}
async function emptyTalk(client, other, platform) {
  const inspect = `({tracks:window.__emptyTalkStreams.flatMap(s=>s.getAudioTracks().map(t=>t.readyState)),talking:!!document.querySelector('button[title="Release / click to Mute"]'),empty:!![...document.querySelectorAll('h2')].find(h=>h.textContent==='No Media Loaded'),buffering:/Buffering Stream|Synchronizing Buffers|Loading video segment/.test(document.body.innerText)})`;
  await client.evaluate(`(()=>{window.__emptyTalkStreams=[];window.__emptyTalkErrors=[];window.__emptyTalkCapture=navigator.mediaDevices.getUserMedia;navigator.mediaDevices.getUserMedia=async function(...args){try{const stream=await window.__emptyTalkCapture.apply(this,args);window.__emptyTalkStreams.push(stream);return stream;}catch(error){window.__emptyTalkErrors.push({name:error.name,message:error.message});throw error;}};})()`);
  let point;
  const result = { capture: 'real microphone; lifecycle/UI and RTP evidence recorded separately from audible acceptance' };
  report.emptyTalk[platform] = result;
  try {
    // Permission applies only to the owned debug WebView, not machine settings.
    if (platform === 'windows') {
      await client.send('Browser.grantPermissions', { origin: 'http://tauri.localhost', permissions: ['audioCapture'] });
      result.debugWebViewPermissionGranted = true;
    }
    result.before = await client.evaluate(inspect);
    assert.equal(result.before.empty, true); assert.equal(result.before.buffering, false);
    const senderBefore = verifyPath ? await client.evaluate(readRtcEvidence) : null;
    const receiverBefore = verifyPath ? await other.evaluate(readRtcEvidence) : null;
    // The app can hide controls while the connection/relay gate runs.
    await client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 100, y: 100 });
    point = await client.evaluate(`(()=>{const b=document.querySelector('button[title^="Hold to Talk"]');if(!b)throw Error('Muted Talk button missing');const r=b.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`);
    await client.send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', buttons: 1, clickCount: 1, ...point });
    await client.waitFor(`(${inspect}).talking && (${inspect}).tracks.includes('live')`);
    await delay(verifyPath ? 4000 : 400);
    result.held = await client.evaluate(inspect);
    assert.equal(result.held.buffering, false); assert.equal(result.held.empty, true);
    if (other) {
      result.otherPeerBuffering = await other.evaluate(`/Buffering Stream|Synchronizing Buffers|Loading video segment/.test(document.body.innerText)`);
      assert.equal(result.otherPeerBuffering, false);
    }
    if (verifyPath) {
      // New audio transceivers can require negotiation after the first Talk.
      for (let n = 0; n < 60; n++) {
        const sent = await client.evaluate(readRtcEvidence), received = await other.evaluate(readRtcEvidence);
        result.rtp = {
          outboundPackets: audioPacketTotal(sent, 'outbound-rtp') - audioPacketTotal(senderBefore, 'outbound-rtp'),
          inboundPackets: audioPacketTotal(received, 'inbound-rtp') - audioPacketTotal(receiverBefore, 'inbound-rtp'),
        };
        result.selectedTransports = { sender: sent, receiver: received };
        if (result.rtp.outboundPackets > 5 && result.rtp.inboundPackets > 5) {
          // Adding the answering peer's first microphone renegotiates media;
          // transport counters can settle just after RTP starts advancing.
          try {
            requirePath(sent); requirePath(received);
            result.transportTrafficProven = true;
            if (verifyRelay) result.relayTrafficProven = true;
            break;
          } catch { /* retain last evidence and wait within the same deadline */ }
        }
        await delay(250);
      }
      assert(result.rtp.outboundPackets > 5 && result.rtp.inboundPackets > 5, 'Talk audio RTP crosses the selected relay in both send and receive stats');
      assert.equal(result.transportTrafficProven, true, 'Selected transport remains proven after audio negotiation');
    }
    writeFileSync(resolve(out, `${platform}-empty-talk.png`), Buffer.from((await client.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  } catch (error) {
    result.failure = await client.evaluate(`({captureErrors:window.__emptyTalkErrors,body:document.body.innerText})`).catch(() => null);
    writeFileSync(resolve(out, `${platform}-talk-failure.png`), Buffer.from((await client.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    throw error;
  } finally {
    if (point) await client.send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', buttons: 0, clickCount: 1, ...point }).catch(() => {});
    await client.evaluate(`navigator.mediaDevices.getUserMedia=window.__emptyTalkCapture;delete window.__emptyTalkCapture;`).catch(() => {});
  }
  try {
    await client.waitFor(`!(${inspect}).talking && (${inspect}).tracks.length>0 && (${inspect}).tracks.every(s=>s==='ended')`);
    result.released = await client.evaluate(inspect);
    assert.equal(result.released.buffering, false);
    return result;
  } finally {
    await client.evaluate(`window.__emptyTalkStreams.forEach(s=>s.getTracks().forEach(t=>t.stop()))`).catch(() => {});
  }
}
try {
  const reserve = createServer().listen(0, '127.0.0.1'); await once(reserve, 'listening');
  const port = reserve.address().port; await new Promise(r => reserve.close(r));
  const env = { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`,
    WEBVIEW2_USER_DATA_FOLDER: resolve(out, `default-profile-${port}`), SYNCVOICE_NATIVE_FIXTURE_DIR: out };
  for (const key of ['SYNCVOICE_BROKER_MODE', 'SYNCVOICE_BROKER_URL', 'SYNCVOICE_BROKER_INSTANCE_ID', 'SYNCVOICE_BROKER_PORT', 'SYNCVOICE_LAN_HOST']) delete env[key];
  if (realMedia) env.SYNCVOICE_NATIVE_REAL_FILE = JSON.parse(readFileSync('test-artifacts/phase2/real-media/source-metadata.json', 'utf8')).source;
  child = spawn(exe, [], { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = ''; child.stdout.on('data', data => output += data); child.stderr.on('data', () => {});
  checkpoint('Opening Windows executable with no connection environment');
  let page;
  for (let n = 0; n < 120; n++) {
    try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page' && /tauri.localhost/.test(t.url)); } catch {}
    if (page) break; if (child.exitCode !== null) throw Error('Owned Windows app exited before readiness'); await delay(250);
  }
  assert(page, 'Bundled Windows page available'); desktop = await connectCdp(page.webSocketDebuggerUrl);
  await desktop.waitFor('!!document.querySelector("form")');
  if (verifyPath) await desktop.evaluate(rtcProbe);
  report.windowsRuntime = await desktop.evaluate(`window.__TAURI_INTERNALS__.invoke('runtime_info')`);
  assert.equal(report.windowsRuntime.brokerHttpUrl, endpoint); assert.equal(report.windowsRuntime.brokerMode, 'remote');
  assert.equal(report.windowsRuntime.brokerInstanceId, null); assert.equal(report.windowsRuntime.advertisedBrokerHttpUrl, null);
  assert.equal(report.windowsRuntime.nativePlayback, true);
  writeFileSync(resolve(out, 'windows-default-lobby.png'), Buffer.from((await desktop.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  observer = new WebSocket(`${endpoint.replace(/^http/, 'ws')}/ws/${room}?intent=create&nickname=Synthetic-observer`);
  observer.on('message', data => { const m = JSON.parse(data.toString()); if (m.type === 'PEER_JOINED') joined.set(m.peer.nickname, m.peer.peer_id); });
  await new Promise((yes, no) => {
    const timer = setTimeout(() => no(Error('Public observer timeout')), 80000);
    observer.once('open', () => { clearTimeout(timer); yes(); });
    observer.once('error', error => { clearTimeout(timer); no(error); });
  });
  report.windowsJoin = await publicJoin(desktop, 'Windows default');
  report.windowsRoomScreen = await roomScreen(desktop, 'windows');
  assert(!output.includes('SYNCVOICE_BROKER_READY'), 'Ordinary Windows launch does not start a private broker');
  checkpoint(windowsOnly ? 'Windows public join and inert avatar checks passed' : 'Windows default public join passed; installing native APK');

  if (!windowsOnly) {
  if (reuseInstalledApk) {
    const path = (await device(['shell', 'pm', 'path', pkg])).split('\n').find(line => line.endsWith('/base.apk'))?.replace(/^package:/, '').trim();
    assert(path && /^\/data\/app\/[\w~+./=-]+\/base\.apk$/.test(path), 'Installed package has a bounded base APK path');
    const hash = (await device(['shell', 'sha256sum', path])).split(/\s+/)[0];
    assert.equal(hash, report.artifacts[apk], 'Installed APK exactly matches the hashed local artifact');
    report.install = 'Reused installed APK after exact SHA256 match';
  } else report.install = await device(['install', '-r', apk]);
  if (keepPhoneAwake) {
    originalStayOn = await device(['shell', 'settings', 'get', 'global', 'stay_on_while_plugged_in']);
    assert(/^[0-7]$/.test(originalStayOn), 'Known phone stay-awake setting can be restored');
    await device(['shell', 'svc', 'power', 'stayon', 'usb']);
  }
  report.phonePower = (await device(['shell', 'dumpsys', 'power'])).split('\n').filter(line => /mWakefulness=/.test(line)).join('').trim();
  if (!report.phonePower.includes('Awake')) throw Error('Please unlock the phone for the Android join-screen check');
  await device(['shell', 'am', 'start', '-W', '-n', `${pkg}/app.syncvoice.player.MainActivity`]); phoneStarted = true;
  checkpoint('Native APK installed; inspecting foreground WebView');
  let socket;
  for (let n = 0; n < 40; n++) {
    const pid = await device(['shell', 'pidof', pkg]).catch(() => '');
    socket = (await device(['shell', 'cat', '/proc/net/unix'])).split('\n').map(s => s.trim().split(/\s+/).at(-1)).find(s => s?.endsWith(`webview_devtools_remote_${pid}`));
    if (socket) break; await delay(250);
  }
  assert(socket, 'Unlock phone and keep SyncVoice visible');
  forward = await device(['forward', 'tcp:0', `localabstract:${socket.replace(/^@/, '')}`]);
  let phonePage;
  for (let n = 0; n < 40; n++) {
    phonePage = (await (await fetch(`http://127.0.0.1:${forward}/json`)).json()).find(t => t.type === 'page' && /tauri.localhost/.test(t.url));
    if (phonePage) break; await delay(250);
  }
  assert(phonePage, 'Foreground bundled phone page available'); phone = await connectCdp(phonePage.webSocketDebuggerUrl);
  await phone.waitFor('!!document.querySelector("form")');
  if (verifyPath) await phone.evaluate(rtcProbe);
  report.androidRuntime = await phone.evaluate(`window.__TAURI_INTERNALS__.invoke('runtime_info')`);
  assert.equal(report.androidRuntime.brokerHttpUrl, endpoint); assert.equal(report.androidRuntime.nativePlayback, true);
  assert.equal(report.androidRuntime.brokerInstanceId, null);
  writeFileSync(resolve(out, 'android-default-lobby.png'), Buffer.from((await phone.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  report.androidJoin = await publicJoin(phone, 'Android default');
  report.androidRoomScreen = await roomScreen(phone, 'android');
  const reverse = await device(['reverse', '--list']); report.adbReverse = reverse;
  assert(!reverse.includes('tcp:443'), 'No public-broker adb reverse');
  }
  if (verifyPath) {
    // The synthetic observer cannot answer clock pings or play media. Remove
    // it before action tests so clock authority belongs to an actual app.
    observer.close(1000, 'Native peers joined');
    for (const client of [desktop, phone]) await client.waitFor(`!document.querySelector('[role="img"][title="Synthetic-observer"]')`, 160);
    checkpoint(`Waiting for selected transport pairs under policy ${expectedPolicy}`);
    for (let n = 0; n < 120; n++) {
      report.selectedRelay = { windows: await desktop.evaluate(readRtcEvidence), android: await phone.evaluate(readRtcEvidence) };
      try { requirePath(report.selectedRelay.windows); requirePath(report.selectedRelay.android); break; }
      catch (error) { if (n === 119) throw error; await delay(250); }
    }
  }
  if (talkWithoutMedia || verifyPath) {
    report.emptyTalk = {};
    checkpoint('Checking Talk microphone lifecycle without selecting media');
    report.emptyTalk.windows = await emptyTalk(desktop, phone, 'windows');
    if (phone) report.emptyTalk.android = await emptyTalk(phone, desktop, 'android');
  }
  if (realMedia) {
    checkpoint('Checking the real local episode, two-way actions, chat and reconnect');
    await verifyPublicMedia({ desktop, phone, device, out, report });
  }
  if (phase5Controls) { checkpoint('Checking Phase5 keyboard, touch, panels, rebinding and readiness'); await verifyPhase5Controls({desktop,phone,device,out,report}); }
  if (listen) {
    report.listeningFile = resolve(out, `listen-${room}.json`);
    report.listeningDeadline = new Date(Date.now() + listenSeconds * 1000).toISOString();
    checkpoint(`Ready for manual two-way listening; owned apps remain open for up to ${listenSeconds} seconds`);
    for (let n = 0; n < listenSeconds * 4 && !existsSync(report.listeningFile); n++) await delay(250);
    report.manualListening = existsSync(report.listeningFile) ? JSON.parse(readFileSync(report.listeningFile, 'utf8')) : { result: 'not observed before timeout' };
  }
  report.result = 'passed'; checkpoint(windowsOnly ? 'Windows avatar gate passed' : 'Both native apps joined the public room with only code and nickname');
} catch (error) {
  report.result = 'failed'; report.error = String(error.stack || error); process.exitCode = 1;
} finally {
  for (const client of [phone, desktop]) {
    if (client) await client.evaluate(`document.querySelector('button[title="Leave Room"]')?.click()`).catch(() => {});
  }
  phone?.close(); observer?.close();
  if (phoneStarted) await device(['shell', 'am', 'force-stop', pkg]).catch(error => report.phoneCleanup = String(error));
  if (originalStayOn !== undefined && /^[0-7]$/.test(originalStayOn)) {
    await device(['shell', 'settings', 'put', 'global', 'stay_on_while_plugged_in', originalStayOn]).catch(error => report.powerCleanup = String(error));
  }
  if (forward) await device(['forward', '--remove', `tcp:${forward}`]).catch(error => report.forwardCleanup = String(error));
  if (desktop) await desktop.evaluate(`window.__TAURI_INTERNALS__.invoke('finish_validation')`).catch(() => {});
  desktop?.close();
  if (child && child.exitCode === null) {
    await Promise.race([once(child, 'exit'), delay(3000)]);
    if (child.exitCode === null) execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
  }
  writeFileSync(resolve(out, 'native-default-gate.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(verifyPath ? { result: report.result, room, expectedPolicy,
    voice: Object.fromEntries(Object.entries(report.emptyTalk ?? {}).map(([name, result]) => [name, { rtp: result.rtp, transport: result.transportTrafficProven, released: result.released?.tracks }])),
    media: report.publicMedia && { result: report.publicMedia.result, fingerprint: report.publicMedia.fingerprintMatched, chat: report.publicMedia.chatBothDirections, reconnect: report.publicMedia.brokerReconnectPassed },
    manualListening: report.manualListening, error: report.error?.split('\n')[0], report: resolve(out, 'native-default-gate.json') } : report, null, 2));
}
