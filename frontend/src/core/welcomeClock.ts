/** One owned clock per welcome; queued ticks cannot bypass Pause or teardown. */
export function createWelcomeClock(tick:()=>void){
 let worker:Worker|null=null,timer:ReturnType<typeof setInterval>|undefined,running=false,destroyed=false;
 const fallback=()=>{clearInterval(timer);timer=undefined;if(running&&!destroyed)timer=setInterval(tick,8000);};
 try{
  worker=new Worker(new URL('./welcomeClock.worker.ts',import.meta.url),{type:'module'});
  worker.onmessage=event=>{if(event.data==='tick'&&running&&!destroyed)tick();};
  worker.onerror=()=>{worker?.terminate();worker=null;fallback();};
 }catch{ /* Restricted runtimes retain a nonblocking timer fallback. */ }
 return {
  start(){if(destroyed)return;running=true;if(worker)worker.postMessage('start');else fallback();},
  pause(){running=false;clearInterval(timer);timer=undefined;worker?.postMessage('pause');},
  destroy(){destroyed=true;running=false;clearInterval(timer);timer=undefined;worker?.terminate();worker=null;},
 };
}
