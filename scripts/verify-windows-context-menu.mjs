// Actual WebView2 setting plus trusted right-click dispatch. No room/media use.
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { connectCdp, delay } from './cdp-client.mjs';

const branding = process.argv.includes('--branding');
const out = resolve(branding ? 'test-artifacts/branding' : 'test-artifacts/windows-context-menu'); mkdirSync(out, { recursive: true });
const exe = resolve('frontend/src-tauri/target/debug/syncvoice.exe');
const report = { checkedAt: new Date().toISOString(), executableSha256: createHash('sha256').update(readFileSync(exe)).digest('hex'),
  scope: 'Windows browser context-menu suppression only; no playback, voice or cross-network test' };
let child, client, output = '', stderr = '';
try {
  const reserve = createServer().listen(0, '127.0.0.1'); await once(reserve, 'listening');
  const port = reserve.address().port; await new Promise(r => reserve.close(r));
  child = spawn(exe, [], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1`,
    WEBVIEW2_USER_DATA_FOLDER: resolve(out, `profile-${port}`), SYNCVOICE_NATIVE_FIXTURE_DIR: out } });
  child.stdout.on('data', data => output += data); child.stderr.on('data', data => stderr += data);
  let page;
  for (let n = 0; n < 120; n++) {
    try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page' && /tauri.localhost/.test(t.url)); } catch {}
    if (page) break; if (child.exitCode !== null) throw Error('Owned test app exited early'); await delay(250);
  }
  assert(page, 'Bundled app available'); client = await connectCdp(page.webSocketDebuggerUrl);
  await client.waitFor('!!document.querySelector("form")');
  assert(output.includes('SYNCVOICE_WINDOWS_CONTEXT_MENU_ENABLED false'), 'Actual WebView2 getter reports browser menus disabled');
  report.nativeDefaultContextMenusEnabled = false;
  report.runtime = await client.evaluate(`window.__TAURI_INTERNALS__.invoke('runtime_info')`);
  await client.evaluate(`window.__contextChecks=[];document.addEventListener('contextmenu',event=>window.__contextChecks.push({trusted:event.isTrusted,target:event.target.tagName,prevented:event.defaultPrevented}));`);
  report.rightClicks = [];
  for (const selector of ['body', '#join-room-code', 'button[type="submit"]']) {
    const point = await client.evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:${selector === 'body' ? '20' : 'r.x+r.width/2'},y:${selector === 'body' ? '20' : 'r.y+r.height/2'}};})()`);
    await client.send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'right', buttons: 2, clickCount: 1, ...point });
    await client.send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'right', buttons: 0, clickCount: 1, ...point });
    report.rightClicks.push(selector);
  }
  const events = await client.evaluate('window.__contextChecks');
  assert(events.length >= 3 && events.every(e => e.trusted && !e.prevented), 'App contextmenu events remain available without a blanket preventDefault handler');
  report.contextEvents = events;
  await client.evaluate(`document.querySelector('#join-nickname').focus()`);
  await client.send('Input.insertText', { text: 'Context check' });
  assert((await client.evaluate(`document.querySelector('#join-nickname').value`)).includes('Context check'));
  report.textInputWorks = true;
  await client.send('Page.reload'); await client.waitFor('!!document.querySelector("form")');
  report.reloadWorks = true;
  writeFileSync(resolve(out, 'lobby.png'), Buffer.from((await client.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  if (branding) {
    await client.waitFor(`!!document.querySelector('h1')&&[...document.images].some(i=>i.complete&&i.naturalWidth===512)`);
    report.branding = await client.evaluate(`({copy:document.body.innerText,images:[...document.images].map(i=>({src:i.currentSrc,width:i.naturalWidth,height:i.naturalHeight})),favicon:document.querySelector('link[rel=icon]')?.href})`);
    assert(!report.branding.copy.includes('Zero-DB Sub-Frame Synchronized Watch Party'));
    assert(!report.branding.copy.includes('Push-to-Talk Intercom'));
    assert(!report.branding.copy.includes('Sub-40ms zero-jank sync'));
    assert(!report.branding.copy.includes('WebRTC P2P'));
    assert(report.branding.favicon.includes('syncvoice-logo'));
    execFileSync('powershell', ['-NoProfile', '-File', resolve('scripts/capture-native-window.ps1'), '-ProcessId', String(child.pid), '-OutputPath', resolve(out, 'windows-frame.png')], { windowsHide: true });
    await client.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await delay(250);
    report.mobileLayout = await client.evaluate(`({viewport:innerWidth,contentWidth:document.documentElement.scrollWidth,logoVisible:[...document.images].some(i=>i.getBoundingClientRect().width===40)})`);
    assert(report.mobileLayout.contentWidth <= report.mobileLayout.viewport);
    assert(report.mobileLayout.logoVisible);
    writeFileSync(resolve(out, 'mobile-layout.png'), Buffer.from((await client.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    await client.send('Emulation.clearDeviceMetricsOverride');
  }
  assert(!stderr.includes('Unable to disable the browser context menu') && !stderr.includes('Unable to configure the Windows webview'));
  report.result = 'passed';
} catch (error) {
  report.result = 'failed'; report.error = String(error.stack || error); process.exitCode = 1;
} finally {
  if (client) await client.evaluate(`window.__TAURI_INTERNALS__.invoke('finish_validation')`).catch(() => {});
  client?.close();
  if (child && child.exitCode === null) {
    await Promise.race([once(child, 'exit'), delay(3000)]);
    if (child.exitCode === null) execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
  }
  writeFileSync(resolve(out, 'gate.json'), JSON.stringify(report, null, 2) + '\n'); console.log(JSON.stringify(report, null, 2));
}
