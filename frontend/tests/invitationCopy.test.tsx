import {cleanup,fireEvent,render,screen} from '@solidjs/testing-library';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {createSignal} from 'solid-js';
const calls=vi.hoisted(()=>({admin:vi.fn()}));
const [link,setLink]=createSignal('syncvoice://join/TEST#invite=synthetic-test-only');
vi.mock('../src/store/roomStore.ts',()=>({
 roomPolicy:()=>({private:true,approval_required:true,admin_peer_id:'owner'}),isRoomAdmin:()=>true,
 invitationLink:()=>link(),pendingRequests:()=>[],peers:[],memberPermission:()=>true,
 administerRoom:calls.admin,canTalk:()=>true,canChat:()=>true,
}));
import {RoomAdminControls} from '../src/components/RoomAdminControls.tsx';
const writeText=vi.fn();
const flush=async()=>{await Promise.resolve();await Promise.resolve();};
beforeEach(()=>{vi.useFakeTimers();writeText.mockReset().mockResolvedValue(undefined);vi.stubGlobal('navigator',{clipboard:{writeText}});setLink('syncvoice://join/TEST#invite=synthetic-test-only');});
afterEach(()=>{cleanup();vi.useRealTimers();vi.unstubAllGlobals();vi.clearAllMocks();});
it('confirms on the button only after the write resolves, then resets and rearms',async()=>{
 let done!:()=>void;writeText.mockImplementationOnce(()=>new Promise<void>(resolve=>{done=resolve;}));
 render(()=><RoomAdminControls/>);fireEvent.click(screen.getByRole('button',{name:'Copy invitation'}));
 expect(screen.queryByRole('button',{name:'Copied'})).toBeNull();
 expect(screen.getByRole('button',{name:'Copying…'}).hasAttribute('disabled')).toBe(true);
 done();await flush();expect(screen.getByRole('button',{name:'Copied'})).toBeTruthy();
 await vi.advanceTimersByTimeAsync(1500);fireEvent.click(screen.getByRole('button',{name:'Copied'}));await flush();
 await vi.advanceTimersByTimeAsync(1500);expect(screen.getByRole('button',{name:'Copied'})).toBeTruthy();
 await vi.advanceTimersByTimeAsync(500);expect(screen.getByRole('button',{name:'Copy invitation'})).toBeTruthy();
});
it('shows recovery after a rejected write and never confirms success',async()=>{
 writeText.mockRejectedValueOnce(new Error('denied'));render(()=><RoomAdminControls/>);
 fireEvent.click(screen.getByRole('button',{name:'Copy invitation'}));await flush();
 expect(screen.queryByRole('button',{name:'Copied'})).toBeNull();
 expect(screen.getByRole('status').textContent).toContain('Select the link');
 expect(screen.getByRole('button',{name:'Copy invitation'}).hasAttribute('disabled')).toBe(false);
});
it('clears confirmation on invitation replacement and ignores obsolete/unmounted writes',async()=>{
 const view=render(()=><RoomAdminControls/>);fireEvent.click(screen.getByRole('button',{name:'Copy invitation'}));await flush();
 expect(screen.getByRole('button',{name:'Copied'})).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Replace invitation'}));expect(calls.admin).toHaveBeenCalledWith({action:'revoke_invite'});
 expect(screen.getByRole('button',{name:'Copy invitation'})).toBeTruthy();
 let done!:()=>void;writeText.mockImplementationOnce(()=>new Promise<void>(resolve=>{done=resolve;}));
 fireEvent.click(screen.getByRole('button',{name:'Copy invitation'}));setLink('syncvoice://join/TEST#invite=replaced-synthetic');done();await flush();
 expect(screen.queryByRole('button',{name:'Copied'})).toBeNull();
 writeText.mockImplementationOnce(()=>new Promise<void>(resolve=>{done=resolve;}));fireEvent.click(screen.getByRole('button',{name:'Copy invitation'}));
 view.unmount();done();await flush();expect(vi.getTimerCount()).toBe(0);
});
