// A welcome-only timer. No network, media or room work runs in this worker.
let timer: ReturnType<typeof setInterval> | undefined;
self.onmessage = (event: MessageEvent<'start'|'pause'>) => {
  clearInterval(timer);timer=undefined;
  if(event.data==='start')timer=setInterval(()=>self.postMessage('tick'),8000);
};
export {};
