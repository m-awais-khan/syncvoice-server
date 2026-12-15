import {cleanup,fireEvent,render,screen} from '@solidjs/testing-library';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {TopStatusBar} from '../src/components/TopStatusBar.tsx';
import {commands,setCommandNotice} from '../src/core/appCommands.ts';
import * as room from '../src/store/roomStore.ts';
const writeText=vi.fn();
const button=()=>screen.getByTitle('Click to copy Room Code');
const checked=()=>!!button().querySelector('.lucide-check');
const confirmation=()=>screen.queryByText('Room code copied.');
const flush=async()=>{await Promise.resolve();await Promise.resolve();await Promise.resolve();};
beforeEach(()=>{vi.useFakeTimers();writeText.mockReset().mockResolvedValue(undefined);vi.stubGlobal('navigator',{clipboard:{writeText}});room.setConnectionStatus('CONNECTED');room.setCurrentRoomId('COPY-A');room.setLocalPeerId('peer-a');setCommandNotice('');});
afterEach(()=>{cleanup();room.leaveRoom();setCommandNotice('');vi.useRealTimers();vi.unstubAllGlobals();});
it('starts with the copy icon even when an old global notice still says copied',()=>{
 setCommandNotice('Room code copied.');render(()=><TopStatusBar/>);expect(checked()).toBe(false);expect(confirmation()).toBeNull();expect(writeText).not.toHaveBeenCalled();
});
it('shows success only after clipboard resolves and resets after two seconds',async()=>{
 let done!:()=>void;writeText.mockImplementationOnce(()=>new Promise<void>(resolve=>{done=resolve;}));render(()=><TopStatusBar/>);
 fireEvent.click(button());expect(checked()).toBe(false);expect(confirmation()).toBeNull();expect(writeText).toHaveBeenCalledWith('COPY-A');
 done();await flush();expect(checked()).toBe(true);expect(confirmation()?.closest('[role="status"]')).toBeTruthy();
 await vi.advanceTimersByTimeAsync(2000);expect(checked()).toBe(false);expect(confirmation()).toBeNull();
});
it('restarts confirmation on repeated copies and shares feedback with the keyboard command',async()=>{
 render(()=><TopStatusBar/>);commands.execute('room-copy');await flush();expect(checked()).toBe(true);
 await vi.advanceTimersByTimeAsync(1500);fireEvent.click(button());await flush();await vi.advanceTimersByTimeAsync(1500);expect(checked()).toBe(true);
 await vi.advanceTimersByTimeAsync(500);expect(checked()).toBe(false);
});
it('does not retain success when the next copy fails',async()=>{
 render(()=><TopStatusBar/>);fireEvent.click(button());await flush();expect(checked()).toBe(true);
 writeText.mockRejectedValueOnce(new Error('Clipboard denied'));fireEvent.click(button());await flush();expect(checked()).toBe(false);expect(confirmation()).toBeNull();
});
it('clears on room/session change and ignores a late copy after the header unmounts',async()=>{
 const first=render(()=><TopStatusBar/>);fireEvent.click(button());await flush();expect(checked()).toBe(true);
 room.setCurrentRoomId('COPY-B');room.setLocalPeerId('peer-b');expect(checked()).toBe(false);
 let done!:()=>void;writeText.mockImplementationOnce(()=>new Promise<void>(resolve=>{done=resolve;}));fireEvent.click(button());first.unmount();
 render(()=><TopStatusBar/>);done();await flush();expect(checked()).toBe(false);expect(vi.getTimerCount()).toBe(0);
});
