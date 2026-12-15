// Actual room UI -> existing lockstep -> native libmpv, over the public broker.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { delay } from './cdp-client.mjs';
import { verifyNativePair } from './verify-native-pair.mjs';

const ready = 'window.__phase2Native?.state.ready && !window.__phase2Native?.state.seeking && !window.__phase2Native?.error';
const state = `({state:window.__phase2Native?.state,ageMs:performance.now()-(window.__phase2NativeAt??performance.now())})`;
const click = title => `(()=>{const b=document.querySelector('button[title=${JSON.stringify(title)}]');if(!b)throw Error('Control missing: '+${JSON.stringify(title)});b.click();})()`;

export async function verifyPublicMedia({ desktop, phone, device, out, report }) {
  report.publicMedia = { scope: 'Real local files, UI actions, chat, broker-transport reconnect and software state samples; not physical latency or audible acceptance.' };
  const evidence = report.publicMedia;
  const xml = async () => {
    await device(['shell', 'uiautomator', 'dump', '--compressed', '/data/local/tmp/syncvoice-turn-picker.xml']);
    return device(['shell', 'cat', '/data/local/tmp/syncvoice-turn-picker.xml']);
  };
  async function tapLabel(labels) {
    for (const match of (await xml()).matchAll(/<node\b[^>]*>/g)) {
      const node = match[0], text = node.match(/text="([^"]*)"/)?.[1] ?? '', desc = node.match(/content-desc="([^"]*)"/)?.[1] ?? '';
      if (!labels.some(label => text === label || text === label.replace(/\.mkv$/, '') || desc === label || desc.startsWith(label + ','))) continue;
      const b = node.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
      if (b) { await device(['shell', 'input', 'tap', String(Math.round((+b[1] + +b[3]) / 2)), String(Math.round((+b[2] + +b[4]) / 2))]); return true; }
    }
    return false;
  }
  async function chooseFixture(name) {
    await delay(500);
    if (await tapLabel([name])) return;
    await tapLabel(['Show roots', 'Open navigation drawer']);
    if (!await tapLabel(['Downloads', 'Download'])) throw Error('Downloads root missing in the phone file picker.');
    if (!await tapLabel(['SyncVoicePhase2'])) throw Error('Authorized phone fixture folder missing.');
    if (!await tapLabel([name])) throw Error('Authorized episode missing in the phone picker.');
  }
  for (const client of [desktop, phone]) {
    await client.evaluate(`(async()=>{window.__phase2Native=null;await window.__TAURI_INTERNALS__.invoke('plugin:event|listen',{event:'native-playback',target:{kind:'Any'},handler:window.__TAURI_INTERNALS__.transformCallback(e=>{window.__phase2Native=e.payload;window.__phase2NativeAt=performance.now();})});})()`);
  }
  // Reuse the previously exercised native action/lifecycle checks, using the
  // current public room and no broker reverse or direct play/seek commands.
  report.fixtures = [];
  await verifyNativePair({ phone, desktop, device, chooseFixture, tapPermission: async () => false, report, out, options: ['--keep-room'] });
  assert.equal(report.completed, true, 'Existing paired native action/lifecycle gate passes');
  for (const client of [desktop, phone]) await client.waitFor(`!!document.querySelector('header [title^="All peers share the same size"]')`, 160);
  evidence.fingerprintMatched = true;
  evidence.fixture = { name: 'fmab-real.mkv', source: 'authorized local episode on each device' };
  await phone.evaluate(click('Play'));
  for (const client of [desktop, phone]) await client.waitFor(`${ready} && !window.__phase2Native.state.paused`, 160);
  await phone.evaluate(click('Pause'));
  for (const client of [desktop, phone]) await client.waitFor('window.__phase2Native?.state.paused');
  evidence.phonePause = { windows: await desktop.evaluate(state), android: await phone.evaluate(state) };

  for (const client of [desktop, phone]) await client.evaluate(click('Open Chat'));
  for (const [sender, receiver, text] of [[desktop, phone, 'Windows public relay chat'], [phone, desktop, 'Phone public relay chat']]) {
    await sender.evaluate(`(()=>{const i=document.querySelector('input[placeholder="Type a message..."]');if(!i)throw Error('Chat input missing');i.value=${JSON.stringify(text)};i.dispatchEvent(new Event('input',{bubbles:true}));i.form.requestSubmit();})()`);
    await receiver.waitFor(`document.body.innerText.includes(${JSON.stringify(text)})`);
  }
  evidence.chatBothDirections = true;
  for (const client of [desktop, phone]) await client.evaluate(click('Close Chat'));

  await desktop.evaluate(click('Play'));
  for (const client of [desktop, phone]) await client.waitFor(`${ready} && !window.__phase2Native.state.paused`);
  evidence.softwareSamples = [];
  for (let n = 0; n < 10; n++) {
    await delay(2000);
    const windows = await desktop.evaluate(state), android = await phone.evaluate(state);
    evidence.softwareSamples.push({ windows, android, rawPositionDifferenceMs: (windows.state.position - android.state.position) * 1000 });
  }
  await phone.evaluate(click('Pause'));
  for (const client of [desktop, phone]) await client.waitFor('window.__phase2Native?.state.paused');

  const count = await phone.evaluate('window.__svRtcProbe.sockets.length');
  evidence.beforeReconnect = { windows: await desktop.evaluate(state), android: await phone.evaluate(state) };
  await phone.evaluate(`window.__svRtcProbe.sockets.at(-1).close(1000,'Owned broker reconnect test')`);
  await phone.waitFor(`window.__svRtcProbe.sockets.length>${count} && window.__svRtcProbe.sockets.at(-1).readyState===1`, 160);
  for (const client of [desktop, phone]) await client.waitFor(`!!document.querySelector('header [title^="All peers share the same size"]')`, 160);
  await delay(2000);
  await phone.evaluate(click('Play'));
  for (const client of [desktop, phone]) await client.waitFor(`${ready} && !window.__phase2Native.state.paused`, 160);
  evidence.afterReconnect = { windows: await desktop.evaluate(state), android: await phone.evaluate(state) };
  evidence.brokerReconnectPassed = true;
  await desktop.evaluate(click('Pause'));
  for (const client of [desktop, phone]) await client.waitFor('window.__phase2Native?.state.paused');
  for (const [client, name] of [[desktop, 'windows'], [phone, 'android']]) {
    writeFileSync(resolve(out, `${name}-public-media.png`), Buffer.from((await client.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  }
  assert(evidence.chatBothDirections && evidence.brokerReconnectPassed);
  evidence.result = 'passed';
}
