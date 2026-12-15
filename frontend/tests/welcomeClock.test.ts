import {afterEach,expect,it,vi} from 'vitest';
import {createWelcomeClock} from '../src/core/welcomeClock.ts';
class ClockWorker{
 static latest:ClockWorker;
 onmessage:((event:{data:string})=>void)|null=null;onerror:(()=>void)|null=null;
 postMessage=vi.fn();terminate=vi.fn();
 constructor(){ClockWorker.latest=this;}
}
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});
it('uses an owned worker and ignores queued ticks after Pause or teardown',()=>{
 vi.stubGlobal('Worker',ClockWorker);const tick=vi.fn(),clock=createWelcomeClock(tick),worker=ClockWorker.latest;
 clock.start();expect(worker.postMessage).toHaveBeenLastCalledWith('start');worker.onmessage?.({data:'tick'});expect(tick).toHaveBeenCalledTimes(1);
 clock.pause();worker.onmessage?.({data:'tick'});expect(tick).toHaveBeenCalledTimes(1);
 clock.start();worker.onmessage?.({data:'tick'});expect(tick).toHaveBeenCalledTimes(2);
 clock.destroy();worker.onmessage?.({data:'tick'});clock.start();expect(tick).toHaveBeenCalledTimes(2);expect(worker.terminate).toHaveBeenCalledOnce();
});
it('keeps a bounded fallback when the worker fails and removes it on cleanup',()=>{
 vi.useFakeTimers();vi.stubGlobal('Worker',ClockWorker);const tick=vi.fn(),clock=createWelcomeClock(tick);
 clock.start();ClockWorker.latest.onerror?.();expect(ClockWorker.latest.terminate).toHaveBeenCalledOnce();
 vi.advanceTimersByTime(8000);expect(tick).toHaveBeenCalledOnce();clock.pause();vi.advanceTimersByTime(16000);expect(tick).toHaveBeenCalledOnce();
 clock.start();expect(vi.getTimerCount()).toBe(1);clock.destroy();expect(vi.getTimerCount()).toBe(0);
});
