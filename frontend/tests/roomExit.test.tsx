import {cleanup,render,screen,fireEvent} from '@solidjs/testing-library';
import {createSignal} from 'solid-js';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
const calls=vi.hoisted(()=>({leave:vi.fn(),departure:vi.fn(),admin:vi.fn(),close:vi.fn(),stop:vi.fn()}));
const [status,setStatus]=createSignal('CONNECTED');
const [policy,setPolicy]=createSignal({revision:1,admin_peer_id:'owner'});
const [members,setMembers]=createSignal([{peer_id:'guest',session_id:'guest-session',nickname:'Ali'}]);
vi.mock('../src/core/nativeRuntime.ts',()=>({closeNativeWindow:calls.close}));
vi.mock('../src/store/roomStore.ts',()=>({
 connectionStatus:()=>status(),roomPolicy:()=>policy(),isRoomAdmin:()=>policy().admin_peer_id==='owner',
 get peers(){return members();},localPeerId:()=> 'owner',currentRoomId:()=> 'ROOM',
 leaveRoom:calls.leave,notifyRoomDeparture:calls.departure,administerRoom:calls.admin,stopTalking:calls.stop,
}));
import {requestRoomExit,transferAndExit,exitIntent,exitBusy,exitError,cancelRoomExit} from '../src/core/roomExit.ts';
import {LeaveRoomControls} from '../src/components/LeaveRoomControls.tsx';
beforeEach(()=>{vi.useFakeTimers();setStatus('CONNECTED');setPolicy({revision:1,admin_peer_id:'owner'});setMembers([{peer_id:'guest',session_id:'guest-session',nickname:'Ali'}]);calls.close.mockResolvedValue(undefined);});
afterEach(()=>{cleanup();cancelRoomExit();vi.clearAllMocks();vi.useRealTimers();});
it('shows all connected choices and requires selection and server confirmation before leaving',async()=>{
 expect(requestRoomExit('leave')).toBe(true);render(()=><LeaveRoomControls onClose={()=>{}}/>);
 const submit=screen.getByRole('button',{name:'Transfer & leave'}) as HTMLButtonElement;expect(submit.disabled).toBe(true);
 fireEvent.click(screen.getByLabelText('Ali'));expect(submit.disabled).toBe(false);fireEvent.click(submit);
 expect(exitBusy()).toBe(true);expect(calls.leave).not.toHaveBeenCalled();expect(calls.admin).toHaveBeenCalledWith({action:'transfer',peer_id:'guest',session_id:'guest-session'});
 await Promise.resolve();setPolicy({revision:2,admin_peer_id:'guest'});await Promise.resolve();await Promise.resolve();
 expect(calls.departure).toHaveBeenCalledOnce();expect(calls.leave).toHaveBeenCalledOnce();expect(exitIntent()).toBeNull();expect(calls.close).not.toHaveBeenCalled();
});
it('Cancel keeps the admin connected and sends nothing',()=>{
 requestRoomExit('leave');render(()=><LeaveRoomControls onClose={()=>{}}/>);fireEvent.click(screen.getByRole('button',{name:'Cancel'}));
 expect(exitIntent()).toBeNull();expect(calls.departure).not.toHaveBeenCalled();expect(calls.leave).not.toHaveBeenCalled();expect(calls.admin).not.toHaveBeenCalled();
});
it('close intent closes only after confirmed transfer; reconnect/timeout failure stays in the room',async()=>{
 requestRoomExit('close');const waiting=transferAndExit('guest','guest-session');await Promise.resolve();
 expect(calls.close).not.toHaveBeenCalled();setPolicy({revision:2,admin_peer_id:'guest'});await waiting;
 expect(calls.leave).toHaveBeenCalledOnce();expect(calls.close).toHaveBeenCalledOnce();
 setPolicy({revision:3,admin_peer_id:'owner'});calls.leave.mockClear();calls.close.mockClear();requestRoomExit('leave');
 const timed=transferAndExit('guest','guest-session');await vi.advanceTimersByTimeAsync(10000);await timed;
 expect(exitError()).toContain('did not confirm');expect(calls.leave).not.toHaveBeenCalled();expect(exitBusy()).toBe(false);
 const disconnected=transferAndExit('guest','guest-session');await Promise.resolve();setStatus('RECONNECTING');await disconnected;
 expect(exitError()).toContain('Connection changed');expect(calls.leave).not.toHaveBeenCalled();
});
it('clears a removed successor selection and prevents stale-session transfer',async()=>{
 requestRoomExit('leave');render(()=><LeaveRoomControls onClose={()=>{}}/>);fireEvent.click(screen.getByLabelText('Ali'));
 setMembers([{peer_id:'guest',session_id:'replacement',nickname:'Ali'}]);expect((screen.getByRole('button',{name:'Transfer & leave'}) as HTMLButtonElement).disabled).toBe(true);
 await transferAndExit('guest','guest-session');expect(calls.admin).not.toHaveBeenCalled();expect(calls.leave).not.toHaveBeenCalled();
});
it('last admin and ordinary participants leave without a handover chooser',async()=>{
 setMembers([]);expect(requestRoomExit('leave')).toBe(false);await Promise.resolve();expect(calls.leave).toHaveBeenCalledOnce();
 setMembers([{peer_id:'guest',session_id:'guest-session',nickname:'Ali'}]);setPolicy({revision:2,admin_peer_id:'guest'});
 expect(requestRoomExit('close')).toBe(false);await Promise.resolve();expect(calls.close).toHaveBeenCalledOnce();
});
