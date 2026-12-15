// Browser-width status-page checks. This does not establish Android app or voice acceptance.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { brokerUrl, launch } from './start.mjs';
import { connectCdp, delay } from './cdp-client.mjs';

const publicBase = process.argv[2] ? brokerUrl(process.argv[2]) : null;
const out = resolve('test-artifacts/pre-release/status-page', publicBase ? 'public' : '.');
mkdirSync(out, { recursive: true });
const report = { checkedAt: new Date().toISOString(), checks: [], scope: 'Headless Edge, desktop and mobile browser widths' };
let session, browser, client;
try {
  if (!publicBase) session = await launch({ target: 'web', mode: 'private', quiet: true, frontendPort: 0 });
  const listener = createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  browser = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
    '--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    `--remote-debugging-port=${port}`, '--remote-debugging-address=127.0.0.1',
    `--user-data-dir=${resolve(out, `profile-${port}`)}`, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  for (let attempt = 0; attempt < 100 && !client; attempt++) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = pages.find(page => page.type === 'page');
      if (page) client = await connectCdp(page.webSocketDebuggerUrl);
    } catch {}
    if (!client) await delay(200);
  }
  if (!client) throw new Error('Owned headless browser did not start');
  await client.send('Page.navigate', { url: publicBase ?? session.endpoint.httpUrl });
  const state = () => client.evaluate("document.querySelector('.result')?.dataset.state");
  await client.waitFor("document.querySelector('.result')?.dataset.state === 'online'");
  await client.evaluate('document.fonts.ready');
  report.checks.push('Actual runtime endpoint verified by the page');
  for (const [name, width, height, mobile] of [['desktop', 1200, 900, false], ['mobile-width', 390, 844, true]]) {
    await client.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    await delay(150);
    assert.equal(await client.evaluate('document.documentElement.scrollWidth > innerWidth'), false);
    assert.equal(await client.evaluate('document.fonts.check("16px Onest")'), true);
    assert.equal(await client.evaluate('document.querySelector("header img").naturalWidth > 0'), true);
    writeFileSync(resolve(out, `${name}.png`), Buffer.from((await client.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    report.checks.push(`${name} fits the viewport and loads bundled branding/font`);
  }
  await client.evaluate('window.__statusFetch = window.fetch');
  for (const [name, expression] of [
    ['HTTP failure', "async () => new Response('Unavailable', { status: 503 })"],
    ['Loading HTML', "async () => new Response('<html>Starting</html>')"],
    ['Wrong identity', "async () => new Response(JSON.stringify({ service: 'other' }))"],
    ['Network failure', "async () => { throw new TypeError('Network failed'); }"],
    ['Timeout', "async () => { throw new DOMException('Timed out', 'AbortError'); }"],
  ]) {
    await client.evaluate(`window.fetch = ${expression}; document.querySelector('#check-again').click();`);
    await client.waitFor("document.querySelector('.result')?.dataset.state === 'unavailable'");
    assert.equal(await client.evaluate('document.querySelector("#check-again").disabled'), false);
    report.checks.push(`${name} shows a failed check and permits retry`);
  }
  await client.evaluate('window.fetch = window.__statusFetch; document.querySelector("#check-again").click();');
  await client.waitFor("document.querySelector('.result')?.dataset.state === 'online'");
  assert.equal(await state(), 'online');
  report.checks.push('Manual retry recovers to verified online status');
  report.passed = true;
} catch (error) {
  report.failure = String(error);
  process.exitCode = 1;
} finally {
  client?.close();
  if (browser?.pid && browser.exitCode === null) spawnSync('taskkill', ['/PID', String(browser.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
  await session?.stop();
  writeFileSync(resolve(out, 'browser.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}
