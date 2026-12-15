import {afterEach,expect,it,vi} from 'vitest';
const calls=vi.hoisted(()=>({handler:null as null|((e:{preventDefault:()=>void})=>void),off:vi.fn(),invoke:vi.fn(),close:vi.fn()}));
vi.mock('@tauri-apps/api/core',()=>({isTauri:()=>true,invoke:calls.invoke}));
vi.mock('@tauri-apps/api/window',()=>({getCurrentWindow:()=>({close:calls.close,onCloseRequested:vi.fn(async handler=>{calls.handler=handler;return calls.off;})})}));
import {initializeNativeRuntime,bindNativeCloseRequest,closeNativeWindow} from '../src/core/nativeRuntime.ts';
afterEach(()=>{vi.clearAllMocks();calls.handler=null;});
it('intercepts normal Windows close, permits one approved close and cleans up the listener',async()=>{
 calls.invoke.mockResolvedValue({platform:'windows',brokerHttpUrl:'https://example.com',nativePlayback:false});await initializeNativeRuntime();
 const requested=vi.fn(),preventDefault=vi.fn();const detach=await bindNativeCloseRequest(requested);
 calls.handler!({preventDefault});expect(preventDefault).toHaveBeenCalledOnce();expect(requested).toHaveBeenCalledOnce();
 calls.close.mockImplementation(async()=>{calls.handler!({preventDefault});});await closeNativeWindow();
 expect(preventDefault).toHaveBeenCalledOnce();expect(requested).toHaveBeenCalledOnce();
 calls.handler!({preventDefault});expect(requested).toHaveBeenCalledTimes(2);detach();expect(calls.off).toHaveBeenCalledOnce();
});
