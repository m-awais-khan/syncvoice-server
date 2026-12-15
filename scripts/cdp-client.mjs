import { once } from 'node:events';
export const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
export async function connectCdp(url) {
  const socket = new WebSocket(url); await once(socket, 'open');
  let next = 0; const pending = new Map(), events = [];
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data), request = pending.get(message.id);
    if (request) { pending.delete(message.id); clearTimeout(request.timer); message.error ? request.reject(new Error(JSON.stringify(message.error))) : request.resolve(message.result); }
    else if (message.method === 'Runtime.exceptionThrown' || message.method === 'Log.entryAdded' || message.method === 'Network.loadingFailed') events.push(message);
  });
  socket.addEventListener('close', () => { for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error('CDP disconnected')); } pending.clear(); });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++next, timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 20000);
    pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails)); return result.result.value;
  };
  const waitFor = async (expression, attempts = 80) => { for (let n = 0; n < attempts; n++) { if (await evaluate(expression)) return; await delay(250); } throw new Error(`Timeout: ${expression}`); };
  await send('Runtime.enable'); await send('Log.enable');
  return { socketUrl: url, send, evaluate, waitFor, events, close: () => socket.close() };
}
