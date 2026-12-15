import {cleanup,render,screen} from '@solidjs/testing-library';
import {afterEach,beforeEach,expect,it} from 'vitest';
import {TopStatusBar} from '../src/components/TopStatusBar.tsx';
import * as room from '../src/store/roomStore.ts';
beforeEach(()=>{room.setConnectionStatus('CONNECTED');room.setCurrentRoomId('TEST');room.setLocalPeerId('owner');room.setRoomPolicy({revision:1,private:true,approval_required:true,admin_peer_id:'owner',members:[]});room.setPendingRequests([]);});
afterEach(()=>{cleanup();room.leaveRoom();});
it('shows pending approvals only to the current admin with an accessible count',()=>{
 render(()=><TopStatusBar/>);expect(document.querySelector('[data-pending-approval]')).toBeNull();
 room.setPendingRequests([{request_id:'one',nickname:'Guest'},{request_id:'two',nickname:'Friend'}]);
 expect(document.querySelectorAll('[data-pending-approval]')).toHaveLength(1);
 expect(screen.getByRole('button',{name:/2 join requests awaiting your approval/})).toBeTruthy();
 room.setRoomPolicy({...room.roomPolicy()!,revision:2,admin_peer_id:'another'});expect(document.querySelector('[data-pending-approval]')).toBeNull();
});
it('clears the indicator when the final request is decided or expires',()=>{
 render(()=><TopStatusBar/>);room.setPendingRequests([{request_id:'one',nickname:'Guest'}]);expect(document.querySelector('[data-pending-approval]')).toBeTruthy();
 room.setPendingRequests([]);expect(document.querySelector('[data-pending-approval]')).toBeNull();
 expect(screen.getByRole('button',{name:'Participants and connection details'})).toBeTruthy();
});
