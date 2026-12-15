import {render,screen,fireEvent,cleanup} from '@solidjs/testing-library';
import {afterEach,beforeEach,it,expect,vi} from 'vitest';
import {createSignal} from 'solid-js';
import {createStore} from 'solid-js/store';
const calls=vi.hoisted(()=>({admin:vi.fn()}));
const [admin,setAdmin]=createSignal(true);
const [members,setMembers]=createStore([{peer_id:'guest',session_id:'session',nickname:'Guest'}]);
vi.mock('../src/store/roomStore.ts',()=>({
 roomPolicy:()=>({private:true,approval_required:true,admin_peer_id:'owner'}),isRoomAdmin:()=>admin(),
 invitationLink:()=>`syncvoice://join/ROOM#invite=${'a'.repeat(64)}`,pendingRequests:()=>[{request_id:'pending',nickname:'Guest'}],
 get peers(){return members;},memberPermission:()=>true,
 administerRoom:calls.admin,canTalk:()=>true,canChat:()=>true,
}));
import {RoomAdminControls} from '../src/components/RoomAdminControls.tsx';
beforeEach(()=>{setAdmin(true);setMembers([{peer_id:'guest',session_id:'session',nickname:'Guest'}]);});
afterEach(()=>{cleanup();vi.clearAllMocks();});
it('exposes explicit approval, permissions and removal without microphone activation',()=>{
 render(()=><RoomAdminControls/>);
 fireEvent.click(screen.getByRole('button',{name:'Approve Guest'}));expect(calls.admin).toHaveBeenCalledWith({action:'decide',request_id:'pending',approve:true});
 fireEvent.click(screen.getByLabelText('Allow Talk for Guest'));expect(calls.admin).toHaveBeenCalledWith({action:'permissions',peer_id:'guest',session_id:'session',talk:false});
 fireEvent.click(screen.getByLabelText('Allow chat for Guest'));expect(calls.admin).toHaveBeenLastCalledWith({action:'permissions',peer_id:'guest',session_id:'session',chat:false});
 fireEvent.click(screen.getByRole('button',{name:'Remove Guest'}));expect(calls.admin).toHaveBeenCalledWith({action:'kick',peer_id:'guest',session_id:'session'});
 expect(screen.queryByRole('button',{name:/start.*microphone/i})).toBeNull();
});
it('requires an explicit second action to transfer admin',()=>{
 render(()=><RoomAdminControls/>);fireEvent.click(screen.getByRole('button',{name:'Transfer admin'}));expect(calls.admin).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'Confirm transfer to Guest'}));expect(calls.admin).toHaveBeenCalledWith({action:'transfer',peer_id:'guest',session_id:'session'});
});
it('presents a distinct confirmation, focuses Cancel and restores Transfer without sending',async()=>{
 render(()=><RoomAdminControls/>);const opener=screen.getByRole('button',{name:'Transfer admin'});opener.focus();fireEvent.click(opener);
 const confirmation=screen.getByRole('group',{name:'Confirm admin transfer to Guest'});
 expect(confirmation.textContent).toContain('manage permissions');expect(screen.queryByRole('button',{name:'Remove Guest'})).toBeNull();
 await Promise.resolve();expect(document.activeElement).toBe(screen.getByRole('button',{name:'Cancel transfer'}));
 fireEvent.click(screen.getByRole('button',{name:'Cancel transfer'}));await Promise.resolve();
 expect(screen.queryByRole('group',{name:'Confirm admin transfer to Guest'})).toBeNull();expect(calls.admin).not.toHaveBeenCalled();
 expect(document.activeElement).toBe(screen.getByRole('button',{name:'Transfer admin'}));
});
it('drops an open confirmation when membership session or admin ownership changes',()=>{
 render(()=><RoomAdminControls/>);fireEvent.click(screen.getByRole('button',{name:'Transfer admin'}));
 expect(screen.getByRole('button',{name:'Confirm transfer to Guest'})).toBeTruthy();
 setMembers(0,'session_id','replacement-session');expect(screen.queryByRole('button',{name:'Confirm transfer to Guest'})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Transfer admin'}));setAdmin(false);setAdmin(true);
 expect(screen.queryByRole('button',{name:'Confirm transfer to Guest'})).toBeNull();expect(calls.admin).not.toHaveBeenCalled();
});
