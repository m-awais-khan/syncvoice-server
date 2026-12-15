import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { afterEach, expect, it, vi } from "vitest";
const calls = vi.hoisted(() => ({ joinRoom: vi.fn(async () => {}), status:'DISCONNECTED',error:null as string|null,deadline:null as number|null,leaveRoom:vi.fn() }));
vi.mock("../src/store/roomStore.ts", async () => {
 const {createSignal}=await import('solid-js');const [version,setVersion]=createSignal(0);
 return {joinRoom:calls.joinRoom,connectionStatus:()=>{version();return calls.status;},initialConnectionDeadline:()=>{version();return calls.deadline;},localNickname:()=>'',setLocalNickname:vi.fn(),currentRoomId:()=>'',
  connectionError:()=>{version();return calls.error;},setConnectionError:(value:string|null)=>{calls.error=value;setVersion(v=>v+1);},leaveRoom:calls.leaveRoom};
});
import { JoinRoomModal } from "../src/components/JoinRoomModal.tsx";
import {setConnectionError} from '../src/store/roomStore.ts';
afterEach(() => { cleanup();vi.useRealTimers();calls.joinRoom.mockClear();calls.leaveRoom.mockClear();calls.status='DISCONNECTED';calls.error=null;calls.deadline=null; });
it("joins with only a room code and nickname, without entering a server address", async () => {
  const view = render(() => <JoinRoomModal />);
  expect(screen.queryByLabelText('Your Nickname')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Join room'}));
  expect(view.container.querySelector('input[type="url"]')).toBeNull();
  fireEvent.input(screen.getByLabelText("Room Code"), { target: { value: "friends" } });
  fireEvent.input(screen.getByLabelText("Your Nickname"), { target: { value: "Awais" } });
  fireEvent.click(screen.getByRole("button", { name: "Join room" }));
  await waitFor(() => expect(calls.joinRoom).toHaveBeenCalledWith("FRIENDS", "Awais", undefined,expect.objectContaining({intent:'join'})));
});

it('creates a private room with explicit approval semantics',async()=>{
 render(()=><JoinRoomModal/>);fireEvent.click(screen.getByRole('button',{name:'Create room'}));
 fireEvent.click(screen.getByLabelText('Private room'));fireEvent.click(screen.getByLabelText('Require admin approval even with an invitation'));
 fireEvent.input(screen.getByLabelText('Your Nickname'),{target:{value:'Creator'}});
 fireEvent.click(screen.getByRole('button',{name:'Create room'}));
 await waitFor(()=>expect(calls.joinRoom).toHaveBeenCalledWith(expect.any(String),'Creator',undefined,expect.objectContaining({intent:'create',private:true,approval_required:true})));
});

it('imports a complete pasted invitation without a separate room code',async()=>{
 render(()=><JoinRoomModal/>);fireEvent.click(screen.getByRole('button',{name:'Join room'}));
 const invite='a'.repeat(64);fireEvent.input(screen.getByLabelText('Invitation link (optional)'),{target:{value:`syncvoice://join/PRIVATE-ROOM#invite=${invite}`}});
 fireEvent.input(screen.getByLabelText('Your Nickname'),{target:{value:'Guest'}});
 fireEvent.click(screen.getByRole('button',{name:'Join room'}));
 await waitFor(()=>expect(calls.joinRoom).toHaveBeenCalledWith('PRIVATE-ROOM','Guest',undefined,expect.objectContaining({intent:'join',invite})));
});
it.each([false,true])('rejects a conflicting code and invitation before joining (request access %s), then permits correction',async(requestAccess)=>{
 render(()=><JoinRoomModal/>);fireEvent.click(screen.getByRole('button',{name:'Join room'}));
 const code=screen.getByLabelText('Room Code') as HTMLInputElement,link=screen.getByLabelText('Invitation link (optional)') as HTMLInputElement;
 const invite='b'.repeat(64),url=`syncvoice://join/PRIVATE-ROOM#invite=${invite}`;
 fireEvent.input(code,{target:{value:'WRONG-ROOM'}});fireEvent.input(link,{target:{value:url}});
 fireEvent.input(screen.getByLabelText('Your Nickname'),{target:{value:'Guest'}});
 if(requestAccess)fireEvent.click(screen.getByLabelText('Request admin approval if needed'));
 fireEvent.click(screen.getByRole('button',{name:'Join room'}));
 expect(calls.joinRoom).not.toHaveBeenCalled();expect(screen.getByRole('alert').textContent).toContain('does not match');
 expect(document.activeElement).toBe(code);expect(code.value).toBe('WRONG-ROOM');expect(link.value).toBe(url);
 fireEvent.input(code,{target:{value:'PRIVATE-ROOM'}});fireEvent.click(screen.getByRole('button',{name:'Join room'}));
 await waitFor(()=>expect(calls.joinRoom).toHaveBeenCalledWith('PRIVATE-ROOM','Guest',undefined,expect.objectContaining({intent:'join',invite,request_access:requestAccess})));
 expect(screen.queryByRole('alert')).toBeNull();
});
it('accepts a matching room code and invitation using the normal code normalization',async()=>{
 render(()=><JoinRoomModal/>);fireEvent.click(screen.getByRole('button',{name:'Join room'}));
 const invite='c'.repeat(64);fireEvent.input(screen.getByLabelText('Room Code'),{target:{value:' private-room '}});
 fireEvent.input(screen.getByLabelText('Invitation link (optional)'),{target:{value:`syncvoice://join/PRIVATE-ROOM#invite=${invite}`}});
 fireEvent.input(screen.getByLabelText('Your Nickname'),{target:{value:'Guest'}});fireEvent.click(screen.getByRole('button',{name:'Join room'}));
 await waitFor(()=>expect(calls.joinRoom).toHaveBeenCalledWith('PRIVATE-ROOM','Guest',undefined,expect.objectContaining({invite})));
});

it('returns to the action choice without starting a room or losing the nickname',async()=>{
 render(()=><JoinRoomModal/>);fireEvent.click(screen.getByRole('button',{name:'Join room'}));
 fireEvent.input(screen.getByLabelText('Your Nickname'),{target:{value:'Friend'}});fireEvent.click(screen.getByRole('button',{name:'Back'}));
 expect(screen.queryByLabelText('Your Nickname')).toBeNull();expect(calls.joinRoom).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'Create room'}));expect((screen.getByLabelText('Your Nickname') as HTMLInputElement).value).toBe('Friend');
});
it('shows retryable startup as waiting rather than an internet-failure alert and keeps cancel available',()=>{
 vi.useFakeTimers();
 calls.status='CONNECTING';calls.deadline=Date.now()+300_000;calls.error='Waiting for the server. It may be starting or temporarily unavailable.';render(()=><JoinRoomModal/>);
 fireEvent.click(screen.getByRole('button',{name:'Create room'}));
 setConnectionError('Waiting for the server. It may be starting or temporarily unavailable.');
 expect(screen.queryByRole('alert')).toBeNull();expect(screen.getByRole('status').textContent).toContain('Waiting for the server');
 expect(screen.getByRole('timer').textContent).toBe('5:00');
 vi.advanceTimersByTime(120_000);
 setConnectionError('Still waiting for the server.');
 expect(screen.getByRole('timer').textContent).toBe('3:00');
 expect((screen.getByRole('button',{name:'Connecting…'}) as HTMLButtonElement).disabled).toBe(true);
 fireEvent.click(screen.getByRole('button',{name:'Cancel connection'}));expect(calls.leaveRoom).toHaveBeenCalledOnce();
 calls.status='PENDING';setConnectionError(null);
 expect(screen.queryByRole('timer')).toBeNull();
});
it('shows terminal startup failure with an enabled room action for another attempt',()=>{
 const message='The server did not become ready within five minutes. Try again shortly.';
 calls.status='ERROR';calls.error=message;render(()=><JoinRoomModal/>);
 fireEvent.click(screen.getByRole('button',{name:'Join room'}));setConnectionError(message);expect(screen.getByRole('alert').textContent).toContain('five minutes');
 expect((screen.getByRole('button',{name:'Join room'}) as HTMLButtonElement).disabled).toBe(false);expect(screen.queryByText('Cancel connection')).toBeNull();
});
it('shows the specific offline hint during retry without converting it to a server-start message',()=>{
 calls.status='CONNECTING';calls.error='Your device appears to be offline. Check Wi-Fi or mobile data; retrying automatically…';render(()=><JoinRoomModal/>);
 fireEvent.click(screen.getByRole('button',{name:'Join room'}));setConnectionError('Your device appears to be offline. Check Wi-Fi or mobile data; retrying automatically…');expect(screen.getByRole('status').textContent).toContain('appears to be offline');
 expect(screen.queryByRole('alert')).toBeNull();expect(screen.getByRole('button',{name:'Cancel connection'})).toBeTruthy();
});
it('clears server and local errors when switching room intent without losing entered values',()=>{
 render(()=><JoinRoomModal/>);fireEvent.click(screen.getByRole('button',{name:'Join room'}));
 fireEvent.input(screen.getByLabelText('Room Code'),{target:{value:'FRIENDS'}});fireEvent.input(screen.getByLabelText('Your Nickname'),{target:{value:'Awais'}});
 calls.status='ERROR';setConnectionError('Room not found. Ask the creator for its code');expect(screen.getByRole('alert')).toBeTruthy();
 fireEvent.click(screen.getByDisplayValue('create'));expect(screen.queryByRole('alert')).toBeNull();expect(calls.error).toBeNull();
 expect((screen.getByLabelText('Room Code') as HTMLInputElement).value).toBe('FRIENDS');expect((screen.getByLabelText('Your Nickname') as HTMLInputElement).value).toBe('Awais');
 fireEvent.input(screen.getByLabelText('Your Nickname'),{target:{value:''}});fireEvent.click(screen.getByRole('button',{name:'Create room'}));expect(screen.getByRole('alert')).toBeTruthy();
 fireEvent.click(screen.getByDisplayValue('join'));expect(screen.queryByRole('alert')).toBeNull();expect(calls.joinRoom).not.toHaveBeenCalled();
});
